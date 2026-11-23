import type { ChatMessage, GenerateRequest, ModelTurn, Provider, ProviderConfig } from "../types.ts";
import { ProviderError } from "../types.ts";
import { getFetch, raiseFor } from "./http.ts";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export const GEMINI_FALLBACK_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];

function headers(key: string) {
  return { "x-goog-api-key": key, "content-type": "application/json" };
}

export function toGeminiContents(messages: ChatMessage[]): any[] {
  const out: any[] = [];
  for (const m of messages) {
    if (m.role === "user") out.push({ role: "user", parts: [{ text: m.text }] });
    else if (m.role === "assistant") {
      // Gemini 3 models attach thought signatures to function-call parts; they must be sent back unchanged.
      if (Array.isArray(m.raw)) { out.push({ role: "model", parts: m.raw }); continue; }
      const parts: any[] = [];
      if (m.text) parts.push({ text: m.text });
      for (const c of m.toolCalls ?? []) parts.push({ functionCall: { name: c.name, args: c.args } });
      out.push({ role: "model", parts: parts.length ? parts : [{ text: "" }] });
    } else {
      out.push({
        role: "user",
        parts: m.results.map((r) => ({ functionResponse: { name: r.name, response: wrap(r.content) } })),
      });
    }
  }
  return out;
}

function wrap(content: string): Record<string, unknown> {
  try {
    const v = JSON.parse(content);
    return v && typeof v === "object" && !Array.isArray(v) ? v : { result: v };
  } catch {
    return { result: content };
  }
}

export function geminiProvider(cfg: ProviderConfig): Provider {
  const fetch = getFetch(cfg.fetch);
  let sendStoreFlag = true; // dropped automatically if the API rejects the field

  async function post(model: string, body: any, signal?: AbortSignal) {
    const url = `${BASE}/models/${encodeURIComponent(model)}:generateContent`;
    const payload = sendStoreFlag ? { ...body, store: false } : body;
    const res = await fetch(url, { method: "POST", headers: headers(cfg.apiKey), body: JSON.stringify(payload), signal });
    if (res.ok) return res.json();
    if (res.status === 400 && sendStoreFlag) {
      const t = await res.text();
      if (/store/i.test(t)) {
        sendStoreFlag = false;
        return post(model, body, signal);
      }
      throw new ProviderError("gemini", 400, `Google Gemini rejected the request: ${t.slice(0, 300)}`);
    }
    return raiseFor("gemini", res);
  }

  return {
    id: "gemini",
    async generate(req: GenerateRequest, opts = {}): Promise<ModelTurn> {
      const body: any = {
        systemInstruction: { parts: [{ text: req.system }] },
        contents: toGeminiContents(req.messages),
        generationConfig: { maxOutputTokens: req.maxTokens ?? 2048 },
      };
      if (req.json) body.generationConfig.responseMimeType = "application/json";
      if (req.tools?.length) {
        body.tools = [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) }];
      }
      const j = await post(opts.model ?? cfg.model, body, opts.signal);
      const cand = j.candidates?.[0];
      const parts: any[] = cand?.content?.parts ?? [];
      const toolCalls = parts
        .filter((p) => p.functionCall)
        .map((p, i) => ({ id: p.functionCall.id ?? `g${Date.now()}_${i}`, name: p.functionCall.name, args: p.functionCall.args ?? {} }));
      return {
        text: parts.filter((p) => typeof p.text === "string" && !p.thought).map((p) => p.text).join("").trim(),
        toolCalls,
        usage: { inputTokens: j.usageMetadata?.promptTokenCount ?? 0, outputTokens: j.usageMetadata?.candidatesTokenCount ?? 0 },
        stop: toolCalls.length ? "tool_use" : cand?.finishReason === "MAX_TOKENS" ? "max_tokens" : "end",
        raw: parts,
      };
    },
    async listModels() {
      const res = await fetch(`${BASE}/models?pageSize=200`, { method: "GET", headers: headers(cfg.apiKey) });
      if (!res.ok) await raiseFor("gemini", res);
      const j = await res.json();
      const ids: string[] = (j.models ?? [])
        .filter((m: any) => (m.supportedGenerationMethods ?? []).includes("generateContent"))
        .map((m: any) => String(m.name).replace(/^models\//, ""))
        .filter((id: string) => id.startsWith("gemini") && !/(tts|image|live|embedding|robotics|banana)/.test(id))
        .sort()
        .reverse();
      return ids.length ? ids : GEMINI_FALLBACK_MODELS;
    },
  };
}
