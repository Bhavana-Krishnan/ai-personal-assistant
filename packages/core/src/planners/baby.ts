// Baby routine templates and helpers. These are starting points the parent edits,
// not medical guidance; the app labels them "for tracking, not medical advice".
import type { BabyLog, RoutineStep } from "../model.ts";
import { ageInMonths, fromMinutes, toMinutes } from "../time.ts";

export interface TemplateStep { at: number; activity: string; durationMin: number } // minutes after wake-up

const T = (h: number, m: number, activity: string, durationMin: number): TemplateStep => ({ at: h * 60 + m, activity, durationMin });

export const ROUTINE_TEMPLATES: { maxMonths: number; label: string; steps: TemplateStep[] }[] = [
  { maxMonths: 3, label: "0–3 months", steps: [
    T(0, 0, "Feed", 30), T(1, 0, "Nap", 90), T(3, 0, "Feed", 30), T(3, 45, "Tummy time and play", 20), T(4, 15, "Nap", 90),
    T(6, 0, "Feed", 30), T(7, 0, "Nap", 90), T(9, 0, "Feed", 30), T(10, 0, "Nap", 60), T(11, 30, "Bath and massage", 30),
    T(12, 0, "Feed and settle for the night", 45),
  ] },
  { maxMonths: 6, label: "4–6 months", steps: [
    T(0, 0, "Feed", 30), T(1, 45, "Nap", 75), T(3, 30, "Feed", 30), T(4, 0, "Play and tummy time", 30), T(5, 0, "Nap", 90),
    T(7, 0, "Feed", 30), T(8, 30, "Short nap", 45), T(10, 0, "Feed", 30), T(11, 0, "Bath and massage", 30), T(12, 0, "Feed and bedtime", 45),
  ] },
  { maxMonths: 9, label: "7–9 months", steps: [
    T(0, 0, "Milk feed", 20), T(1, 0, "Breakfast (solids)", 30), T(2, 30, "Nap", 75), T(4, 0, "Milk feed and play", 45),
    T(5, 0, "Lunch (solids)", 30), T(6, 0, "Nap", 90), T(8, 0, "Milk feed", 20), T(9, 0, "Outdoor time", 45),
    T(10, 30, "Dinner (solids)", 30), T(11, 30, "Bath", 20), T(12, 0, "Milk feed and bedtime", 30),
  ] },
  { maxMonths: 12, label: "10–12 months", steps: [
    T(0, 0, "Milk feed", 20), T(1, 0, "Breakfast", 30), T(3, 0, "Nap", 75), T(4, 30, "Snack (fruit)", 15),
    T(5, 30, "Lunch", 30), T(6, 30, "Nap", 90), T(8, 30, "Milk and play", 45), T(10, 30, "Dinner", 30),
    T(11, 30, "Bath", 20), T(12, 0, "Milk feed and bedtime", 30),
  ] },
  { maxMonths: 24, label: "1–2 years", steps: [
    T(0, 0, "Milk", 15), T(1, 0, "Breakfast", 30), T(3, 0, "Snack", 15), T(4, 30, "Lunch", 30), T(5, 30, "Nap", 120),
    T(8, 0, "Snack and play", 45), T(9, 30, "Outdoor time", 60), T(11, 0, "Dinner", 30), T(12, 0, "Bath, story and bedtime", 45),
  ] },
  { maxMonths: 999, label: "2 years and up", steps: [
    T(0, 0, "Breakfast", 30), T(2, 30, "Snack", 15), T(5, 0, "Lunch", 30), T(6, 0, "Nap or quiet time", 90),
    T(8, 30, "Snack", 15), T(9, 30, "Play outside", 60), T(11, 0, "Dinner", 30), T(12, 30, "Bath, story and bedtime", 45),
  ] },
];

export function templateFor(months: number) {
  return ROUTINE_TEMPLATES.find((t) => months <= t.maxMonths) ?? ROUTINE_TEMPLATES[ROUTINE_TEMPLATES.length - 1]!;
}

export function buildRoutine(babyId: string, dob: string, onDay: string, wakeTime = "07:00", mkId: () => string): { label: string; steps: RoutineStep[] } {
  const t = templateFor(ageInMonths(dob, onDay));
  const base = toMinutes(wakeTime);
  return {
    label: t.label,
    steps: t.steps.map((s, i) => ({ id: mkId(), babyId, time: fromMinutes(base + s.at), activity: s.activity, durationMin: s.durationMin, order: i })),
  };
}

/** Shift every step at or after `fromTime` by `deltaMin` (late wake-up, long nap). */
export function shiftRoutine(steps: RoutineStep[], fromTime: string, deltaMin: number): RoutineStep[] {
  const from = toMinutes(fromTime);
  return steps.map((s) => (toMinutes(s.time) >= from ? { ...s, time: fromMinutes(toMinutes(s.time) + deltaMin) } : s));
}

export function nextStep(steps: RoutineStep[], nowTime: string): RoutineStep | null {
  const now = toMinutes(nowTime);
  const sorted = [...steps].sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
  return sorted.find((s) => toMinutes(s.time) + s.durationMin > now) ?? null;
}

/** Indian weaning foods by stage, for suggestions only. */
export function foodIdeas(months: number): string[] {
  if (months < 6) return [];
  if (months < 8) return ["Ragi porridge (thin)", "Moong dal water", "Mashed banana", "Rice kanji", "Steamed apple puree", "Mashed sweet potato"];
  if (months < 10) return ["Mashed khichdi", "Soft idli in dal", "Suji upma (soft)", "Mashed carrot and pumpkin", "Curd rice (plain)", "Mashed papaya"];
  if (months < 12) return ["Soft chapati in dal", "Vegetable khichdi", "Dosa pieces", "Paneer crumbles", "Soft poha", "Banana pancake"];
  return ["Family meals with less salt and spice", "Idli with sambar", "Paratha with curd", "Vegetable pulao", "Fruit pieces", "Egg bhurji (if eggs are eaten)"];
}

export interface DaySummary { feeds: number; sleepMin: number; diapers: number; lastFeed?: string; lastSleepEnd?: string; newFoods: string[] }

export function summariseDay(logs: BabyLog[], day: string): DaySummary {
  const todays = logs.filter((l) => l.start.startsWith(day));
  const feeds = todays.filter((l) => l.kind === "feed");
  const sleeps = todays.filter((l) => l.kind === "sleep" && l.end);
  const sleepMin = sleeps.reduce((s, l) => s + Math.max(0, toMinutes(l.end!.slice(11, 16)) - toMinutes(l.start.slice(11, 16))), 0);
  return {
    feeds: feeds.length,
    sleepMin,
    diapers: todays.filter((l) => l.kind === "diaper").length,
    lastFeed: feeds.map((f) => f.start).sort().at(-1),
    lastSleepEnd: sleeps.map((s) => s.end!).sort().at(-1),
    newFoods: todays.filter((l) => l.kind === "food_intro").map((l) => String(l.detail.food ?? "")).filter(Boolean),
  };
}

const RED_FLAGS = [
  "not breathing", "breathing difficulty", "hard to breathe", "blue lips", "unconscious", "seizure", "fits", "convulsion",
  "high fever", "fever", "vomiting blood", "blood in stool", "dehydrat", "not feeding", "rash", "swelling", "allergic reaction",
  "choking", "fell", "head injury", "lethargic", "won't wake", "poison", "swallowed",
];

/** Returns a safety message if the text mentions symptoms; the assistant must show it and not diagnose. */
export function babySafetyNotice(text: string): string | null {
  const t = text.toLowerCase();
  if (!RED_FLAGS.some((f) => t.includes(f))) return null;
  return "I can't give medical advice. If your baby seems unwell, please call your paediatrician now. In an emergency call 112.";
}
