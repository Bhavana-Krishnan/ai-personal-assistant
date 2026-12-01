// Time helpers. All stored times are local wall-clock ISO strings ("2026-11-23T09:30")
// in the user's timezone, which keeps the data readable and avoids UTC off-by-one days.

export interface Clock { now(): Date; tz: string }

export const systemClock = (tz = "Asia/Kolkata"): Clock => ({ now: () => new Date(), tz });

const pad = (n: number) => String(n).padStart(2, "0");

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function localParts(d: Date, tz: string) {
  try {
    return intlParts(d, tz);
  } catch {
    // Fallback for JS engines without full Intl time-zone data: use the device's own clock.
    return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes(), weekday: WEEKDAYS[d.getDay()] ?? "" };
  }
}

function intlParts(d: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "long",
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(d)) p[part.type] = part.value;
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    hour: Number(p.hour), minute: Number(p.minute), weekday: p.weekday ?? "",
  };
}

export function localIso(d: Date, tz: string): string {
  const p = localParts(d, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export const today = (c: Clock) => localIso(c.now(), c.tz).slice(0, 10);
export const nowIso = (c: Clock) => localIso(c.now(), c.tz);

/** Calendar arithmetic on "YYYY-MM-DD" strings, timezone-free. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday for a "YYYY-MM-DD" day. */
export function weekdayOf(day: string): number {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The next Friday on or after `day` (today counts if it is Friday). */
export function nextFriday(day: string): string {
  const w = weekdayOf(day);
  return addDays(day, (5 - w + 7) % 7);
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
export function fromMinutes(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** Normalise loose inputs ("2026-11-23 9:00", "2026-11-23") to local ISO minutes. */
export function normDateTime(v: unknown, field = "date"): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim().replace(" ", "T");
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{1,2}):(\d{2}))?/.exec(s);
  if (!m) throw new Error(`${field} must look like 2026-11-23 or 2026-11-23T09:00, got ${JSON.stringify(v)}`);
  return m[4] ? `${m[1]}-${m[2]}-${m[3]}T${pad(Number(m[4]))}:${m[5]}` : `${m[1]}-${m[2]}-${m[3]}`;
}

/** Whole months between a date of birth and a day. */
export function ageInMonths(dob: string, onDay: string): number {
  const [y1, m1, d1] = dob.split("-").map(Number) as [number, number, number];
  const [y2, m2, d2] = onDay.split("-").map(Number) as [number, number, number];
  let months = (y2 - y1) * 12 + (m2 - m1);
  if (d2 < d1) months -= 1;
  return Math.max(0, months);
}
