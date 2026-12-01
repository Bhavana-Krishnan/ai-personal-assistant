import { ProviderError, type FetchLike, type ProviderId } from "../types.ts";

export function getFetch(f?: FetchLike): FetchLike {
  if (f) return f;
  const g = (globalThis as any).fetch;
  if (!g) throw new Error("No fetch available on this platform");
  return g.bind(globalThis) as FetchLike;
}

const NAMES: Record<ProviderId, string> = { anthropic: "Anthropic", openai: "OpenAI", gemini: "Google Gemini" };

/** Turn an HTTP failure into a message a non-technical user can act on. */
export async function raiseFor(provider: ProviderId, res: { status: number; text(): Promise<string> }): Promise<never> {
  let detail = "";
  try {
    const body = await res.text();
    try {
      const j = JSON.parse(body);
      detail = j?.error?.message ?? j?.message ?? body;
    } catch {
      detail = body;
    }
  } catch {
    /* ignore */
  }
  detail = String(detail).slice(0, 300);
  const name = NAMES[provider];
  let msg: string;
  switch (res.status) {
    case 400: msg = `${name} rejected the request: ${detail}`; break;
    case 401:
    case 403: msg = `${name} did not accept this API key. Check it in Settings → AI provider.`; break;
    case 404: msg = `${name} could not find that model. Pick another one in Settings.`; break;
    case 429: msg = `${name} rate limit or credit limit reached. Wait a minute or check your billing.`; break;
    default: msg = res.status >= 500 ? `${name} is having trouble right now (${res.status}). Try again shortly.` : `${name} error ${res.status}: ${detail}`;
  }
  throw new ProviderError(provider, res.status, msg);
}
