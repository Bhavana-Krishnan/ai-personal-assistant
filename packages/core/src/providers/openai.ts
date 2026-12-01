import type { ChatMessage, GenerateRequest, ModelTurn, Provider, ProviderConfig } from "../types.ts";
import { getFetch, raiseFor } from "./http.ts";

const BASE = "https://api.openai.com/v1";

export const OPENAI_FALLBACK_MODELS = ["gpt-6.2-sol", "gpt-6.2-astra", "gpt-5.5"];

function headers(key: string) {
  return { authorization: `Bearer ${key}`, "content-type": "application/json" };
}

/** Responses API input items. Newer GPT models need this API for tool calls. */
export function toOpenAIInput(messages: ChatMessage[]): any[] {
  const out: any[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", content: m.text });
    else if (m.role === "assistant") {
      if (m.text) out.push({ role: "assistant", content: m.text });
      for (const c of m.toolCalls ?? []) {
        out.push({ type: "function_call", call_id: c.id, name: c.name, arguments: JSON.stringify(c.args ?? {}) });
      }
    } else {
      for (const r of m.results) out.push({ type: "function_call_output", call_id: r.callId, output: r.content });
    }
  }
  return out;
}

export function openaiProvider(cfg: ProviderConfig): Provider {
  const fetch = getFetch(cfg.fetch);
  return {
    id: "openai",
    async generate(req: GenerateRequest, opts = {}): Promise<ModelTurn> {
      const body: any = {
        model: opts.model ?? cfg.model,
        instructions: req.system,
        input: toOpenAIInput(req.messages),
        max_output_tokens: req.maxTokens ?? 2048,
        store: false, // privacy: ask OpenAI not to keep the conversation
      };
      if (req.tools?.length) {
        body.tools = req.tools.map((t) => ({ type: "function", name: t.name, description: t.description, parameters: t.parameters }));
      }
      if (req.json) {
        body.text = { format: { type: "json_object" } };
        // OpenAI requires the word "json" in the input messages (not just the instructions) for JSON mode.
        if (!body.input.some((i: any) => typeof i.content === "string" && /json/i.test(i.content))) {
          body.input.push({ role: "user", content: "Reply with a single JSON object only." });
        }
      }
      const res = await fetch(`${BASE}/responses`, { method: "POST", headers: headers(cfg.apiKey), body: JSON.stringify(body), signal: opts.signal });
      if (!res.ok) await raiseFor("openai", res);
      const j = await res.json();
      const items: any[] = j.output ?? [];
      const text = items
        .filter((i) => i.type === "message")
        .flatMap((i) => i.content ?? [])
        .filter((c: any) => c.type === "output_text")
        .map((c: any) => c.text)
        .join("\n")
        .trim();
      const toolCalls = items
        .filter((i) => i.type === "function_call")
        .map((i) => ({ id: i.call_id, name: i.name, args: safeParse(i.arguments) }));
      const incomplete = j.status === "incomplete" && j.incomplete_details?.reason === "max_output_tokens";
      return {
        text,
        toolCalls,
        usage: { inputTokens: j.usage?.input_tokens ?? 0, outputTokens: j.usage?.output_tokens ?? 0 },
        stop: toolCalls.length ? "tool_use" : incomplete ? "max_tokens" : "end",
      };
    },
    async listModels() {
      const res = await fetch(`${BASE}/models`, { method: "GET", headers: headers(cfg.apiKey) });
      if (!res.ok) await raiseFor("openai", res);
      const j = await res.json();
      const ids: string[] = (j.data ?? []).map((m: any) => m.id as string)
        .filter((id: string) => /^gpt-|^o\d/.test(id) && !/(audio|realtime|transcribe|tts|image|search|instruct|embedding)/.test(id))
        .sort()
        .reverse();
      return ids.length ? ids : OPENAI_FALLBACK_MODELS;
    },
  };
}

function safeParse(s: unknown): Record<string, unknown> {
  if (typeof s !== "string") return (s as Record<string, unknown>) ?? {};
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}
