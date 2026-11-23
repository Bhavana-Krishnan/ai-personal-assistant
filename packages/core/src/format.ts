// Formatting helpers for an Indian audience, and robust JSON extraction from model replies.

/** ₹1,25,000 style grouping (Indian numbering). */
export function inr(amount: number): string {
  const neg = amount < 0;
  const n = Math.round(Math.abs(amount));
  const s = String(n);
  let out: string;
  if (s.length <= 3) out = s;
  else {
    const last3 = s.slice(-3);
    const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    out = `${rest},${last3}`;
  }
  return `${neg ? "-" : ""}₹${out}`;
}

/** Pull the first complete JSON object/array out of a model reply (handles code fences and chatter). */
export function extractJson<T = unknown>(text: string): T | null {
  if (!text) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = fenced?.[1] ? [fenced[1], text] : [text];
  for (const c of candidates) {
    const start = c.search(/[[{]/);
    if (start === -1) continue;
    const open = c[start]!;
    const close = open === "{" ? "}" : "]";
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < c.length; i++) {
      const ch = c[i]!;
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === open) depth++;
      else if (ch === close) {
        depth--;
        if (depth === 0) {
          try { return JSON.parse(c.slice(start, i + 1)) as T; } catch { break; }
        }
      }
    }
  }
  return null;
}

export const asString = (v: unknown, d = ""): string => (typeof v === "string" ? v : v == null ? d : String(v));
export const asStringArray = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => asString(x)).filter(Boolean) : []);

export const CONSENT_LINE = "Just so everyone knows, I'm recording this meeting to take notes. Tell me if you'd rather I didn't.";

/** Turn .vtt / .srt captions into plain lines, keeping speaker names. */
export function captionsToText(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/m, "")
    .split(/\r?\n/)
    .filter((l) => l.trim() && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^NOTE\b/.test(l))
    .map((l) => l.replace(/<v ([^>]+)>/g, "$1: ").replace(/<[^>]+>/g, "").trim())
    .join("\n");
}
