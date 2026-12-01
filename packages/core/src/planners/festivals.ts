// Festival dates for the family calendar, Dec 2026 – Dec 2027.
// Checked on 27 Nov 2026 against published 2027 holiday calendars (calendarific.com,
// hindupad.com, calendarlabs.com). Lunar festivals can differ by a day between
// states and calendars, so `approximate` dates are labelled in the app and every
// festival can be edited or hidden by the user.
import type { FamilyEvent, Region } from "../model.ts";

export interface Festival { name: string; date: string; regions?: Region[]; prep: string[]; approximate?: boolean }

const ALL: Region[] = ["north", "south", "east", "west"];

export const FESTIVALS: Festival[] = [
  { name: "Christmas", date: "2026-12-25", prep: ["Cake or sweets", "Gifts for the kids"] },
  { name: "New Year's Day", date: "2027-01-01", prep: [] },
  { name: "Pongal / Makar Sankranti", date: "2027-01-15", prep: ["Rice, jaggery, sugarcane, new pot", "Kolam or rangoli materials", "Clean the house the day before"] },
  { name: "Republic Day", date: "2027-01-26", prep: [] },
  { name: "Maha Shivaratri", date: "2027-03-06", prep: ["Fasting food if you fast", "Temple visit plan"] },
  { name: "Eid al-Fitr", date: "2027-03-10", approximate: true, prep: ["Wishes and sweets for friends who celebrate"] },
  { name: "Holi", date: "2027-03-22", regions: ["north", "west", "east"], prep: ["Natural colours", "Old clothes for the kids", "Gujiya and snacks"] },
  { name: "Ugadi / Gudi Padwa", date: "2027-04-07", regions: ["south", "west"], prep: ["Mango leaves and flowers", "Ugadi pachadi ingredients", "New clothes"] },
  { name: "Eid al-Adha", date: "2027-05-17", approximate: true, prep: ["Wishes for friends who celebrate"] },
  { name: "Independence Day", date: "2027-08-15", prep: [] },
  { name: "Raksha Bandhan", date: "2027-08-17", prep: ["Rakhi and gifts", "Post rakhis a week early if family lives away"] },
  { name: "Janmashtami", date: "2027-08-25", prep: ["Sweets for the puja", "Krishna costume for the little one"] },
  { name: "Ganesh Chaturthi", date: "2027-09-04", prep: ["Eco-friendly idol", "Modak ingredients", "Flowers and decoration"] },
  { name: "Onam", date: "2027-09-12", regions: ["south"], prep: ["Sadya groceries", "Flowers for pookalam"] },
  { name: "Navratri begins", date: "2027-09-30", prep: ["Golu or puja setup", "Sundal ingredients for each day"] },
  { name: "Gandhi Jayanti", date: "2027-10-02", prep: [] },
  { name: "Dussehra", date: "2027-10-09", approximate: true, prep: ["Ayudha puja items", "Festive lunch"] },
  { name: "Deepavali", date: "2027-10-29", prep: ["Diyas, oil and wicks", "Sweets and snacks", "New clothes", "Clean and decorate the house"] },
  { name: "Guru Nanak Jayanti", date: "2027-11-14", regions: ["north"], prep: [] },
  { name: "Christmas", date: "2027-12-25", prep: ["Cake or sweets", "Gifts for the kids"] },
];

export const FESTIVAL_NOTE = "Festival dates checked Nov 2026. Lunar festivals can differ by a day by region; edit any date in Family.";

export function festivalsFor(region: Region, from: string, to: string): Festival[] {
  return FESTIVALS.filter((f) => f.date >= from && f.date <= to && (f.regions ?? ALL).includes(region));
}

/** Festivals as family events, with ids stable per name and date so seeding twice is harmless. */
export function festivalEvents(region: Region, from: string, to: string): FamilyEvent[] {
  return festivalsFor(region, from, to).map((f) => ({
    id: `fest_${f.date}_${f.name.toLowerCase().replace(/[^a-z]+/g, "-")}`,
    title: f.name, date: f.date, kind: "festival", prepDays: f.prep.length ? 7 : 0, prep: f.prep,
    approximate: !!f.approximate, builtIn: true,
  }));
}
