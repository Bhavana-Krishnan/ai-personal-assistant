// Builds the list of local notifications the app should schedule. The app
// cancels and re-schedules from this list whenever tasks or settings change.
import type { Bill, CheckinPrefs, Habit, Helper, MedReminder, Task } from "../model.ts";
import { addDays, nextFriday, weekdayOf } from "../time.ts";

export interface PlannedNotification {
  id: string;            // stable, so re-scheduling replaces instead of duplicating
  at: string;            // local ISO "2026-11-27T08:00"
  title: string;
  body: string;
  route: string;         // where tapping it should open
  repeat?: "daily" | "weekly";
}

export function staleTasks(tasks: Task[], todayStr: string, days = 3): Task[] {
  const cutoff = addDays(todayStr, -days);
  return tasks.filter((t) => t.status === "open" && t.updated.slice(0, 10) <= cutoff);
}

export function dueToday(tasks: Task[], todayStr: string): Task[] {
  return tasks.filter((t) => t.status === "open" && !!t.due && t.due.slice(0, 10) <= todayStr);
}

export function planNotifications(opts: {
  prefs: CheckinPrefs;
  today: string;
  tasks: Task[];
  modules: string[];
  vaccines?: { name: string; due: string; doneAt?: string | null }[];
  userName?: string;
  bills?: Bill[];
  helpers?: Helper[];
  meds?: MedReminder[];
  habits?: Habit[];
  /** Birthdays, festivals and family events from Life.upcoming(). */
  familyDates?: { id: string; title: string; date: string; prep: string[]; prepDays: number }[];
}): PlannedNotification[] {
  const { prefs, today } = opts;
  const out: PlannedNotification[] = [];
  const open = opts.tasks.filter((t) => t.status === "open");
  const dueNow = dueToday(open, today);
  const top = [...dueNow].sort((a, b) => rank(b) - rank(a))[0];

  if (prefs.morning) {
    out.push({ id: "checkin-morning", at: `${today}T${prefs.morning}`, repeat: "daily", route: "/today",
      title: opts.userName ? `Good morning, ${opts.userName}` : "Good morning",
      body: dueNow.length ? `${dueNow.length} thing${dueNow.length > 1 ? "s" : ""} for today. Tap for your plan.` : "Tap to plan your day." });
  }
  if (prefs.midday && top) {
    out.push({ id: "checkin-midday", at: `${today}T${prefs.midday}`, route: "/today", title: "Quick nudge", body: `How is "${top.title}" going?` });
  }
  if (prefs.evening) {
    const stale = staleTasks(open, today);
    const extra = stale.length ? ` ${stale.length} older item${stale.length > 1 ? "s" : ""} to review.` : "";
    out.push({ id: "checkin-evening", at: `${today}T${prefs.evening}`, repeat: "daily", route: "/checkin",
      title: "Evening wrap-up", body: (dueNow.length ? `Done with today's ${dueNow.length}? Move anything to tomorrow?` : "Anything to note for tomorrow?") + extra });
  }
  if (prefs.fridayList && opts.modules.includes("groceries")) {
    const fri = nextFriday(today);
    out.push({ id: "friday-veg", at: `${fri}T${prefs.fridayList}`, repeat: "weekly", route: "/groceries?tab=weekly",
      title: "Friday vegetable list", body: "Your list for the week is ready, within budget." });
  }
  if (opts.modules.includes("groceries")) {
    const [y, m] = today.split("-").map(Number) as [number, number];
    const d = String(prefs.monthlyListDay).padStart(2, "0");
    let day = `${y}-${String(m).padStart(2, "0")}-${d}`;
    if (day < today) day = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-${d}`;
    out.push({ id: "monthly-list", at: `${day}T${prefs.fridayList ?? "09:00"}`, route: "/groceries?tab=monthly",
      title: "Monthly groceries", body: "Time to plan this month's stock-up." });
  }
  for (const v of opts.vaccines ?? []) {
    if (v.doneAt) continue;
    const before = addDays(v.due, -2);
    if (before >= today) out.push({ id: `vax-${v.name}-pre`, at: `${before}T09:00`, route: "/baby", title: "Vaccine in 2 days", body: `${v.name} is due on ${v.due}.` });
    if (v.due >= today) out.push({ id: `vax-${v.name}-day`, at: `${v.due}T08:00`, route: "/baby", title: "Vaccine today", body: `${v.name} is due today.` });
  }
  const on = (m: string) => opts.modules.includes(m);
  if (on("home")) {
    for (const b of opts.bills ?? []) {
      if (!b.active || b.autopay) continue;
      const pre = addDays(b.nextDue, -b.remindDaysBefore);
      const amt = b.amountInr ? ` (about ₹${b.amountInr})` : "";
      if (b.remindDaysBefore > 0 && pre >= today) out.push({ id: `bill-${b.id}-pre`, at: `${pre}T09:00`, route: "/home", title: `${b.name} due in ${b.remindDaysBefore} day${b.remindDaysBefore > 1 ? "s" : ""}`, body: `Due on ${b.nextDue}${amt}.` });
      if (b.nextDue >= today) out.push({ id: `bill-${b.id}-day`, at: `${b.nextDue}T09:00`, route: "/home", title: `${b.name} is due today`, body: `Tap to mark it paid${amt}.` });
    }
    for (const h of opts.helpers ?? []) {
      if (!h.active) continue;
      const [y, m] = today.split("-").map(Number) as [number, number];
      let day = `${y}-${String(m).padStart(2, "0")}-${String(h.payDay).padStart(2, "0")}`;
      if (day < today) day = `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}-${String(h.payDay).padStart(2, "0")}`;
      out.push({ id: `helper-pay-${h.id}`, at: `${day}T10:00`, route: "/home", title: `${h.name}'s salary day`, body: "Tap to see this month's attendance and amount." });
    }
    for (const md of opts.meds ?? []) {
      if (!md.active) continue;
      for (const time of md.times) {
        const base = { route: "/home", title: `${md.person}: ${md.medicine}`, body: md.notes ? md.notes : "Tap to mark it given." };
        if (!md.days.length) { out.push({ ...base, id: `med-${md.id}-${time}`, at: `${today}T${time}`, repeat: "daily" }); continue; }
        // Only on the chosen weekdays: one weekly reminder per day.
        for (const d of md.days) {
          const date = addDays(today, (d - weekdayOf(today) + 7) % 7);
          out.push({ ...base, id: `med-${md.id}-${time}-d${d}`, at: `${date}T${time}`, repeat: "weekly" });
        }
      }
    }
  }
  if (on("family")) {
    for (const f of opts.familyDates ?? []) {
      if (f.prepDays > 0 && f.prep.length) {
        const pre = addDays(f.date, -f.prepDays);
        if (pre >= today) out.push({ id: `fam-${f.id}-prep`, at: `${pre}T19:00`, route: "/family", title: `${f.title} in ${f.prepDays} days`, body: `Plan ahead: ${f.prep.slice(0, 3).join(", ")}.` });
      }
      if (f.date >= today) out.push({ id: `fam-${f.id}-day`, at: `${f.date}T08:00`, route: "/family", title: f.title, body: "Today." });
    }
  }
  if (on("growth")) {
    for (const h of opts.habits ?? []) {
      if (h.active && h.remindAt) out.push({ id: `habit-${h.id}`, at: `${today}T${h.remindAt}`, repeat: "daily", route: "/growth", title: h.title, body: h.kind === "me_time" ? "Your time. Take it." : "A small step today?" });
    }
  }
  for (const t of open) {
    if (t.due && t.due.length > 10 && t.due.slice(0, 10) >= today) {
      out.push({ id: `task-${t.id}`, at: t.due, route: "/today", title: "Reminder", body: t.title });
    }
  }
  return out;
}

function rank(t: Task) { return t.priority === "high" ? 3 : t.priority === "medium" ? 2 : 1; }

export const isFriday = (day: string) => weekdayOf(day) === 5;
