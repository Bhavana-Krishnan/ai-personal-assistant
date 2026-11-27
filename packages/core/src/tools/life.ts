// AI tools for home, family, growth and follow-ups.
import type { ToolDef } from "./index.ts";
import type { JsonSchema } from "../types.ts";
import { helperMonth, habitStreak } from "../life.ts";
import { ageInMonths } from "../time.ts";

const S = (description?: string, extra: Record<string, unknown> = {}) => ({ type: "string", ...(description ? { description } : {}), ...extra });
const N = (description?: string) => ({ type: "number", ...(description ? { description } : {}) });
const A = (description?: string) => ({ type: "array", items: { type: "string" }, ...(description ? { description } : {}) });
const obj = (properties: Record<string, unknown>, required: string[] = []): JsonSchema => ({ type: "object", properties, required });
const D = "YYYY-MM-DD";

export const LIFE_TOOLS: ToolDef[] = [
  // ── core: search and voice notes ──
  { name: "search_everything", module: "core", description: "Search everything the user has said or saved: voice notes, journal, notes, meetings and minutes, remembered facts, tasks, bills, people, follow-ups. Use for 'what did I say about…', 'when did we decide…'.",
    parameters: obj({ query: S("keywords") }, ["query"]), run: async (a, { veda }) => veda.life.search(String(a.query)) },
  { name: "undo_last", module: "core", description: "Undo the most recent batch of changes VEDA made (only when the user asks to undo).", parameters: obj({}),
    run: async (_a, { veda }) => { const b = await veda.undo(); return b ? { undone: b.label, changes: b.changes.length } : { undone: null, note: "Nothing to undo" }; } },

  // ── home ──
  { name: "add_bill", module: "home", description: "Track a bill or renewal: electricity, water, gas cylinder, rent, maintenance, school fees, insurance, mobile/DTH recharge, internet, EMI, subscription.",
    parameters: obj({ name: S(), category: S(undefined, { enum: ["electricity", "water", "gas", "rent", "maintenance", "school", "insurance", "mobile", "internet", "dth", "emi", "subscription", "other"] }), amount_inr: N(), next_due: S(D), repeat: S(undefined, { enum: ["monthly", "bimonthly", "quarterly", "yearly", "once"] }), remind_days_before: N(), autopay: { type: "boolean" } }, ["name", "next_due"]),
    run: async (a, { veda }) => veda.life.addBill({ name: a.name, category: a.category, amountInr: a.amount_inr, nextDue: a.next_due, repeat: a.repeat, remindDaysBefore: a.remind_days_before, autopay: a.autopay }) },
  { name: "list_bills", module: "home", description: "Bills and renewals, soonest due first.", parameters: obj({ within_days: N("only those due within N days") }),
    run: async (a, { veda }) => (a.within_days ? veda.life.billsDue(Number(a.within_days)) : veda.life.bills()) },
  { name: "mark_bill_paid", module: "home", description: "Mark a bill paid; moves it to its next due date.", parameters: obj({ id: S(), amount_inr: N() }, ["id"]),
    run: async (a, { veda }) => veda.life.payBill(String(a.id), a.amount_inr) },
  { name: "add_helper", module: "home", description: "Add household help (maid, cook, driver, nanny) with monthly salary and pay day.",
    parameters: obj({ name: S(), role: S(undefined, { enum: ["maid", "cook", "driver", "nanny", "gardener", "other"] }), salary_inr: N(), pay_day: N("day of month"), paid_leaves_per_month: N(), phone: S() }, ["name", "salary_inr"]),
    run: async (a, { veda }) => veda.life.addHelper({ name: a.name, role: a.role, salaryInr: Number(a.salary_inr), payDay: a.pay_day, paidLeavesPerMonth: a.paid_leaves_per_month, phone: a.phone }) },
  { name: "mark_attendance", module: "home", description: "Mark household help present, absent, half day or on leave.",
    parameters: obj({ helper: S("name or id"), status: S(undefined, { enum: ["present", "absent", "half", "leave"] }), date: S(D) }, ["helper", "status"]),
    run: async (a, { veda }) => { const h = await veda.life.findHelper(String(a.helper)); if (!h) throw new Error(`No helper named ${a.helper}`); return veda.life.markAttendance(h.id, a.status, a.date); } },
  { name: "helper_salary", module: "home", description: "This month's attendance and salary payable for a helper (deducts unpaid leave and advances).",
    parameters: obj({ helper: S("name or id"), month: S("YYYY-MM") }, ["helper"]),
    run: async (a, { veda }) => { const h = await veda.life.findHelper(String(a.helper)); if (!h) throw new Error(`No helper named ${a.helper}`); return { name: h.name, ...helperMonth(h, a.month ?? veda.today().slice(0, 7)) }; } },
  { name: "add_medicine_reminder", module: "home", description: "Remind the family to give a medicine a family member already takes. Only record what the user states; never suggest medicines or doses.",
    parameters: obj({ person: S("e.g. Amma, Appa"), medicine: S("name as the user said it"), times: A("HH:MM times"), notes: S("e.g. after food") }, ["person", "medicine", "times"]),
    run: async (a, { veda }) => veda.life.addMed({ person: a.person, medicine: a.medicine, times: a.times ?? [], notes: a.notes }) },
  { name: "list_medicine_reminders", module: "home", description: "Medicine reminders for family members.", parameters: obj({}), run: async (_a, { veda }) => veda.life.meds() },
  { name: "recipe_context", module: ["groceries", "home"], description: "What is at home, the household diet and any baby's age and allergies. Call before suggesting recipes from what's at home.", parameters: obj({}),
    run: async (_a, { veda }) => {
      const [p, pantry, babies] = await Promise.all([veda.profile(), veda.pantry(), veda.babies()]);
      const b = babies[0];
      return { at_home: pantry.map((x) => `${x.name} ${x.qty} ${x.unit}`), diet: p.household.diet, region: p.household.region, people: p.household, baby: b ? { months: ageInMonths(b.dob, veda.today()), allergies: b.allergies } : null };
    } },

  // ── family ──
  { name: "add_person", module: "family", description: "Add a family member or friend with birthday or anniversary (YYYY-MM-DD or MM-DD).",
    parameters: obj({ name: S(), relation: S(), birthday: S(), anniversary: S(), phone: S() }, ["name"]),
    run: async (a, { veda }) => veda.life.addPerson(a) },
  { name: "add_family_event", module: "family", description: "Add a school event, family function or other date, with things to prepare.",
    parameters: obj({ title: S(), date: S(D), kind: S(undefined, { enum: ["school", "family", "festival", "other"] }), prep_days: N(), prep: A("things to get ready") }, ["title", "date"]),
    run: async (a, { veda }) => veda.life.addFamilyEvent({ title: a.title, date: a.date, kind: a.kind, prepDays: a.prep_days, prep: a.prep }) },
  { name: "upcoming_family_dates", module: "family", description: "Birthdays, anniversaries, festivals and family events in the next N days.", parameters: obj({ days: N() }),
    run: async (a, { veda }) => { await veda.life.seedFestivals(); return veda.life.upcoming(Number(a.days) || 45); } },

  // ── growth ──
  { name: "add_habit", module: "growth", description: "Start a habit or protected me-time (e.g. 20 min walk, read before bed).",
    parameters: obj({ title: S(), why: S(), kind: S(undefined, { enum: ["build", "me_time"] }), times_per_week: N(), remind_at: S("HH:MM") }, ["title"]),
    run: async (a, { veda }) => veda.life.addHabit({ title: a.title, why: a.why, kind: a.kind, timesPerWeek: a.times_per_week, remindAt: a.remind_at }) },
  { name: "log_habit", module: "growth", description: "Mark a habit done (or undone) for a day.", parameters: obj({ id: S(), date: S(D) }, ["id"]),
    run: async (a, { veda }) => veda.life.toggleHabit(String(a.id), a.date) },
  { name: "list_habits", module: "growth", description: "Habits with this week's progress and streaks.", parameters: obj({}),
    run: async (_a, { veda }) => (await veda.life.habits()).map((h) => ({ id: h.id, title: h.title, kind: h.kind, timesPerWeek: h.timesPerWeek, ...habitStreak(h, veda.today()) })) },
  { name: "add_goal", module: "growth", description: "Set a personal goal broken into 2-6 small steps; each step becomes a task.",
    parameters: obj({ title: S(), why: S(), target_date: S(D), steps: A() }, ["title", "steps"]),
    run: async (a, { veda }) => veda.life.addGoal({ title: a.title, why: a.why, targetDate: a.target_date, steps: a.steps ?? [] }) },
  { name: "add_journal", module: "growth", description: "Save a journal entry in the user's words.", parameters: obj({ text: S() }, ["text"]),
    run: async (a, { veda }) => veda.life.addJournal(String(a.text)) },

  // ── work follow-ups ──
  { name: "add_waiting", module: "tasks", description: "Track something someone else owes the user (a reply, a file, a payment).",
    parameters: obj({ person: S(), item: S(), due: S(D), contact: S("email or phone if known") }, ["person", "item"]),
    run: async (a, { veda }) => veda.life.addWaiting(a) },
  { name: "list_waiting", module: "tasks", description: "Things the user is waiting on from others.", parameters: obj({}), run: async (_a, { veda }) => veda.life.waiting() },
  { name: "nudge_waiting", module: "tasks", description: "Draft a polite follow-up for a waiting item for the user to send.", parameters: obj({ id: S() }, ["id"]),
    run: async (a, env) => {
      const w = (await env.veda.life.waiting()).find((x) => x.id === a.id); if (!w) throw new Error("No such item");
      const p = await env.veda.profile();
      env.drafts.push({ kind: "share", channel: w.contact?.includes("@") ? "email" : "whatsapp", to: w.contact ? [w.contact] : [], subject: `Following up: ${w.item}`, text: env.veda.life.followUpText(w, p.name) });
      await env.veda.life.updateWaiting(w.id, { lastNudged: env.veda.today() });
      return { status: "draft_ready" };
    } },
  { name: "mark_waiting_done", module: "tasks", description: "Mark a waiting item received.", parameters: obj({ id: S() }, ["id"]),
    run: async (a, { veda }) => veda.life.updateWaiting(String(a.id), { status: "done" }) },
];
