// Structured one-shot AI jobs: each sends one request, parses JSON, validates it,
// and retries once with the parse error if the model returned something unusable.
import type { Provider } from "./types.ts";
import type { ActionItem, Minutes } from "./model.ts";
import { asString, asStringArray, extractJson } from "./format.ts";

export interface JobContext { provider: Provider; model?: string; onUsage?: (feature: string, inTok: number, outTok: number) => void }

async function jsonJob<T>(ctx: JobContext, feature: string, system: string, prompt: string, validate: (v: unknown) => T, maxTokens = 2048): Promise<T> {
  let user = prompt;
  for (let attempt = 0; attempt < 2; attempt++) {
    const turn = await ctx.provider.generate({ system, messages: [{ role: "user", text: user }], json: true, maxTokens }, { model: ctx.model });
    ctx.onUsage?.(feature, turn.usage.inputTokens, turn.usage.outputTokens);
    const parsed = extractJson(turn.text);
    try {
      if (parsed === null) throw new Error("reply was not JSON");
      return validate(parsed);
    } catch (e: any) {
      user = `${prompt}\n\nYour previous reply could not be used (${e?.message}). Reply again with valid JSON only.`;
    }
  }
  throw new Error(`The AI reply for ${feature} could not be read. Please try again.`);
}

// ── Meeting minutes ────────────────────────────────────────────────────────────

export function validateMinutes(v: unknown): Minutes {
  const o = (v ?? {}) as Record<string, unknown>;
  const summary = asString(o.summary).trim();
  if (!summary) throw new Error("summary missing");
  const actions: ActionItem[] = Array.isArray(o.actions)
    ? o.actions.map((a: any) => ({ task: asString(a?.task).trim(), owner: asString(a?.owner).trim(), due: a?.due ? asString(a.due) : null })).filter((a) => a.task)
    : [];
  return {
    summary,
    decisions: asStringArray(o.decisions),
    actions,
    openQuestions: asStringArray(o.openQuestions ?? o.open_questions),
    nextMeeting: o.nextMeeting ? asString(o.nextMeeting) : o.next_meeting ? asString(o.next_meeting) : null,
  };
}

const MINUTES_SYSTEM = `You write accurate, neutral meeting minutes from a transcript.
Only include what was actually said. Never invent owners, dates or decisions; leave a field empty if unknown.
Return JSON: {"summary": "3-5 sentences", "decisions": ["..."], "actions": [{"task": "...", "owner": "name or ''", "due": "YYYY-MM-DD or null"}], "openQuestions": ["..."], "nextMeeting": "YYYY-MM-DD or null"}`;

/** Split very long transcripts so each chunk fits comfortably, summarise each, then merge. */
export function chunkTranscript(text: string, maxChars = 24000): string[] {
  if (text.length <= maxChars) return [text];
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf("\n", maxChars);
    if (cut < maxChars * 0.5) cut = rest.lastIndexOf(". ", maxChars);
    if (cut < maxChars * 0.5) cut = maxChars;
    chunks.push(rest.slice(0, cut + 1));
    rest = rest.slice(cut + 1);
  }
  if (rest.trim()) chunks.push(rest);
  return chunks;
}

export async function makeMinutes(ctx: JobContext, meeting: { title: string; date: string; attendees: string[]; transcript: string; userName?: string }): Promise<Minutes> {
  const head = `Meeting: ${meeting.title}\nDate: ${meeting.date}\nAttendees: ${meeting.attendees.join(", ") || "not listed"}\nThe user (who recorded it) is: ${meeting.userName || "the user"}.`;
  const chunks = chunkTranscript(meeting.transcript);
  if (chunks.length === 1) {
    return jsonJob(ctx, "minutes", MINUTES_SYSTEM, `${head}\n\nTranscript:\n${meeting.transcript}`, validateMinutes, 3000);
  }
  const parts: Minutes[] = [];
  for (let i = 0; i < chunks.length; i++) {
    parts.push(await jsonJob(ctx, "minutes", MINUTES_SYSTEM, `${head}\n\nThis is part ${i + 1} of ${chunks.length} of the transcript:\n${chunks[i]}`, validateMinutes, 2000));
  }
  return jsonJob(ctx, "minutes", MINUTES_SYSTEM,
    `${head}\n\nMerge these partial minutes into one set, removing duplicates and keeping every action item:\n${JSON.stringify(parts)}`, validateMinutes, 3000);
}

// ── Capture / standup parsing ──────────────────────────────────────────────────

export interface CapturedItem {
  kind: "task" | "event" | "note" | "grocery" | "baby_log" | "memory";
  title: string;
  when?: string | null;      // ISO local date or datetime
  priority?: "low" | "medium" | "high";
  category?: string;
  qty?: string | null;
  detail?: string;
}

export function validateCapture(v: unknown): CapturedItem[] {
  const arr = Array.isArray(v) ? v : Array.isArray((v as any)?.items) ? (v as any).items : null;
  if (!arr) throw new Error("expected a list of items");
  const kinds = new Set(["task", "event", "note", "grocery", "baby_log", "memory"]);
  return arr
    .map((x: any) => ({
      kind: kinds.has(x?.kind) ? x.kind : "note",
      title: asString(x?.title).trim(),
      when: x?.when ? asString(x.when) : null,
      priority: ["low", "medium", "high"].includes(x?.priority) ? x.priority : "medium",
      category: x?.category ? asString(x.category) : undefined,
      qty: x?.qty ? asString(x.qty) : null,
      detail: x?.detail ? asString(x.detail) : undefined,
    }))
    .filter((x: CapturedItem) => x.title);
}

export async function parseCapture(ctx: JobContext, text: string, now: string, modules: string[]): Promise<CapturedItem[]> {
  const system = `You turn what a busy parent said aloud into a list of items to save. Now is ${now} (local time).
Allowed kinds: task, event (has a specific time), note, memory (a lasting fact or preference about the user)${modules.includes("groceries") ? ", grocery (something to buy)" : ""}${modules.includes("baby") ? ", baby_log (a feed, nap, diaper or new food that already happened)" : ""}.
Resolve words like "tomorrow" or "Friday" to dates. Keep titles short, in the user's language.
Return JSON: {"items": [{"kind": "...", "title": "...", "when": "YYYY-MM-DD or YYYY-MM-DDTHH:MM or null", "priority": "low|medium|high", "category": "work|home|baby|study|business|health|general", "qty": "for groceries, e.g. 1 kg, else null", "detail": "optional"}]}`;
  return jsonJob(ctx, "capture", system, text, validateCapture, 1500);
}

export interface Standup { yesterday: string[]; today: string[]; blockers: string[] }
export function validateStandup(v: unknown): Standup {
  const o = (v ?? {}) as Record<string, unknown>;
  const s = { yesterday: asStringArray(o.yesterday), today: asStringArray(o.today), blockers: asStringArray(o.blockers) };
  if (!s.yesterday.length && !s.today.length && !s.blockers.length) throw new Error("no standup items found");
  return s;
}
export async function parseStandup(ctx: JobContext, text: string): Promise<Standup> {
  const system = `Split a spoken daily standup into short bullet items. Keep the user's wording. Return JSON: {"yesterday": ["..."], "today": ["..."], "blockers": ["..."]}`;
  return jsonJob(ctx, "standup", system, text, validateStandup, 1000);
}
export function standupText(s: Standup, date: string, name?: string): string {
  const sec = (t: string, xs: string[]) => (xs.length ? [`*${t}*`, ...xs.map((x) => `• ${x}`), ""] : []);
  return [`*Standup ${date}${name ? ` — ${name}` : ""}*`, "", ...sec("Yesterday", s.yesterday), ...sec("Today", s.today), ...sec("Blockers", s.blockers.length ? s.blockers : ["None"])].join("\n").trim();
}

// ── Daily plan ─────────────────────────────────────────────────────────────────

export interface PlanSlot { time: string; title: string; durationMin: number; category: string; taskId?: string | null }
export function validatePlan(v: unknown): PlanSlot[] {
  const arr = Array.isArray(v) ? v : Array.isArray((v as any)?.slots) ? (v as any).slots : null;
  if (!arr) throw new Error("expected slots");
  return arr
    .map((s: any) => ({ time: asString(s?.time).slice(0, 5), title: asString(s?.title ?? s?.activity).trim(), durationMin: Math.max(5, Math.min(480, Number(s?.durationMin ?? s?.duration_min ?? 30) || 30)), category: asString(s?.category, "general"), taskId: s?.taskId ? asString(s.taskId) : null }))
    .filter((s: PlanSlot) => /^\d{2}:\d{2}$/.test(s.time) && s.title);
}
export async function planDay(ctx: JobContext, context: string): Promise<PlanSlot[]> {
  const system = `You plan a realistic day for a working parent. Keep fixed events where they are, fit tasks into free time by priority, leave buffers, and respect the baby routine and sleep time.
Return JSON: {"slots": [{"time": "HH:MM", "title": "...", "durationMin": 30, "category": "work|home|baby|study|business|break|meal", "taskId": "id of the task this slot is for, or null"}]}. Do not repeat fixed events in the slots.`;
  return jsonJob(ctx, "plan_day", system, context, validatePlan, 2000);
}
