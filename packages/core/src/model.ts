// Data model shared by the app and the engine. Mirrors the "Data model" section of docs/SPEC.md.
import type { ModuleId, ProviderId } from "./types.ts";

export type Collection =
  | "memory" | "tasks" | "events" | "notes" | "meetings" | "babies" | "baby_logs" | "baby_routine"
  | "vaccines" | "meals" | "pantry" | "grocery_lists" | "spends" | "applications" | "chat" | "usage"
  | "bills" | "helpers" | "people" | "family_events" | "meds" | "habits" | "goals" | "waiting";

export type Diet = "veg" | "egg" | "nonveg" | "jain";
export type Region = "north" | "south" | "east" | "west";
export type Lang = "en-IN" | "hi-IN" | "ta-IN" | "te-IN" | "kn-IN";

export interface Household {
  adults: number;
  children: number; // excluding babies under 2, which come from `babies`
  diet: Diet;
  region: Region;
}

export interface Budgets {
  monthlyGroceryInr: number;
  weeklyVegInr: number;
}

/** Time the planner must leave free. days: 0 = Sunday … 6 = Saturday. */
export interface FocusBlock { id: string; label: string; start: string; end: string; days: number[]; kind: "focus" | "me_time" }

export interface Profile {
  name: string;
  focusBlocks?: FocusBlock[];
  /** A few messages the user wrote, so drafts sound like them. */
  writingSample?: string;
  wakeTime: string; // "06:30"
  sleepTime: string;
  workStart: string;
  workEnd: string;
  household: Household;
  budgets: Budgets;
  language: Lang;
  timezone: string; // IANA, default Asia/Kolkata
}

export interface CheckinPrefs {
  morning: string | null; // "07:30"
  midday: string | null;
  evening: string | null;
  fridayList: string | null; // "08:00"
  monthlyListDay: number; // 1
}

/** How speech becomes text on the web. Phones always use on-device recognition.
 *  "chrome" = browser recognition (audio goes to Google); "provider" = record, then
 *  transcribe with the user's OpenAI or Gemini key; "off" = type only. */
export type VoiceEngine = "chrome" | "provider" | "off";

export interface AppSettings {
  voiceEngine?: VoiceEngine;
  /** Read replies aloud in conversation mode. */
  speakReplies?: boolean;
  /** Phones: allow the phone's online speech service when the offline speech pack isn't available. */
  phoneOnlineVoice?: boolean;
  /** App lock: fingerprint/face/device PIN on phones, a VEDA PIN on the web. */
  lock?: { enabled: boolean; afterMin: number; pinHash?: string; pinSalt?: string };
  provider: ProviderId;
  model: string;
  fastModel: string;
  modules: ModuleId[];
  checkins: CheckinPrefs;
  onboarded: boolean;
}

export interface MemoryItem { id: string; text: string; source: "user" | "assistant"; created: string }

export type Priority = "low" | "medium" | "high";
export interface Task {
  id: string; title: string; notes?: string; category: string; priority: Priority;
  due?: string | null; repeat?: "none" | "daily" | "weekly" | "monthly";
  status: "open" | "done" | "dropped"; created: string; updated: string; completedAt?: string | null;
  source?: string; // e.g. "standup:2026-11-23", "meeting:<id>"
}

export interface CalEvent {
  id: string; title: string; start: string; end?: string | null; category: string;
  remindMin: number; repeat: "none" | "daily" | "weekly" | "monthly";
  note?: string | null; // why the planner put it there
  planDate?: string | null; // set when created by the daily planner, so re-planning replaces instead of duplicating
  locked?: boolean; // the user added, edited or reordered this slot: re-planning keeps it and plans around it
  created: string;
}

export interface Note { id: string; topic: string; body: string; created: string; source?: "voice" | "typed" }

export interface ActionItem { task: string; owner: string; due?: string | null }
export interface Minutes {
  summary: string;
  decisions: string[];
  actions: ActionItem[];
  openQuestions: string[];
  nextMeeting?: string | null;
}
export interface Meeting {
  id: string; title: string; startedAt: string; durationS: number; attendees: { name: string; email?: string; phone?: string }[];
  audioUri?: string | null; transcript: string; minutes?: Minutes | null;
  status: "recorded" | "transcribed" | "minutes_ready" | "shared"; created: string;
}

export interface Baby { id: string; name: string; dob: string; feeding: "breast" | "formula" | "mixed" | "solids"; allergies: string[] }
export type BabyLogKind = "feed" | "sleep" | "diaper" | "medicine" | "food_intro";
export interface BabyLog { id: string; babyId: string; kind: BabyLogKind; start: string; end?: string | null; detail: Record<string, unknown> }
export interface RoutineStep { id: string; babyId: string; time: string; activity: string; durationMin: number; order: number }
export interface Vaccine { id: string; babyId: string; name: string; due: string; doneAt?: string | null }

export interface Meal { id: string; day: string; slot: string; who: "family" | "baby"; items: string[] }

export type GroceryCategory = "staples" | "grains" | "pulses" | "oil" | "spices" | "dairy" | "vegetables" | "fruits" | "snacks" | "baby" | "cleaning" | "personal" | "other";
export interface PantryItem { id: string; name: string; qty: number; unit: string; category: GroceryCategory; updated: string }
export interface ListItem { name: string; qty: number; unit: string; category: GroceryCategory; estPrice: number; bought: boolean; reason?: string }
export interface GroceryList {
  id: string; kind: "monthly" | "weekly_veg" | "adhoc"; period: string; items: ListItem[];
  estTotal: number; budget: number; cuts: string[]; status: "draft" | "shopping" | "done"; created: string;
}
export interface Spend { id: string; date: string; amountInr: number; shop?: string; listId?: string; note?: string }

export type AppStatus = "saved" | "applied" | "screening" | "interview" | "offer" | "rejected" | "withdrawn";
export interface Application { id: string; company: string; role: string; status: AppStatus; link?: string; followUp?: string | null; notes?: string; updated: string }

export interface ChatRecord { id: string; role: "user" | "assistant"; content: string; created: string }
export interface UsageRecord { id: string; date: string; feature: string; provider: ProviderId; model: string; tokensIn: number; tokensOut: number }

export const DEFAULT_PROFILE: Profile = {
  name: "",
  wakeTime: "06:30",
  sleepTime: "22:30",
  workStart: "09:30",
  workEnd: "18:00",
  household: { adults: 2, children: 0, diet: "veg", region: "south" },
  budgets: { monthlyGroceryInr: 8000, weeklyVegInr: 700 },
  language: "en-IN",
  timezone: "Asia/Kolkata",
};

export const DEFAULT_SETTINGS: AppSettings = {
  provider: "anthropic",
  model: "claude-sonnet-5-5",
  fastModel: "claude-haiku-5-5",
  modules: ["core", "tasks", "meetings", "baby", "groceries", "home", "family", "growth"],
  voiceEngine: "chrome",
  speakReplies: true,
  checkins: { morning: "07:30", midday: "13:00", evening: "20:30", fridayList: "08:00", monthlyListDay: 1 },
  onboarded: false,
};

// ── home ─────────────────────────────────────────────────────────────────────

export type BillCategory = "electricity" | "water" | "gas" | "rent" | "maintenance" | "school" | "insurance" | "mobile" | "internet" | "dth" | "emi" | "subscription" | "other";
export interface Bill {
  id: string; name: string; category: BillCategory; amountInr?: number | null;
  nextDue: string; // YYYY-MM-DD
  repeat: "monthly" | "bimonthly" | "quarterly" | "yearly" | "once";
  remindDaysBefore: number; autopay: boolean; active: boolean; notes?: string;
  payments: { date: string; amountInr?: number | null; forDue: string }[];
}

export type AttendanceStatus = "present" | "absent" | "half" | "leave";
export interface Helper {
  id: string; name: string; role: "maid" | "cook" | "driver" | "nanny" | "gardener" | "other"; phone?: string;
  salaryInr: number; payDay: number; paidLeavesPerMonth: number; active: boolean;
  attendance: { date: string; status: AttendanceStatus }[];
  advances: { date: string; amountInr: number; note?: string }[];
  payments: { month: string; amountInr: number; date: string }[];
}

/** Medicine reminders for family members, entered by the family. VEDA never suggests doses. */
export interface MedReminder {
  id: string; person: string; medicine: string; times: string[]; days: number[]; // days empty = every day
  notes?: string; active: boolean; log: { date: string; time: string }[];
}

// ── family ───────────────────────────────────────────────────────────────────

export interface Person { id: string; name: string; relation: string; birthday?: string | null; anniversary?: string | null; phone?: string; notes?: string }
export interface FamilyEvent {
  id: string; title: string; date: string; kind: "festival" | "school" | "family" | "other";
  prepDays: number; prep: string[]; notes?: string; approximate?: boolean; builtIn?: boolean; hidden?: boolean;
}

// ── growth ───────────────────────────────────────────────────────────────────

export interface Habit { id: string; title: string; why?: string; kind: "build" | "me_time"; timesPerWeek: number; remindAt?: string | null; log: string[]; active: boolean; created: string }
export interface Goal { id: string; title: string; why?: string; targetDate?: string | null; steps: { title: string; taskId?: string | null; done: boolean }[]; status: "active" | "done" | "paused"; created: string }

// ── work follow-ups ──────────────────────────────────────────────────────────

export interface WaitingItem { id: string; person: string; item: string; contact?: string; due?: string | null; source?: string; status: "waiting" | "done"; created: string; lastNudged?: string | null }
