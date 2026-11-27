// Home, family, growth and follow-up features. Shared by the UI and the AI tools.
import type {
  AttendanceStatus, Bill, FamilyEvent, Goal, Habit, Helper, MedReminder, Meeting, MemoryItem, Note, Person, Task, WaitingItem,
} from "./model.ts";
import { newId } from "./store.ts";
import { addDays, normDateTime, weekdayOf } from "./time.ts";
import { festivalEvents } from "./planners/festivals.ts";
import type { Veda } from "./domain.ts";

const pad = (n: number) => String(n).padStart(2, "0");

/** Advance a due date by a repeat step, keeping the day of month where possible. */
export function nextDueAfter(due: string, repeat: Bill["repeat"]): string | null {
  if (repeat === "once") return null;
  const months = repeat === "monthly" ? 1 : repeat === "bimonthly" ? 2 : repeat === "quarterly" ? 3 : 12;
  const [y, m, d] = due.split("-").map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, lastDay))}`;
}

/** Next occurrence (on or after `from`) of a yearly date given as YYYY-MM-DD or MM-DD. */
export function nextYearly(date: string, from: string): string {
  const md = date.length === 10 ? date.slice(5) : date;
  const year = Number(from.slice(0, 4));
  let cand = `${year}-${md}`;
  if (md === "02-29" && !isLeap(year)) cand = `${year}-02-28`;
  if (cand < from) cand = md === "02-29" && !isLeap(year + 1) ? `${year + 1}-02-28` : `${year + 1}-${md}`;
  return cand;
}
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function daysUntil(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5);
}

export interface HelperMonth { month: string; present: number; half: number; absent: number; leave: number; unpaidDays: number; daysInMonth: number; advances: number; payable: number; paid: boolean }

/** Salary for a month: unpaid absences beyond the allowed leaves are deducted pro rata; advances are subtracted. */
export function helperMonth(h: Helper, month: string): HelperMonth {
  const rows = h.attendance.filter((a) => a.date.startsWith(month));
  const count = (s: AttendanceStatus) => rows.filter((a) => a.status === s).length;
  const [y, m] = month.split("-").map(Number) as [number, number];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const off = count("absent") + count("leave") + 0.5 * count("half");
  const unpaidDays = Math.max(0, off - h.paidLeavesPerMonth);
  const advances = h.advances.filter((a) => a.date.startsWith(month)).reduce((s, a) => s + a.amountInr, 0);
  const payable = Math.max(0, Math.round(h.salaryInr - (h.salaryInr / daysInMonth) * unpaidDays - advances));
  return { month, present: count("present"), half: count("half"), absent: count("absent"), leave: count("leave"), unpaidDays, daysInMonth, advances, payable, paid: h.payments.some((p) => p.month === month) };
}

export function habitStreak(h: Habit, today: string): { thisWeek: number; streakDays: number; doneToday: boolean } {
  const set = new Set(h.log);
  const weekStart = addDays(today, -((weekdayOf(today) + 6) % 7)); // Monday
  let thisWeek = 0;
  for (let d = weekStart; d <= today; d = addDays(d, 1)) if (set.has(d)) thisWeek++;
  let streakDays = 0;
  for (let d = set.has(today) ? today : addDays(today, -1); set.has(d); d = addDays(d, -1)) streakDays++;
  return { thisWeek, streakDays, doneToday: set.has(today) };
}

export interface SearchHit { kind: "note" | "voice" | "meeting" | "memory" | "task" | "bill" | "person" | "waiting"; id: string; title: string; snippet: string; date: string; score: number }

function tokens(s: string) { return s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((t) => t.length > 1); }

/** Keyword search over everything stored on the device (no network). */
export function searchItems(query: string, items: { kind: SearchHit["kind"]; id: string; title: string; body: string; date: string }[], limit = 15): SearchHit[] {
  const q = tokens(query).filter((t) => !STOP.has(t));
  if (!q.length) return [];
  const out: SearchHit[] = [];
  for (const it of items) {
    const title = it.title.toLowerCase(), body = it.body.toLowerCase();
    let score = 0;
    for (const t of q) {
      if (title.includes(t)) score += 3;
      const n = body.split(t).length - 1;
      score += Math.min(n, 5);
    }
    if (!score) continue;
    const first = q.map((t) => body.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
    const start = Math.max(0, first - 60);
    const snippet = (start > 0 ? "…" : "") + it.body.slice(start, start + 180).replace(/\s+/g, " ").trim() + (start + 180 < it.body.length ? "…" : "");
    out.push({ kind: it.kind, id: it.id, title: it.title, snippet, date: it.date, score: score + (it.date ? 0.001 * Number(it.date.slice(0, 10).replace(/-/g, "")) / 1e5 : 0) });
  }
  return out.sort((a, b) => b.score - a.score || b.date.localeCompare(a.date)).slice(0, limit);
}
const STOP = new Set(["the", "and", "what", "did", "say", "about", "for", "with", "that", "this", "was", "when", "where", "who", "how", "my", "me", "is", "are", "to", "of", "in", "on", "at", "a", "an", "i", "last", "week"]);

export class Life {
  private v: Veda;
  constructor(v: Veda) { this.v = v; }
  private get s() { return this.v.store; }

  // ── bills and renewals ─────────────────────────────────────────────────
  async addBill(i: { name: string; category?: Bill["category"]; amountInr?: number | null; nextDue: string; repeat?: Bill["repeat"]; remindDaysBefore?: number; autopay?: boolean; notes?: string }) {
    const due = normDateTime(i.nextDue, "nextDue")!.slice(0, 10);
    return this.s.put<Bill>("bills", { id: newId("bill_"), name: i.name.trim(), category: i.category ?? "other", amountInr: i.amountInr ?? null, nextDue: due, repeat: i.repeat ?? "monthly", remindDaysBefore: i.remindDaysBefore ?? 3, autopay: !!i.autopay, active: true, notes: i.notes, payments: [] });
  }
  async bills() { return (await this.s.list<Bill>("bills")).filter((b) => b.active).sort((a, b) => a.nextDue.localeCompare(b.nextDue)); }
  async billsDue(withinDays = 7) { const t = this.v.today(); return (await this.bills()).filter((b) => daysUntil(t, b.nextDue) <= withinDays); }
  async payBill(id: string, amountInr?: number | null) {
    const b = await this.s.get<Bill>("bills", id); if (!b) throw new Error(`No bill ${id}`);
    const payments = [...b.payments, { date: this.v.today(), amountInr: amountInr ?? b.amountInr ?? null, forDue: b.nextDue }];
    const next = nextDueAfter(b.nextDue, b.repeat);
    return this.s.put<Bill>("bills", { ...b, payments, nextDue: next ?? b.nextDue, active: next !== null });
  }
  async updateBill(id: string, patch: Partial<Bill>) { const b = await this.s.get<Bill>("bills", id); if (!b) throw new Error(`No bill ${id}`); return this.s.put("bills", { ...b, ...patch }); }
  async removeBill(id: string) { await this.s.remove("bills", id); }

  // ── household help ─────────────────────────────────────────────────────
  async addHelper(i: { name: string; role?: Helper["role"]; salaryInr: number; payDay?: number; paidLeavesPerMonth?: number; phone?: string }) {
    return this.s.put<Helper>("helpers", { id: newId("h_"), name: i.name.trim(), role: i.role ?? "maid", phone: i.phone, salaryInr: Math.round(i.salaryInr), payDay: Math.min(28, Math.max(1, i.payDay ?? 1)), paidLeavesPerMonth: i.paidLeavesPerMonth ?? 2, active: true, attendance: [], advances: [], payments: [] });
  }
  async helpers() { return (await this.s.list<Helper>("helpers")).filter((h) => h.active); }
  private async helper(id: string) { const h = await this.s.get<Helper>("helpers", id); if (!h) throw new Error(`No helper ${id}`); return h; }
  async findHelper(nameOrId: string) {
    const all = await this.helpers();
    return all.find((h) => h.id === nameOrId) ?? all.find((h) => h.name.toLowerCase() === nameOrId.toLowerCase()) ?? all.find((h) => h.name.toLowerCase().startsWith(nameOrId.toLowerCase()));
  }
  async markAttendance(id: string, status: AttendanceStatus, date?: string) {
    const h = await this.helper(id); const d = (normDateTime(date, "date") ?? this.v.today()).slice(0, 10);
    return this.s.put<Helper>("helpers", { ...h, attendance: [...h.attendance.filter((a) => a.date !== d), { date: d, status }] });
  }
  async addAdvance(id: string, amountInr: number, note?: string) {
    const h = await this.helper(id);
    return this.s.put<Helper>("helpers", { ...h, advances: [...h.advances, { date: this.v.today(), amountInr: Math.round(amountInr), note }] });
  }
  async paySalary(id: string, month: string, amountInr?: number) {
    const h = await this.helper(id);
    const amt = amountInr ?? helperMonth(h, month).payable;
    return this.s.put<Helper>("helpers", { ...h, payments: [...h.payments.filter((p) => p.month !== month), { month, amountInr: Math.round(amt), date: this.v.today() }] });
  }
  async removeHelper(id: string) { const h = await this.helper(id); await this.s.put("helpers", { ...h, active: false }); }

  // ── elders' medicine reminders (as entered by the family) ──────────────
  async addMed(i: { person: string; medicine: string; times: string[]; days?: number[]; notes?: string }) {
    const times = i.times.map((t) => t.trim()).filter((t) => /^\d{1,2}:\d{2}$/.test(t)).map((t) => t.padStart(5, "0"));
    if (!times.length) throw new Error("Add at least one time, like 08:00");
    return this.s.put<MedReminder>("meds", { id: newId("med_"), person: i.person.trim(), medicine: i.medicine.trim(), times, days: i.days ?? [], notes: i.notes, active: true, log: [] });
  }
  async meds() { return (await this.s.list<MedReminder>("meds")).filter((m) => m.active).sort((a, b) => a.person.localeCompare(b.person)); }
  async markMedGiven(id: string, time: string, date?: string) {
    const m = await this.s.get<MedReminder>("meds", id); if (!m) throw new Error("No such reminder");
    const d = date ?? this.v.today();
    return this.s.put<MedReminder>("meds", { ...m, log: [...m.log.filter((l) => !(l.date === d && l.time === time)), { date: d, time }] });
  }
  async stopMed(id: string) { const m = await this.s.get<MedReminder>("meds", id); if (m) await this.s.put("meds", { ...m, active: false }); }

  // ── family people and dates ────────────────────────────────────────────
  async addPerson(i: { name: string; relation?: string; birthday?: string | null; anniversary?: string | null; phone?: string; notes?: string }) {
    const norm = (v?: string | null) => (v ? (/^\d{2}-\d{2}$/.test(v) ? v : normDateTime(v, "date")!.slice(0, 10)) : null);
    return this.s.put<Person>("people", { id: newId("pp_"), name: i.name.trim(), relation: i.relation ?? "", birthday: norm(i.birthday), anniversary: norm(i.anniversary), phone: i.phone, notes: i.notes });
  }
  async people() { return (await this.s.list<Person>("people")).sort((a, b) => a.name.localeCompare(b.name)); }
  async removePerson(id: string) { await this.s.remove("people", id); }
  async addFamilyEvent(i: { title: string; date: string; kind?: FamilyEvent["kind"]; prepDays?: number; prep?: string[]; notes?: string }) {
    return this.s.put<FamilyEvent>("family_events", { id: newId("fe_"), title: i.title.trim(), date: normDateTime(i.date, "date")!.slice(0, 10), kind: i.kind ?? "family", prepDays: i.prepDays ?? 3, prep: i.prep ?? [], notes: i.notes });
  }
  /** Add this year's festivals for the user's region once; safe to call repeatedly. */
  async seedFestivals() {
    const p = await this.v.profile();
    const t = this.v.today();
    const existing = new Set((await this.s.list<FamilyEvent>("family_events")).map((e) => e.id));
    for (const f of festivalEvents(p.household.region, t, addDays(t, 400))) if (!existing.has(f.id)) await this.s.put("family_events", f);
  }
  async updateFamilyEvent(id: string, patch: Partial<FamilyEvent>) { const e = await this.s.get<FamilyEvent>("family_events", id); if (!e) throw new Error("No such event"); return this.s.put("family_events", { ...e, ...patch }); }
  async removeFamilyEvent(id: string) { await this.s.remove("family_events", id); }

  /** Birthdays, anniversaries, festivals and family events coming up, soonest first. */
  async upcoming(days = 60) {
    const t = this.v.today(), end = addDays(t, days);
    const out: { id: string; title: string; date: string; kind: string; inDays: number; prep: string[]; prepDays: number; approximate?: boolean; personId?: string }[] = [];
    for (const p of await this.people()) {
      if (p.birthday) { const d = nextYearly(p.birthday, t); if (d <= end) out.push({ id: `bday_${p.id}`, title: `${p.name}'s birthday`, date: d, kind: "birthday", inDays: daysUntil(t, d), prep: ["Gift", "Wishes or call"], prepDays: 3, personId: p.id }); }
      if (p.anniversary) { const d = nextYearly(p.anniversary, t); if (d <= end) out.push({ id: `anniv_${p.id}`, title: `${p.name}'s anniversary`, date: d, kind: "anniversary", inDays: daysUntil(t, d), prep: ["Wishes or call"], prepDays: 2, personId: p.id }); }
    }
    for (const e of await this.s.list<FamilyEvent>("family_events")) {
      if (e.hidden || e.date < t || e.date > end) continue;
      out.push({ id: e.id, title: e.title, date: e.date, kind: e.kind, inDays: daysUntil(t, e.date), prep: e.prep, prepDays: e.prepDays, approximate: e.approximate });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  // ── work: waiting on others ────────────────────────────────────────────
  async addWaiting(i: { person: string; item: string; due?: string | null; source?: string; contact?: string }) {
    return this.s.put<WaitingItem>("waiting", { id: newId("w_"), person: i.person.trim(), item: i.item.trim(), due: normDateTime(i.due ?? null, "due")?.slice(0, 10) ?? null, source: i.source, contact: i.contact, status: "waiting", created: this.v.now(), lastNudged: null });
  }
  async waiting(status: WaitingItem["status"] = "waiting") { return (await this.s.list<WaitingItem>("waiting")).filter((w) => w.status === status).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999")); }
  async updateWaiting(id: string, patch: Partial<WaitingItem>) { const w = await this.s.get<WaitingItem>("waiting", id); if (!w) throw new Error("No such item"); return this.s.put("waiting", { ...w, ...patch }); }
  /** A polite follow-up message, ready to share. */
  followUpText(w: WaitingItem, fromName: string) {
    const due = w.due ? ` We'd planned it for ${w.due}.` : "";
    return `Hi ${w.person.split(" ")[0]}, just checking on ${w.item}.${due} Let me know if anything is holding it up. Thanks!${fromName ? `\n— ${fromName.split(" ")[0]}` : ""}`;
  }

  // ── growth: habits and goals ───────────────────────────────────────────
  async addHabit(i: { title: string; why?: string; kind?: Habit["kind"]; timesPerWeek?: number; remindAt?: string | null }) {
    return this.s.put<Habit>("habits", { id: newId("hb_"), title: i.title.trim(), why: i.why, kind: i.kind ?? "build", timesPerWeek: Math.min(7, Math.max(1, i.timesPerWeek ?? 7)), remindAt: i.remindAt ?? null, log: [], active: true, created: this.v.now() });
  }
  async habits() { return (await this.s.list<Habit>("habits")).filter((h) => h.active); }
  async toggleHabit(id: string, date?: string) {
    const h = await this.s.get<Habit>("habits", id); if (!h) throw new Error("No such habit");
    const d = date ?? this.v.today();
    const log = h.log.includes(d) ? h.log.filter((x) => x !== d) : [...h.log, d].sort();
    return this.s.put<Habit>("habits", { ...h, log });
  }
  async archiveHabit(id: string) { const h = await this.s.get<Habit>("habits", id); if (h) await this.s.put("habits", { ...h, active: false }); }
  /** A goal with small steps; each step becomes a task. */
  async addGoal(i: { title: string; why?: string; targetDate?: string | null; steps?: string[] }) {
    const steps: Goal["steps"] = [];
    for (const [n, st] of (i.steps ?? []).entries()) {
      const t = await this.v.addTask({ title: st, category: "growth", priority: "medium", due: i.targetDate ? null : null, source: `goal:${i.title}`, notes: `Step ${n + 1} of goal: ${i.title}` });
      steps.push({ title: st, taskId: t.id, done: false });
    }
    return this.s.put<Goal>("goals", { id: newId("g_"), title: i.title.trim(), why: i.why, targetDate: normDateTime(i.targetDate ?? null, "targetDate")?.slice(0, 10) ?? null, steps, status: "active", created: this.v.now() });
  }
  async goals() {
    const tasks = new Map((await this.v.tasks({ status: "all" })).map((t) => [t.id, t] as [string, Task]));
    return (await this.s.list<Goal>("goals")).map((g) => ({ ...g, steps: g.steps.map((s) => ({ ...s, done: s.done || (s.taskId ? tasks.get(s.taskId)?.status === "done" : false) })) }));
  }
  async updateGoal(id: string, patch: Partial<Goal>) { const g = await this.s.get<Goal>("goals", id); if (!g) throw new Error("No such goal"); return this.s.put("goals", { ...g, ...patch }); }

  // ── journal and voice notes ────────────────────────────────────────────
  async addJournal(text: string, source: Note["source"] = "typed") { return this.s.put<Note>("notes", { id: newId("n_"), topic: "Journal", body: text.trim(), created: this.v.now(), source }); }
  async addVoiceNote(text: string) { return this.s.put<Note>("notes", { id: newId("n_"), topic: "Voice note", body: text.trim(), created: this.v.now(), source: "voice" }); }
  async notesByTopic(topic: string) { return (await this.s.list<Note>("notes")).filter((n) => n.topic === topic).sort((a, b) => b.created.localeCompare(a.created)); }

  // ── search everything ──────────────────────────────────────────────────
  async search(query: string, limit = 15) {
    const [notes, meetings, memory, tasks, bills, people, waiting] = await Promise.all([
      this.s.list<Note>("notes"), this.s.list<Meeting>("meetings"), this.s.list<MemoryItem>("memory"), this.s.list<Task>("tasks"),
      this.s.list<Bill>("bills"), this.s.list<Person>("people"), this.s.list<WaitingItem>("waiting"),
    ]);
    return searchItems(query, [
      ...notes.map((n) => ({ kind: (n.source === "voice" ? "voice" : "note") as SearchHit["kind"], id: n.id, title: n.topic, body: n.body, date: n.created })),
      ...meetings.map((m) => ({ kind: "meeting" as const, id: m.id, title: m.title, body: [m.minutes?.summary, ...(m.minutes?.decisions ?? []), ...(m.minutes?.actions ?? []).map((a) => `${a.task} (${a.owner})`), m.transcript].filter(Boolean).join("\n"), date: m.startedAt })),
      ...memory.map((m) => ({ kind: "memory" as const, id: m.id, title: "Remembered", body: m.text, date: m.created })),
      ...tasks.map((t) => ({ kind: "task" as const, id: t.id, title: t.title, body: [t.title, t.notes].filter(Boolean).join("\n"), date: t.created })),
      ...bills.map((b) => ({ kind: "bill" as const, id: b.id, title: b.name, body: `${b.name} ${b.category} due ${b.nextDue} ${b.notes ?? ""}`, date: b.nextDue })),
      ...people.map((p) => ({ kind: "person" as const, id: p.id, title: p.name, body: `${p.name} ${p.relation} ${p.notes ?? ""}`, date: "" })),
      ...waiting.map((w) => ({ kind: "waiting" as const, id: w.id, title: `${w.person}: ${w.item}`, body: `${w.person} ${w.item}`, date: w.created })),
    ], limit);
  }
}
