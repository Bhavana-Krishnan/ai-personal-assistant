// Domain operations shared by the UI and the AI tools, so both behave identically.
import type {
  AppSettings, Baby, BabyLog, BabyLogKind, CalEvent, GroceryList, Meal, MemoryItem, Meeting, Minutes, Note,
  PantryItem, Priority, Profile, RoutineStep, Spend, Task, Vaccine, Application, AppStatus, UsageRecord,
} from "./model.ts";
import { DEFAULT_PROFILE, DEFAULT_SETTINGS } from "./model.ts";
import { newId, UndoableStore, type Store } from "./store.ts";
import { Life } from "./life.ts";
import { addDays, nowIso, normDateTime, today, type Clock } from "./time.ts";
import { addListToPantry, buildMonthlyList, buildWeeklyVegList, budgetStatus, mealsForWeek } from "./planners/grocery.ts";
import { buildRoutine, shiftRoutine } from "./planners/baby.ts";
import type { PlanSlot } from "./jobs.ts";

export class Veda {
  store: UndoableStore;
  clock: Clock;
  life: Life;
  constructor(store: Store, clock: Clock) {
    this.store = store instanceof UndoableStore ? store : new UndoableStore(store);
    this.clock = clock;
    this.life = new Life(this);
  }

  /** Group the changes made inside `fn` so the user can undo them in one tap. */
  async undoable<T>(label: string, fn: () => Promise<T>): Promise<T> {
    this.store.begin(label, this.now());
    try { return await fn(); } finally { this.store.end(); }
  }
  lastChange() { return this.store.last(); }
  undo() { return this.store.undo(); }

  now() { return nowIso(this.clock); }
  today() { return today(this.clock); }

  // ── settings and profile ─────────────────────────────────────────────────
  async settings(): Promise<AppSettings> { return { ...DEFAULT_SETTINGS, ...(await this.store.getSetting<Partial<AppSettings>>("settings", {})) }; }
  async saveSettings(patch: Partial<AppSettings>) { const s = { ...(await this.settings()), ...patch }; await this.store.setSetting("settings", s); return s; }
  async profile(): Promise<Profile> {
    const p = await this.store.getSetting<Partial<Profile>>("profile", {});
    return { ...DEFAULT_PROFILE, ...p, household: { ...DEFAULT_PROFILE.household, ...(p.household ?? {}) }, budgets: { ...DEFAULT_PROFILE.budgets, ...(p.budgets ?? {}) } };
  }
  async saveProfile(patch: Partial<Profile>) { const p = { ...(await this.profile()), ...patch }; await this.store.setSetting("profile", p); return p; }

  // ── memory and notes ─────────────────────────────────────────────────────
  async remember(text: string, source: MemoryItem["source"] = "assistant") {
    const all = await this.store.list<MemoryItem>("memory");
    const dup = all.find((m) => m.text.toLowerCase() === text.trim().toLowerCase());
    if (dup) return dup;
    return this.store.put<MemoryItem>("memory", { id: newId("m_"), text: text.trim(), source, created: this.now() });
  }
  async memories() { return (await this.store.list<MemoryItem>("memory")).sort((a, b) => a.created.localeCompare(b.created)); }
  async forget(id: string) { await this.store.remove("memory", id); }
  async addNote(topic: string, body: string) { return this.store.put<Note>("notes", { id: newId("n_"), topic, body, created: this.now() }); }
  async searchNotes(q: string) {
    const t = q.toLowerCase();
    return (await this.store.list<Note>("notes")).filter((n) => !t || n.topic.toLowerCase().includes(t) || n.body.toLowerCase().includes(t)).sort((a, b) => b.created.localeCompare(a.created)).slice(0, 20);
  }

  // ── tasks ────────────────────────────────────────────────────────────────
  async addTask(i: { title: string; due?: string | null; priority?: Priority; category?: string; notes?: string; repeat?: Task["repeat"]; source?: string }) {
    if (!i.title?.trim()) throw new Error("title is required");
    const now = this.now();
    return this.store.put<Task>("tasks", {
      id: newId("t_"), title: i.title.trim(), notes: i.notes ?? "", category: i.category ?? "general", priority: i.priority ?? "medium",
      due: normDateTime(i.due, "due"), repeat: i.repeat ?? "none", status: "open", created: now, updated: now, completedAt: null, source: i.source,
    });
  }
  async tasks(filter: { status?: Task["status"] | "all"; category?: string } = {}) {
    const all = await this.store.list<Task>("tasks");
    return all
      .filter((t) => (filter.status ?? "open") === "all" || t.status === (filter.status ?? "open"))
      .filter((t) => !filter.category || t.category === filter.category)
      .sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || prio(b.priority) - prio(a.priority));
  }
  async updateTask(id: string, patch: Partial<Pick<Task, "title" | "notes" | "priority" | "due" | "status" | "category">>) {
    const t = await this.store.get<Task>("tasks", id);
    if (!t) throw new Error(`No task with id ${id}`);
    const next: Task = { ...t, ...patch, due: patch.due !== undefined ? normDateTime(patch.due, "due") : t.due, updated: this.now() };
    if (patch.status === "done" && t.status !== "done") {
      next.completedAt = this.now();
      if (t.repeat && t.repeat !== "none" && t.due) {
        const step = t.repeat === "daily" ? 1 : t.repeat === "weekly" ? 7 : 30;
        await this.addTask({ title: t.title, notes: t.notes, priority: t.priority, category: t.category, repeat: t.repeat, due: addDays(t.due.slice(0, 10), step) + t.due.slice(10) });
      }
    }
    if (patch.status === "open") next.completedAt = null;
    return this.store.put("tasks", next);
  }
  /** Evening wrap-up: move an open task to tomorrow. */
  async moveToTomorrow(id: string) {
    const t = await this.store.get<Task>("tasks", id);
    if (!t) throw new Error(`No task with id ${id}`);
    const time = t.due && t.due.length > 10 ? t.due.slice(10) : "";
    return this.updateTask(id, { due: addDays(this.today(), 1) + time });
  }
  async deleteTask(id: string) { await this.store.remove("tasks", id); }

  // ── events ───────────────────────────────────────────────────────────────
  async addEvent(i: { title: string; start: string; end?: string | null; category?: string; remindMin?: number; repeat?: CalEvent["repeat"]; planDate?: string | null }) {
    const start = normDateTime(i.start, "start");
    if (!start || start.length < 16) throw new Error("start needs a date and time, e.g. 2026-11-23T09:00");
    return this.store.put<CalEvent>("events", {
      id: newId("e_"), title: i.title.trim(), start, end: normDateTime(i.end, "end"), category: i.category ?? "general",
      remindMin: i.remindMin ?? 10, repeat: i.repeat ?? "none", planDate: i.planDate ?? null, created: this.now(),
    });
  }
  async events(from?: string, to?: string) {
    const all = await this.store.list<CalEvent>("events");
    return all.filter((e) => occursBetween(e, from, to)).sort((a, b) => a.start.slice(11).localeCompare(b.start.slice(11)) || a.start.localeCompare(b.start));
  }
  async deleteEvent(id: string) { await this.store.remove("events", id); }
  /** Replace the planner's slots for a day (fixes v2's duplicate-events bug). */
  async applyPlan(day: string, slots: PlanSlot[]) {
    for (const e of await this.store.list<CalEvent>("events")) if (e.planDate === day && !e.locked) await this.store.remove("events", e.id);
    const out: CalEvent[] = [];
    for (const s of slots) {
      const [h, m] = s.time.split(":").map(Number) as [number, number];
      const endMin = h * 60 + m + s.durationMin;
      const end = `${day}T${String(Math.floor(endMin / 60) % 24).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}`;
      const ev = await this.addEvent({ title: s.title, start: `${day}T${s.time}`, end, category: s.category, remindMin: 5, planDate: day });
      if (s.why) { ev.note = s.why; await this.store.put("events", ev); }
      out.push(ev);
    }
    return out;
  }

  /** Slots in today's plan (from the planner or added by the user), in time order. */
  async planSlots(day: string) {
    return (await this.store.list<CalEvent>("events")).filter((e) => e.planDate === day).sort((a, b) => a.start.localeCompare(b.start));
  }
  /** Add your own slot to a day's plan. Re-planning keeps it. */
  async addPlanSlot(day: string, i: { title: string; time: string; durationMin: number }) {
    const ev = await this.addEvent({ title: i.title, start: `${day}T${i.time}`, end: `${day}T${minToHm(hmToMin(i.time) + i.durationMin)}`, remindMin: 5, planDate: day });
    ev.locked = true; return this.store.put("events", ev);
  }
  /** Change a planned slot's title, start time or length. Re-planning keeps it. */
  async editPlanSlot(id: string, patch: { title?: string; time?: string; durationMin?: number }) {
    const e = await this.store.get<CalEvent>("events", id);
    if (!e) throw new Error(`No event with id ${id}`);
    const day = e.start.slice(0, 10);
    const dur = patch.durationMin ?? slotMinutes(e);
    const time = patch.time ?? e.start.slice(11, 16);
    const next: CalEvent = { ...e, title: patch.title?.trim() || e.title, start: `${day}T${time}`, end: `${day}T${minToHm(hmToMin(time) + dur)}`, locked: true };
    return this.store.put("events", next);
  }
  /**
   * Put a day's planned slots in the order given, one after another from `from`
   * (or the earliest of them). Each keeps its length; fixed events (meetings and
   * anything not from the plan) stay where they are, and slots move past them.
   */
  async reorderPlan(day: string, orderedIds: string[], from?: string) {
    const all = await this.store.list<CalEvent>("events");
    const slots = orderedIds.map((id) => all.find((e) => e.id === id)).filter((e): e is CalEvent => !!e);
    if (!slots.length) return [];
    const fixed = all.filter((e) => !orderedIds.includes(e.id) && !e.planDate && e.start.slice(0, 10) === day)
      .map((e) => ({ s: hmToMin(e.start.slice(11, 16)), e: hmToMin((e.end ?? e.start).slice(11, 16)) || hmToMin(e.start.slice(11, 16)) + 30 }))
      .sort((a, b) => a.s - b.s);
    let cur = hmToMin(from ?? slots.map((e) => e.start.slice(11, 16)).sort()[0]!);
    const out: CalEvent[] = [];
    for (const e of slots) {
      const dur = slotMinutes(e);
      for (let moved = true; moved;) {
        moved = false;
        for (const f of fixed) if (cur < f.e && cur + dur > f.s) { cur = f.e; moved = true; }
      }
      out.push(await this.store.put("events", { ...e, start: `${day}T${minToHm(cur)}`, end: `${day}T${minToHm(cur + dur)}`, locked: true }));
      cur += dur;
    }
    return out;
  }

  // ── meetings ─────────────────────────────────────────────────────────────
  async createMeeting(i: { title: string; attendees?: Meeting["attendees"]; transcript?: string; audioUri?: string | null; durationS?: number; startedAt?: string }) {
    return this.store.put<Meeting>("meetings", {
      id: newId("mt_"), title: i.title || "Meeting", startedAt: i.startedAt ?? this.now(), durationS: i.durationS ?? 0, attendees: i.attendees ?? [],
      audioUri: i.audioUri ?? null, transcript: i.transcript ?? "", minutes: null, status: i.transcript ? "transcribed" : "recorded", created: this.now(),
    });
  }
  async meetings() { return (await this.store.list<Meeting>("meetings")).sort((a, b) => b.startedAt.localeCompare(a.startedAt)); }
  async meeting(id: string) { const m = await this.store.get<Meeting>("meetings", id); if (!m) throw new Error(`No meeting with id ${id}`); return m; }
  async updateMeeting(id: string, patch: Partial<Meeting>) { return this.store.put("meetings", { ...(await this.meeting(id)), ...patch }); }
  /** Save minutes and turn the user's own action items into tasks. */
  async saveMinutes(id: string, minutes: Minutes, userName: string) {
    const m = await this.updateMeeting(id, { minutes, status: "minutes_ready" });
    const me = userName.trim().toLowerCase();
    const mine = minutes.actions.filter((a) => {
      const o = a.owner.trim().toLowerCase();
      return o === "" || o === "me" || o === "i" || (me && (o === me || o.split(" ")[0] === me.split(" ")[0]));
    });
    const created: Task[] = [];
    for (const a of mine) created.push(await this.addTask({ title: a.task, due: a.due ?? null, priority: "high", category: "work", source: `meeting:${id}`, notes: `From meeting: ${m.title}` }));
    // Everyone else's items go on the "waiting on others" list (once per meeting).
    const already = new Set((await this.life.waiting()).filter((w) => w.source === `meeting:${id}`).map((w) => `${w.person}|${w.item}`));
    let waiting = 0;
    for (const a of minutes.actions.filter((x) => !mine.includes(x) && x.owner.trim())) {
      if (already.has(`${a.owner}|${a.task}`)) continue;
      const who = m.attendees.find((p) => p.name.toLowerCase().startsWith(a.owner.toLowerCase().split(" ")[0] ?? ""));
      await this.life.addWaiting({ person: a.owner, item: a.task, due: a.due ?? null, source: `meeting:${id}`, contact: who?.email ?? who?.phone });
      waiting++;
    }
    return { meeting: m, tasks: created, waiting };
  }
  async deleteMeeting(id: string) { await this.store.remove("meetings", id); }

  // ── baby ─────────────────────────────────────────────────────────────────
  async babies() { return this.store.list<Baby>("babies"); }
  async saveBaby(b: Omit<Baby, "id"> & { id?: string }) {
    const baby = await this.store.put<Baby>("babies", { ...b, id: b.id ?? newId("b_") });
    const existing = (await this.store.list<RoutineStep>("baby_routine")).filter((s) => s.babyId === baby.id);
    if (!existing.length) await this.resetRoutine(baby.id);
    return baby;
  }
  async resetRoutine(babyId: string, wakeTime = "07:00") {
    const baby = await this.store.get<Baby>("babies", babyId);
    if (!baby) throw new Error("No baby profile yet");
    for (const s of await this.store.list<RoutineStep>("baby_routine")) if (s.babyId === babyId) await this.store.remove("baby_routine", s.id);
    const { label, steps } = buildRoutine(babyId, baby.dob, this.today(), wakeTime, () => newId("r_"));
    for (const s of steps) await this.store.put("baby_routine", s);
    return { label, steps };
  }
  async routine(babyId: string) { return (await this.store.list<RoutineStep>("baby_routine")).filter((s) => s.babyId === babyId).sort((a, b) => a.time.localeCompare(b.time)); }
  async saveRoutineStep(s: RoutineStep) { return this.store.put("baby_routine", s); }
  async shiftRoutine(babyId: string, fromTime: string, deltaMin: number) {
    const shifted = shiftRoutine(await this.routine(babyId), fromTime, deltaMin);
    for (const s of shifted) await this.store.put("baby_routine", s);
    return shifted;
  }
  async logBaby(babyId: string, kind: BabyLogKind, detail: Record<string, unknown> = {}, start?: string, end?: string | null) {
    return this.store.put<BabyLog>("baby_logs", { id: newId("bl_"), babyId, kind, start: normDateTime(start, "start") ?? this.now(), end: normDateTime(end ?? null, "end"), detail });
  }
  async endSleep(logId: string) {
    const l = await this.store.get<BabyLog>("baby_logs", logId);
    if (!l) throw new Error("No such log");
    return this.store.put("baby_logs", { ...l, end: this.now() });
  }
  async babyLogs(babyId: string, sinceDay?: string) {
    return (await this.store.list<BabyLog>("baby_logs")).filter((l) => l.babyId === babyId && (!sinceDay || l.start >= sinceDay)).sort((a, b) => b.start.localeCompare(a.start));
  }
  async addVaccine(babyId: string, name: string, due: string) { return this.store.put<Vaccine>("vaccines", { id: newId("v_"), babyId, name, due: normDateTime(due, "due")!.slice(0, 10), doneAt: null }); }
  async vaccines(babyId?: string) { return (await this.store.list<Vaccine>("vaccines")).filter((v) => !babyId || v.babyId === babyId).sort((a, b) => a.due.localeCompare(b.due)); }
  async markVaccine(id: string) { const v = await this.store.get<Vaccine>("vaccines", id); if (!v) throw new Error("No such vaccine"); return this.store.put("vaccines", { ...v, doneAt: this.today() }); }

  // ── meals ────────────────────────────────────────────────────────────────
  async saveMeal(day: string, slot: string, who: Meal["who"], items: string[]) {
    const d = normDateTime(day, "day")!.slice(0, 10);
    const existing = (await this.store.list<Meal>("meals")).find((m) => m.day === d && m.slot === slot && m.who === who);
    return this.store.put<Meal>("meals", { id: existing?.id ?? newId("ml_"), day: d, slot, who, items });
  }
  async meals(from: string, days = 7) { return mealsForWeek(await this.store.list<Meal>("meals"), from).filter((m) => days >= 7 || m.day < addDays(from, days)); }

  // ── groceries ────────────────────────────────────────────────────────────
  async pantry() { return (await this.store.list<PantryItem>("pantry")).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)); }
  async setPantry(name: string, qty: number, unit: string, category: PantryItem["category"] = "other") {
    const hit = (await this.pantry()).find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (qty <= 0 && hit) { await this.store.remove("pantry", hit.id); return null; }
    return this.store.put<PantryItem>("pantry", { id: hit?.id ?? newId("p_"), name, qty, unit, category, updated: this.now() });
  }
  async buildMonthly(extra: GroceryList["items"] = []) {
    const p = await this.profile();
    const list = buildMonthlyList({ household: p.household, babies: (await this.babies()).length, pantry: await this.pantry(), budget: p.budgets.monthlyGroceryInr, month: this.today().slice(0, 7), extra }, newId("gl_"), this.now());
    return this.replaceList(list);
  }
  async buildWeeklyVeg(weekStart: string, extra: GroceryList["items"] = []) {
    const p = await this.profile();
    const list = buildWeeklyVegList({
      household: p.household, babies: (await this.babies()).length, pantry: await this.pantry(), meals: await this.meals(weekStart),
      budget: p.budgets.weeklyVegInr, weekStart, month: Number(weekStart.slice(5, 7)), extra,
    }, newId("gl_"), this.now());
    return this.replaceList(list);
  }
  private async replaceList(list: GroceryList) {
    for (const l of await this.store.list<GroceryList>("grocery_lists")) if (l.kind === list.kind && l.period === list.period && l.status === "draft") await this.store.remove("grocery_lists", l.id);
    return this.store.put("grocery_lists", list);
  }
  async lists(kind?: GroceryList["kind"]) { return (await this.store.list<GroceryList>("grocery_lists")).filter((l) => !kind || l.kind === kind).sort((a, b) => b.created.localeCompare(a.created)); }
  async saveList(list: GroceryList) { list.estTotal = list.items.reduce((s, i) => s + i.estPrice, 0); return this.store.put("grocery_lists", list); }
  async markListBought(listId: string, amountInr?: number, shop?: string) {
    const list = await this.store.get<GroceryList>("grocery_lists", listId);
    if (!list) throw new Error("No such list");
    const pantry = addListToPantry(await this.pantry(), list, this.now(), () => newId("p_"));
    for (const p of pantry) await this.store.put("pantry", p);
    await this.store.put("grocery_lists", { ...list, status: "done" });
    const spent = amountInr ?? list.items.filter((i) => i.bought).reduce((s, i) => s + i.estPrice, 0);
    if (spent > 0) await this.logSpend(spent, shop, listId);
    return list;
  }
  async logSpend(amountInr: number, shop?: string, listId?: string, note?: string, date?: string) {
    return this.store.put<Spend>("spends", { id: newId("s_"), date: (normDateTime(date, "date") ?? this.today()).slice(0, 10), amountInr: Math.round(amountInr), shop, listId, note });
  }
  async budget() {
    const p = await this.profile();
    return budgetStatus(await this.store.list<Spend>("spends"), this.today().slice(0, 7), p.budgets.monthlyGroceryInr);
  }

  // ── career ───────────────────────────────────────────────────────────────
  async addApplication(i: { company: string; role: string; status?: AppStatus; link?: string; followUp?: string; notes?: string }) {
    return this.store.put<Application>("applications", { id: newId("a_"), company: i.company, role: i.role, status: i.status ?? "saved", link: i.link, followUp: normDateTime(i.followUp, "followUp"), notes: i.notes, updated: this.now() });
  }
  async applications() { return (await this.store.list<Application>("applications")).sort((a, b) => b.updated.localeCompare(a.updated)); }
  async updateApplication(id: string, patch: Partial<Application>) {
    const a = await this.store.get<Application>("applications", id); if (!a) throw new Error(`No application ${id}`);
    return this.store.put("applications", { ...a, ...patch, updated: this.now() });
  }

  // ── usage / cost meter ───────────────────────────────────────────────────
  async logUsage(feature: string, provider: UsageRecord["provider"], model: string, tokensIn: number, tokensOut: number) {
    return this.store.put<UsageRecord>("usage", { id: newId("u_"), date: this.today(), feature, provider, model, tokensIn, tokensOut });
  }
  async usageThisMonth() {
    const m = this.today().slice(0, 7);
    const rows = (await this.store.list<UsageRecord>("usage")).filter((u) => u.date.startsWith(m));
    const byFeature: Record<string, { tokensIn: number; tokensOut: number; calls: number }> = {};
    for (const r of rows) { const f = (byFeature[r.feature] ??= { tokensIn: 0, tokensOut: 0, calls: 0 }); f.tokensIn += r.tokensIn; f.tokensOut += r.tokensOut; f.calls += 1; }
    return byFeature;
  }

  // ── today snapshot ───────────────────────────────────────────────────────
  async snapshot() {
    const day = this.today();
    const [tasks, events, babies, budget, settings] = await Promise.all([this.tasks(), this.events(day, day), this.babies(), this.budget(), this.settings()]);
    const due = tasks.filter((t) => t.due && t.due.slice(0, 10) <= day);
    return { day, now: this.now(), tasks, due, events, babies, budget, modules: settings.modules };
  }
}

function prio(p: Priority) { return p === "high" ? 3 : p === "medium" ? 2 : 1; }

/** Does an event (with repeat) occur on any day in [from, to]? */
export function occursBetween(e: CalEvent, from?: string, to?: string): boolean {
  const d = e.start.slice(0, 10);
  if (!from && !to) return true;
  const lo = from ?? "0000-00-00", hi = to ?? "9999-12-31";
  if (e.repeat === "none") return d >= lo && d <= hi;
  if (d > hi) return false;
  if (e.repeat === "daily") return true;
  // weekly / monthly: walk the window (windows are short: a day or a week)
  for (let day = lo; day <= hi; day = addDays(day, 1)) {
    if (day < d) continue;
    if (e.repeat === "weekly" && daysBetween(d, day) % 7 === 0) return true;
    if (e.repeat === "monthly" && day.slice(8) === d.slice(8)) return true;
    if (daysBetween(lo, day) > 62) break;
  }
  return false;
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
}

const hmToMin = (hm: string) => { const [h, m] = hm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const minToHm = (min: number) => { const m = Math.min(Math.max(0, Math.round(min)), 24 * 60 - 1); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const slotMinutes = (e: CalEvent) => { const d = e.end ? hmToMin(e.end.slice(11, 16)) - hmToMin(e.start.slice(11, 16)) : 30; return d > 0 ? d : 30; };
