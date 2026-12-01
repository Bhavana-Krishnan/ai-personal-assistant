import type { Provider, ProviderConfig, ProviderId } from "../types.ts";
import { anthropicProvider, ANTHROPIC_FALLBACK_MODELS } from "./anthropic.ts";
import { openaiProvider, OPENAI_FALLBACK_MODELS } from "./openai.ts";
import { geminiProvider, GEMINI_FALLBACK_MODELS } from "./gemini.ts";

export { toAnthropicMessages } from "./anthropic.ts";
export { toOpenAIInput } from "./openai.ts";
export { toGeminiContents } from "./gemini.ts";

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  keyHint: string;
  keyUrl: string;
  defaultModel: string;
  fastModel: string;
  fallbackModels: string[];
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  anthropic: {
    id: "anthropic", label: "Claude (Anthropic)", keyHint: "sk-ant-…", keyUrl: "https://console.anthropic.com/settings/keys",
    defaultModel: "claude-sonnet-5-5", fastModel: "claude-haiku-5-5", fallbackModels: ANTHROPIC_FALLBACK_MODELS,
  },
  openai: {
    id: "openai", label: "OpenAI", keyHint: "sk-…", keyUrl: "https://platform.openai.com/api-keys",
    defaultModel: "gpt-6.2-sol", fastModel: "gpt-6.2-sol", fallbackModels: OPENAI_FALLBACK_MODELS,
  },
  gemini: {
    id: "gemini", label: "Google Gemini", keyHint: "AIza…", keyUrl: "https://aistudio.google.com/apikey",
    defaultModel: "gemini-3.8-flash", fastModel: "gemini-3.5-flash-lite", fallbackModels: GEMINI_FALLBACK_MODELS,
  },
};

export function createProvider(cfg: ProviderConfig): Provider {
  switch (cfg.provider) {
    case "anthropic": return anthropicProvider(cfg);
    case "openai": return openaiProvider(cfg);
    case "gemini": return geminiProvider(cfg);
  }
}

/** Guess the provider from the shape of a pasted key, so onboarding can preselect it. */
export function detectProvider(key: string): ProviderId | null {
  const k = key.trim();
  if (k.startsWith("sk-ant-")) return "anthropic";
  if (k.startsWith("AIza")) return "gemini";
  if (k.startsWith("sk-")) return "openai";
  return null;
}

/** Live key check used during onboarding: list models, then a 1-token call. */
export async function testKey(cfg: ProviderConfig): Promise<{ ok: true; models: string[] } | { ok: false; error: string }> {
  try {
    const p = createProvider(cfg);
    let models: string[] = [];
    try { models = await p.listModels(); } catch (e: any) {
      if (e?.status === 401 || e?.status === 403) throw e;
      models = PROVIDERS[cfg.provider].fallbackModels;
    }
    await p.generate({ system: "Reply with OK.", messages: [{ role: "user", text: "ping" }], maxTokens: 16 });
    return { ok: true, models };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? String(e) };
  }
}
