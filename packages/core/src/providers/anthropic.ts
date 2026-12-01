import type { ChatMessage, GenerateRequest, ModelTurn, Provider, ProviderConfig } from "../types.ts";
import { getFetch, raiseFor } from "./http.ts";

const BASE = "https://api.anthropic.com/v1";

export const ANTHROPIC_FALLBACK_MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-5-5"];

function headers(key: string): Record<string, string> {
  return {
    "x-api-key": key,
    "anthropic-version": "2023-06-01",
    // Required because VEDA calls the API straight from the user's browser/phone with their own key.
    "anthropic-dangerous-direct-browser-access": "true",
    "content-type": "application/json",
  };
}

export function toAnthropicMessages(messages: ChatMessage[]): any[] {
  const out: any[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.text });
    else if (m.role === "assistant") {
      if (Array.isArray(m.raw)) { out.push({ role: "assistant", content: m.raw }); continue; }
      const content: any[] = [];
      if (m.text) content.push({ type: "text", text: m.text });
      for (const c of m.toolCalls ?? []) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.args });
      out.push({ role: "assistant", content: content.length ? content : [{ type: "text", text: "" }] });
    } else {
      out.push({
        role: "user",
        content: m.results.map((r) => ({ type: "tool_result", tool_use_id: r.callId, content: r.content, is_error: !!r.isError })),
      });
    }
  }
  return out;
}

export function anthropicProvider(cfg: ProviderConfig): Provider {
  const fetch = getFetch(cfg.fetch);
  return {
    id: "anthropic",
    async generate(req: GenerateRequest, opts = {}): Promise<ModelTurn> {
      const body: any = {
        model: opts.model ?? cfg.model,
        max_tokens: req.maxTokens ?? 2048,
        system: req.json ? `${req.system}\n\nReply with a single JSON value only, no prose, no code fences.` : req.system,
        messages: toAnthropicMessages(req.messages),
      };
      if (req.tools?.length) {
        body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
      }
      const res = await fetch(`${BASE}/messages`, { method: "POST", headers: headers(cfg.apiKey), body: JSON.stringify(body), signal: opts.signal });
      if (!res.ok) await raiseFor("anthropic", res);
      const j = await res.json();
      const blocks: any[] = j.content ?? [];
      return {
        text: blocks.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(),
        toolCalls: blocks.filter((b) => b.type === "tool_use").map((b) => ({ id: b.id, name: b.name, args: b.input ?? {} })),
        usage: { inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0 },
        stop: j.stop_reason === "tool_use" ? "tool_use" : j.stop_reason === "max_tokens" ? "max_tokens" : j.stop_reason === "end_turn" ? "end" : "other",
        raw: blocks,
      };
    },
    async listModels() {
      const res = await fetch(`${BASE}/models?limit=100`, { method: "GET", headers: headers(cfg.apiKey) });
      if (!res.ok) await raiseFor("anthropic", res);
      const j = await res.json();
      const ids: string[] = (j.data ?? []).map((m: any) => m.id);
      return ids.length ? ids : ANTHROPIC_FALLBACK_MODELS;
    },
  };
}
