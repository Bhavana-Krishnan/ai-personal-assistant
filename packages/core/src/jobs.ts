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

export interface PlanSlot { time: string; title: string; durationMin: number; category: string; taskId?: string | null; why?: string }
export function validatePlan(v: unknown): PlanSlot[] {
  const arr = Array.isArray(v) ? v : Array.isArray((v as any)?.slots) ? (v as any).slots : null;
  if (!arr) throw new Error("expected slots");
  return arr
    .map((s: any) => ({ time: asString(s?.time).slice(0, 5), title: asString(s?.title ?? s?.activity).trim(), durationMin: Math.max(5, Math.min(480, Number(s?.durationMin ?? s?.duration_min ?? 30) || 30)), category: asString(s?.category, "general"), taskId: s?.taskId ? asString(s.taskId) : null, why: s?.why ? asString(s.why).slice(0, 140) : undefined }))
    .filter((s: PlanSlot) => /^\d{2}:\d{2}$/.test(s.time) && s.title);
}
export async function planDay(ctx: JobContext, context: string): Promise<PlanSlot[]> {
  const system = `You plan a realistic day for a working parent. Keep fixed events where they are, fit tasks into free time by priority, leave buffers, and respect the baby routine and sleep time.
Return JSON: {"slots": [{"time": "HH:MM", "title": "...", "durationMin": 30, "category": "work|home|baby|study|business|break|meal", "taskId": "id of the task this slot is for, or null", "why": "one short reason for this time"}]}. Do not repeat fixed events in the slots. Never schedule anything inside protected focus or me-time blocks.`;
  return jsonJob(ctx, "plan_day", system, context, validatePlan, 2000);
}

// ── Recipes from what's at home ────────────────────────────────────────────────

export interface Recipe { name: string; forWho: "family" | "baby" | "both"; minutes: number; uses: string[]; missing: string[]; steps: string[] }
export function validateRecipes(v: unknown): Recipe[] {
  const arr = Array.isArray(v) ? v : Array.isArray((v as any)?.recipes) ? (v as any).recipes : null;
  if (!arr) throw new Error("expected recipes");
  return arr.map((r: any) => ({
    name: asString(r?.name).trim(), forWho: ["family", "baby", "both"].includes(r?.forWho) ? r.forWho : "family",
    minutes: Math.max(5, Math.min(240, Number(r?.minutes) || 30)), uses: asStringArray(r?.uses), missing: asStringArray(r?.missing), steps: asStringArray(r?.steps).slice(0, 10),
  })).filter((r: Recipe) => r.name && r.steps.length);
}
export async function recipesFromPantry(ctx: JobContext, o: { pantry: string[]; diet: string; region: string; babyMonths?: number | null; allergies?: string[]; ask?: string }): Promise<Recipe[]> {
  const system = `You suggest simple Indian home recipes that use what is already at home. Diet: ${o.diet}${o.diet === "jain" ? " (no onion, garlic, potato or other root vegetables)" : ""}. Cooking style: ${o.region} Indian.
${o.babyMonths != null ? `There is a baby of ${o.babyMonths} months; include one baby-friendly option (soft, no added salt or sugar under 12 months, no honey under 12 months).` : ""}${o.allergies?.length ? ` Avoid: ${o.allergies.join(", ")}.` : ""}
Prefer recipes needing at most 2 missing items. Return JSON: {"recipes": [{"name": "...", "forWho": "family|baby|both", "minutes": 30, "uses": ["..."], "missing": ["..."], "steps": ["short step", "..."]}]} with 3 to 5 recipes.`;
  return jsonJob(ctx, "recipes", system, `At home: ${o.pantry.join(", ") || "basic staples only"}.${o.ask ? ` Request: ${o.ask}` : ""}`, validateRecipes, 2500);
}

// ── Weekly reflection ──────────────────────────────────────────────────────────

export async function weeklyReflection(ctx: JobContext, o: { name: string; done: string[]; open: string[]; habits: string[]; journal: string[]; meTimeHours: number }): Promise<string> {
  const system = `You write a short, warm weekly reflection for a busy working parent. Plain language, no therapy-speak, no diagnosis.
Structure: 2 lines on what went well (name real items), 1-2 lines on what was hard, 3 small suggestions for next week (one must protect rest or me-time). Under 150 words.`;
  const prompt = `Name: ${o.name || "the user"}\nDone this week: ${o.done.join("; ") || "nothing logged"}\nStill open: ${o.open.join("; ") || "none"}\nHabits: ${o.habits.join("; ") || "none"}\nMe-time this week: about ${o.meTimeHours} hours\nJournal lines: ${o.journal.join(" | ").slice(0, 2000) || "none"}`;
  const turn = await ctx.provider.generate({ system, messages: [{ role: "user", text: prompt }], maxTokens: 700 }, { model: ctx.model });
  ctx.onUsage?.("reflection", turn.usage.inputTokens, turn.usage.outputTokens);
  return turn.text.trim();
}

// ── Drafts in the user's own voice ────────────────────────────────────────────

export async function draftInMyVoice(ctx: JobContext, o: { request: string; sample?: string; name?: string; channel: "whatsapp" | "email" | "sms" }): Promise<{ subject?: string; text: string }> {
  const system = `You draft a ${o.channel === "email" ? "short email" : "short message"} that the user will review and send as themselves${o.name ? ` (${o.name})` : ""}.
${o.sample ? `Match the tone, length, greetings and sign-off of these real messages by the user:\n---\n${o.sample.slice(0, 2500)}\n---` : "Keep it warm, clear and brief, in Indian English."}
Never invent facts, dates or amounts that are not in the request. Return JSON: {"subject": "only for email", "text": "..."}`;
  return jsonJob(ctx, "draft", system, o.request, (v) => {
    const t = asString((v as any)?.text).trim();
    if (!t) throw new Error("empty draft");
    return { subject: (v as any)?.subject ? asString((v as any).subject) : undefined, text: t };
  }, 900);
}
