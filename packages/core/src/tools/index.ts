// Tools the assistant can call, grouped by module. Only tools of enabled modules
// are offered to the model. Anything that reaches another person returns a draft.
import type { JsonSchema, ModuleId, ToolSpec } from "../types.ts";
import type { Veda } from "../domain.ts";
import type { GroceryCategory } from "../model.ts";
import { babySafetyNotice, foodIdeas, nextStep, summariseDay } from "../planners/baby.ts";
import { ageInMonths, nextFriday, localParts } from "../time.ts";
import { listText, minutesText, quickCommerceText } from "../share.ts";
import { LIFE_TOOLS } from "./life.ts";

export interface ToolDraft { kind: "share"; channel: "whatsapp" | "email" | "sms" | "any"; to: string[]; subject?: string; text: string }

export interface ToolEnv {
  veda: Veda;
  /** Drafts collected during a turn; the UI shows them for approval. */
  drafts: ToolDraft[];
}

export interface ToolDef {
  name: string;
  module: ModuleId | ModuleId[];
  description: string;
  parameters: JsonSchema;
  run(args: any, env: ToolEnv): Promise<unknown>;
}

const S = (description?: string, extra: Record<string, unknown> = {}) => ({ type: "string", ...(description ? { description } : {}), ...extra });
const N = (description?: string) => ({ type: "number", ...(description ? { description } : {}) });
const obj = (properties: Record<string, unknown>, required: string[] = []): JsonSchema => ({ type: "object", properties, required });
const DT = "Local date or date-time, e.g. 2026-11-23 or 2026-11-23T09:30";
const PRIO = S(undefined, { enum: ["low", "medium", "high"] });

async function firstBaby(env: ToolEnv, babyId?: string) {
  const babies = await env.veda.babies();
  const b = babyId ? babies.find((x) => x.id === babyId) : babies[0];
  if (!b) throw new Error("No baby profile yet. Ask the user to add one in the Baby tab.");
  return b;
}

export const TOOLS: ToolDef[] = [
  // ── core ──
  { name: "get_now", module: "core", description: "Current local date, time and weekday. Call before resolving 'today', 'tomorrow' or weekday names.",
    parameters: obj({}), run: async (_a, { veda }) => { const p = localParts(veda.clock.now(), veda.clock.tz); return { now: veda.now(), weekday: p.weekday, timezone: veda.clock.tz }; } },
  { name: "get_today", module: "core", description: "Snapshot of today: due tasks, events, baby next step, grocery budget.",
    parameters: obj({}), run: async (_a, { veda }) => {
      const s = await veda.snapshot();
      const out: Record<string, unknown> = { day: s.day, now: s.now, due_tasks: s.due.map(t => ({ id: t.id, title: t.title, due: t.due, priority: t.priority })), events: s.events.map(e => ({ id: e.id, title: e.title, start: e.start, end: e.end })), open_task_count: s.tasks.length };
      if (s.modules.includes("groceries")) out.grocery_budget = s.budget;
      if (s.modules.includes("baby") && s.babies[0]) out.baby_next = nextStep(await veda.routine(s.babies[0].id), s.now.slice(11, 16));
      return out;
    } },
  { name: "remember", module: "core", description: "Save a lasting fact or preference the user stated (e.g. 'standup is at 10', 'we are vegetarian'). Only what the user said.",
    parameters: obj({ text: S("The fact, in one short sentence") }, ["text"]), run: async (a, { veda }) => veda.remember(String(a.text), "assistant") },
  { name: "list_memory", module: "core", description: "List everything remembered about the user.", parameters: obj({}), run: async (_a, { veda }) => veda.memories() },
  { name: "forget", module: "core", description: "Delete a remembered fact by id.", parameters: obj({ id: S() }, ["id"]), run: async (a, { veda }) => { await veda.forget(String(a.id)); return { forgotten: a.id }; } },
  { name: "add_note", module: "core", description: "Save a longer note under a topic.", parameters: obj({ topic: S(), body: S() }, ["topic", "body"]), run: async (a, { veda }) => veda.addNote(String(a.topic), String(a.body)) },
  { name: "search_notes", module: "core", description: "Search saved notes.", parameters: obj({ query: S() }), run: async (a, { veda }) => veda.searchNotes(String(a.query ?? "")) },
  { name: "draft_share", module: "core", description: "Prepare a message for the user to review and send (WhatsApp, email or SMS). Never claims it was sent.",
    parameters: obj({ channel: S(undefined, { enum: ["whatsapp", "email", "sms", "any"] }), to: { type: "array", items: { type: "string" }, description: "emails or phone numbers if known" }, subject: S(), text: S() }, ["channel", "text"]),
    run: async (a, env) => { env.drafts.push({ kind: "share", channel: a.channel ?? "any", to: Array.isArray(a.to) ? a.to : [], subject: a.subject, text: String(a.text) }); return { status: "draft_ready", note: "Shown to the user for review. Tell them to tap Send." }; } },

  // ── tasks and calendar ──
  { name: "add_task", module: "tasks", description: "Create a to-do.",
    parameters: obj({ title: S(), due: S(DT), priority: PRIO, category: S("work|home|baby|study|business|health|general"), notes: S(), repeat: S(undefined, { enum: ["none", "daily", "weekly", "monthly"] }) }, ["title"]),
    run: async (a, { veda }) => veda.addTask(a) },
  { name: "list_tasks", module: "tasks", description: "List tasks.", parameters: obj({ status: S(undefined, { enum: ["open", "done", "all"] }), category: S() }),
    run: async (a, { veda }) => (await veda.tasks({ status: a.status ?? "open", category: a.category })).map(t => ({ id: t.id, title: t.title, due: t.due, priority: t.priority, category: t.category, status: t.status })) },
  { name: "update_task", module: "tasks", description: "Change a task, or mark it done / dropped.",
    parameters: obj({ id: S(), title: S(), due: S(DT), priority: PRIO, status: S(undefined, { enum: ["open", "done", "dropped"] }), notes: S() }, ["id"]),
    run: async (a, { veda }) => { const { id, ...patch } = a; return veda.updateTask(String(id), patch); } },
  { name: "add_event", module: "tasks", description: "Add a calendar event with a reminder.",
    parameters: obj({ title: S(), start: S(DT), end: S(DT), category: S(), remind_min: N("minutes before"), repeat: S(undefined, { enum: ["none", "daily", "weekly", "monthly"] }) }, ["title", "start"]),
    run: async (a, { veda }) => veda.addEvent({ title: a.title, start: a.start, end: a.end, category: a.category, remindMin: a.remind_min, repeat: a.repeat }) },
  { name: "list_events", module: "tasks", description: "List events between two dates (YYYY-MM-DD).", parameters: obj({ from: S(), to: S() }),
    run: async (a, { veda }) => veda.events(a.from, a.to) },
  { name: "delete_event", module: "tasks", description: "Delete an event.", parameters: obj({ id: S() }, ["id"]), run: async (a, { veda }) => { await veda.deleteEvent(String(a.id)); return { deleted: a.id }; } },

  // ── meetings ──
  { name: "list_meetings", module: "meetings", description: "Recent meetings with status.", parameters: obj({}),
    run: async (_a, { veda }) => (await veda.meetings()).slice(0, 15).map(m => ({ id: m.id, title: m.title, date: m.startedAt, status: m.status, attendees: m.attendees.map(x => x.name) })) },
  { name: "get_meeting", module: "meetings", description: "Full minutes (and transcript excerpt) of one meeting.", parameters: obj({ id: S() }, ["id"]),
    run: async (a, { veda }) => { const m = await veda.meeting(String(a.id)); return { ...m, transcript: m.transcript.slice(0, 6000) }; } },
  { name: "share_minutes", module: "meetings", description: "Draft the minutes of a meeting for the user to send to attendees.", parameters: obj({ id: S(), channel: S(undefined, { enum: ["whatsapp", "email", "any"] }) }, ["id"]),
    run: async (a, env) => {
      const m = await env.veda.meeting(String(a.id));
      if (!m.minutes) throw new Error("This meeting has no minutes yet.");
      env.drafts.push({ kind: "share", channel: a.channel ?? "any", to: m.attendees.map(x => x.email || x.phone || "").filter(Boolean), subject: `Minutes: ${m.title}`, text: minutesText(m, m.minutes) });
      return { status: "draft_ready" };
    } },

  // ── baby ──
  { name: "baby_status", module: "baby", description: "Baby profile, age, next routine step and today's logs.", parameters: obj({ baby_id: S() }),
    run: async (a, env) => {
      const b = await firstBaby(env, a.baby_id); const day = env.veda.today();
      const routine = await env.veda.routine(b.id);
      return { baby: b, age_months: ageInMonths(b.dob, day), next: nextStep(routine, env.veda.now().slice(11, 16)), today: summariseDay(await env.veda.babyLogs(b.id, day), day), routine };
    } },
  { name: "log_baby", module: "baby", description: "Log a feed, sleep, diaper, medicine given (name/time only, as the parent says) or a new food introduced.",
    parameters: obj({ kind: S(undefined, { enum: ["feed", "sleep", "diaper", "medicine", "food_intro"] }), start: S(DT), end: S(DT), detail: S("e.g. 'left side 15 min', '120 ml formula', 'ragi porridge'") }, ["kind"]),
    run: async (a, env) => { const b = await firstBaby(env); const detail: Record<string, unknown> = { text: a.detail ?? "" }; if (a.kind === "food_intro") detail.food = a.detail ?? ""; return env.veda.logBaby(b.id, a.kind, detail, a.start, a.end); } },
  { name: "shift_baby_routine", module: "baby", description: "Shift baby's routine from a time onward by N minutes (late wake-up, long nap).",
    parameters: obj({ from_time: S("HH:MM"), minutes: N() }, ["from_time", "minutes"]), run: async (a, env) => env.veda.shiftRoutine((await firstBaby(env)).id, String(a.from_time), Number(a.minutes)) },
  { name: "baby_food_ideas", module: "baby", description: "Age-appropriate Indian food ideas for the baby (suggestions, not medical advice).", parameters: obj({}),
    run: async (_a, env) => { const b = await firstBaby(env); const m = ageInMonths(b.dob, env.veda.today()); return { age_months: m, ideas: foodIdeas(m), allergies: b.allergies, rule: "Introduce one new food at a time and watch for 3 days." }; } },
  { name: "save_meal", module: ["baby", "groceries"], description: "Save a planned meal for a day (family or baby). Ingredients feed the vegetable list.",
    parameters: obj({ day: S("YYYY-MM-DD"), slot: S("breakfast|lunch|snack|dinner"), who: S(undefined, { enum: ["family", "baby"] }), items: { type: "array", items: { type: "string" } } }, ["day", "slot", "items"]),
    run: async (a, { veda }) => veda.saveMeal(String(a.day), String(a.slot), a.who === "baby" ? "baby" : "family", (a.items ?? []).map(String)) },
  { name: "add_vaccine", module: "baby", description: "Add a vaccine or check-up date the parent read from the baby's card.", parameters: obj({ name: S(), due: S("YYYY-MM-DD") }, ["name", "due"]),
    run: async (a, env) => env.veda.addVaccine((await firstBaby(env)).id, String(a.name), String(a.due)) },

  // ── groceries ──
  { name: "list_pantry", module: "groceries", description: "What is at home.", parameters: obj({}), run: async (_a, { veda }) => veda.pantry() },
  { name: "update_pantry", module: "groceries", description: "Set how much of an item is at home (0 removes it).", parameters: obj({ name: S(), qty: N(), unit: S("kg|g|L|pc|bunch|pack|dozen"), category: S() }, ["name", "qty", "unit"]),
    run: async (a, { veda }) => veda.setPantry(String(a.name), Number(a.qty), String(a.unit), (a.category ?? "other") as GroceryCategory) },
  { name: "build_monthly_list", module: "groceries", description: "Build this month's grocery list sized to the household and fitted to the monthly budget.", parameters: obj({}),
    run: async (_a, { veda }) => { const l = await veda.buildMonthly(); return { id: l.id, total: l.estTotal, budget: l.budget, cuts: l.cuts, items: l.items.length, text: listText(l) }; } },
  { name: "build_weekly_veg_list", module: "groceries", description: "Build the Friday vegetable and fruit list from the coming week's meals, pantry and weekly budget.", parameters: obj({}),
    run: async (_a, { veda }) => { const l = await veda.buildWeeklyVeg(nextFriday(veda.today())); return { id: l.id, total: l.estTotal, budget: l.budget, cuts: l.cuts, text: listText(l) }; } },
  { name: "share_list", module: "groceries", description: "Draft a grocery list for the user to send (WhatsApp) or paste into Blinkit / Zepto / BigBasket.", parameters: obj({ id: S(), format: S(undefined, { enum: ["whatsapp", "quick_commerce"] }) }, ["id"]),
    run: async (a, env) => {
      const l = (await env.veda.lists()).find(x => x.id === a.id); if (!l) throw new Error("No such list");
      env.drafts.push({ kind: "share", channel: a.format === "quick_commerce" ? "any" : "whatsapp", to: [], text: a.format === "quick_commerce" ? quickCommerceText(l) : listText(l) });
      return { status: "draft_ready" };
    } },
  { name: "log_spend", module: "groceries", description: "Record money spent on groceries.", parameters: obj({ amount_inr: N(), shop: S(), date: S("YYYY-MM-DD"), note: S() }, ["amount_inr"]),
    run: async (a, { veda }) => veda.logSpend(Number(a.amount_inr), a.shop, undefined, a.note, a.date) },
  { name: "budget_status", module: "groceries", description: "This month's grocery spend against budget.", parameters: obj({}), run: async (_a, { veda }) => veda.budget() },

  // ── career ──
  { name: "add_application", module: "career", description: "Track a job application.", parameters: obj({ company: S(), role: S(), status: S(undefined, { enum: ["saved", "applied", "screening", "interview", "offer", "rejected", "withdrawn"] }), link: S(), follow_up: S("YYYY-MM-DD"), notes: S() }, ["company", "role"]),
    run: async (a, { veda }) => veda.addApplication({ ...a, followUp: a.follow_up }) },
  { name: "list_applications", module: "career", description: "List job applications.", parameters: obj({}), run: async (_a, { veda }) => veda.applications() },
  { name: "update_application", module: "career", description: "Update an application's status, notes or follow-up date.", parameters: obj({ id: S(), status: S(), notes: S(), follow_up: S() }, ["id"]),
    run: async (a, { veda }) => veda.updateApplication(String(a.id), { status: a.status, notes: a.notes, followUp: a.follow_up }) },
];

export function toolsFor(modules: ModuleId[]): ToolDef[] {
  const on = new Set<ModuleId>(["core", ...modules]);
  return [...TOOLS, ...LIFE_TOOLS].filter((t) => (Array.isArray(t.module) ? t.module : [t.module]).some((m) => on.has(m)));
}

export function toolSpecs(tools: ToolDef[]): ToolSpec[] {
  return tools.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
}

export async function runTool(tools: ToolDef[], name: string, args: Record<string, unknown>, env: ToolEnv): Promise<{ content: string; isError: boolean }> {
  const t = tools.find((x) => x.name === name);
  if (!t) return { content: JSON.stringify({ error: `Unknown or disabled tool: ${name}` }), isError: true };
  try {
    const r = await t.run(args ?? {}, env);
    return { content: JSON.stringify(r ?? { ok: true }), isError: false };
  } catch (e: any) {
    return { content: JSON.stringify({ error: e?.message ?? String(e) }), isError: true };
  }
}

export { babySafetyNotice };
