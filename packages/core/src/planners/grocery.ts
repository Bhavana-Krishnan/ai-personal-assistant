// Deterministic grocery planning. The AI can add items or adjust quantities on
// top, but the totals and budget-fitting here are plain arithmetic users can trust.
import type { GroceryList, Household, ListItem, Meal, PantryItem } from "../model.ts";
import { dietAllows, MONTHLY_CATALOGUE, VEG_CATALOGUE, type CatalogueItem, type Tier, type VegItem } from "./catalogue.ts";
import { addDays } from "../time.ts";
import { inr } from "../format.ts";

const roundUp = (qty: number, pack: number) => Math.max(pack, Math.ceil(qty / pack - 1e-9) * pack);
const round2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

export function eaters(h: Household, babies = 0): number {
  // Children eat roughly half an adult portion; babies under 2 a quarter.
  return h.adults + 0.5 * h.children + 0.25 * babies;
}

function pantryQty(pantry: PantryItem[], name: string): number {
  const n = norm(name);
  const first = n.split(" ")[0] ?? n;
  return pantry
    .filter((p) => { const pn = norm(p.name); return pn === n || pn.startsWith(first) || n.startsWith(pn); })
    .reduce((s, p) => s + p.qty, 0);
}

interface Priced extends ListItem { tier: Tier; pack: number; unitPrice: number }

function priceOf(qty: number, unitPrice: number) { return Math.round(qty * unitPrice); }

/** Trim a list to a budget: drop optional items (most expensive first), then
 *  shrink regular items, never touching essentials. Returns what was cut. */
export function fitToBudget(items: Priced[], budget: number): { items: Priced[]; cuts: string[] } {
  const cuts: string[] = [];
  let list = [...items];
  const total = () => list.reduce((s, i) => s + i.estPrice, 0);
  if (budget <= 0 || total() <= budget) return { items: list, cuts };

  const optional = list.filter((i) => i.tier === "optional").sort((a, b) => b.estPrice - a.estPrice);
  for (const o of optional) {
    if (total() <= budget) break;
    list = list.filter((i) => i !== o);
    cuts.push(`Skipped ${o.name} (saves ${inr(o.estPrice)})`);
  }
  if (total() > budget) {
    const regular = list.filter((i) => i.tier === "regular").sort((a, b) => b.estPrice - a.estPrice);
    for (const r of regular) {
      if (total() <= budget) break;
      const newQty = Math.max(r.pack, Math.floor((r.qty * 0.6) / r.pack) * r.pack);
      if (newQty < r.qty) {
        const before = r.estPrice;
        r.qty = round2(newQty);
        r.estPrice = priceOf(r.qty, r.unitPrice);
        cuts.push(`Reduced ${r.name} to ${r.qty} ${r.unit} (saves ${inr(before - r.estPrice)})`);
      }
    }
  }
  if (total() > budget) cuts.push(`Essentials alone come to ${inr(total())}, ${inr(total() - budget)} over the ${inr(budget)} budget.`);
  return { items: list, cuts };
}

export interface MonthlyInput {
  household: Household;
  babies?: number;
  pantry?: PantryItem[];
  budget: number;
  month: string; // "2026-12"
  extra?: ListItem[]; // AI- or user-added items
  priceOverrides?: Record<string, number>; // name → ₹ per unit learned from spends
}

export function buildMonthlyList(input: MonthlyInput, id: string, created: string): GroceryList {
  const { household: h } = input;
  const people = eaters(h, input.babies ?? 0);
  const pantry = input.pantry ?? [];
  const items: Priced[] = [];
  const seen = new Set<string>();
  for (const c of MONTHLY_CATALOGUE as CatalogueItem[]) {
    if (!dietAllows(c, h.diet)) continue;
    if (c.regions && !c.regions.includes(h.region)) continue;
    if (seen.has(c.name)) continue;
    const need = c.householdMonth ?? c.perAdultMonth * people;
    const have = pantryQty(pantry, c.name);
    const toBuy = need - have;
    if (toBuy <= c.pack * 0.25) continue;
    seen.add(c.name);
    const qty = round2(roundUp(toBuy, c.pack));
    const unitPrice = input.priceOverrides?.[c.name] ?? c.pricePerUnit;
    items.push({ name: c.name, qty, unit: c.unit, category: c.category, estPrice: priceOf(qty, unitPrice), bought: false, tier: c.tier, pack: c.pack, unitPrice });
  }
  for (const e of input.extra ?? []) {
    items.push({ ...e, tier: "regular", pack: e.qty || 1, unitPrice: e.qty ? e.estPrice / e.qty : e.estPrice });
  }
  const { items: fitted, cuts } = fitToBudget(items, input.budget);
  return finish(id, "monthly", input.month, fitted, input.budget, cuts, created);
}

export interface WeeklyVegInput {
  household: Household;
  babies?: number;
  pantry?: PantryItem[];
  meals?: Meal[];   // meals planned for the coming week
  budget: number;
  weekStart: string; // the Friday the list is for
  month: number;     // 1-12, for seasonal picks
  extra?: ListItem[];
}

/** Map free-text meal ingredients to catalogue vegetables. */
export function vegFromMeals(meals: Meal[]): Map<string, number> {
  const hits = new Map<string, number>();
  for (const m of meals) {
    for (const raw of m.items) {
      const t = ` ${norm(raw)} `;
      for (const v of VEG_CATALOGUE) {
        const words = [v.name, ...(v.aliases ?? [])].map(norm);
        if (words.some((w) => w && t.includes(` ${w} `))) hits.set(v.name, (hits.get(v.name) ?? 0) + 1);
      }
    }
  }
  return hits;
}

export function buildWeeklyVegList(input: WeeklyVegInput, id: string, created: string): GroceryList {
  const { household: h } = input;
  const people = eaters(h, input.babies ?? 0);
  const pantry = input.pantry ?? [];
  const fromMeals = vegFromMeals(input.meals ?? []);
  const items: Priced[] = [];

  for (const v of VEG_CATALOGUE as VegItem[]) {
    if (!dietAllows(v, h.diet)) continue;
    if (v.regions && !v.regions.includes(h.region)) continue;
    const inSeason = !v.months || v.months.includes(input.month);
    const mealHits = fromMeals.get(v.name) ?? 0;
    let reason: string | undefined;
    let tier: Tier;
    if (v.basic) { tier = "essential"; reason = "weekly basic"; }
    else if (mealHits > 0) { tier = "regular"; reason = `in ${mealHits} planned meal${mealHits > 1 ? "s" : ""}`; }
    else if (inSeason && !v.fruit) { tier = "optional"; reason = "in season"; }
    else if (inSeason && v.fruit) { tier = "optional"; reason = "seasonal fruit"; }
    else continue;
    const base = v.perPersonWeek * people * (mealHits > 1 ? 1 + 0.25 * (mealHits - 1) : 1);
    const toBuy = base - pantryQty(pantry, v.name);
    if (toBuy <= v.pack * 0.25) continue;
    const qty = round2(roundUp(toBuy, v.pack));
    items.push({ name: v.name, qty, unit: v.unit, category: v.fruit ? "fruits" : "vegetables", estPrice: priceOf(qty, v.pricePerUnit), bought: false, reason, tier, pack: v.pack, unitPrice: v.pricePerUnit });
  }
  // Keep the optional seasonal picks to a handful so the list stays short.
  const optional = items.filter((i) => i.tier === "optional");
  const keepOptional = new Set(optional.sort((a, b) => a.estPrice - b.estPrice).slice(0, 4));
  const trimmed = items.filter((i) => i.tier !== "optional" || keepOptional.has(i));
  for (const e of input.extra ?? []) trimmed.push({ ...e, tier: "regular", pack: e.qty || 1, unitPrice: e.qty ? e.estPrice / e.qty : e.estPrice });

  const { items: fitted, cuts } = fitToBudget(trimmed, input.budget);
  return finish(id, "weekly_veg", input.weekStart, fitted, input.budget, cuts, created);
}

function finish(id: string, kind: GroceryList["kind"], period: string, items: Priced[], budget: number, cuts: string[], created: string): GroceryList {
  const clean: ListItem[] = items.map(({ tier: _t, pack: _p, unitPrice: _u, ...rest }) => rest);
  const order = ["vegetables", "fruits", "grains", "pulses", "oil", "spices", "staples", "dairy", "snacks", "baby", "cleaning", "personal", "other"];
  clean.sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || a.name.localeCompare(b.name));
  return { id, kind, period, items: clean, estTotal: clean.reduce((s, i) => s + i.estPrice, 0), budget, cuts, status: "draft", created };
}

/** Meals for the 7 days starting `from`. */
export function mealsForWeek(meals: Meal[], from: string): Meal[] {
  const end = addDays(from, 7);
  return meals.filter((m) => m.day >= from && m.day < end);
}

/** Learn ₹/unit from what the user actually ticked as bought at a given total. */
export function budgetStatus(spends: { date: string; amountInr: number }[], month: string, budget: number) {
  const spent = spends.filter((s) => s.date.startsWith(month)).reduce((s, x) => s + x.amountInr, 0);
  return { month, budget, spent, left: budget - spent, pct: budget > 0 ? Math.min(999, Math.round((spent / budget) * 100)) : 0 };
}

/** Adding a bought list to the pantry. */
export function addListToPantry(pantry: PantryItem[], list: GroceryList, now: string, mkId: () => string): PantryItem[] {
  const out = pantry.map((p) => ({ ...p }));
  for (const it of list.items.filter((i) => i.bought)) {
    const hit = out.find((p) => norm(p.name) === norm(it.name) && p.unit === it.unit);
    if (hit) { hit.qty = round2(hit.qty + it.qty); hit.updated = now; }
    else out.push({ id: mkId(), name: it.name, qty: it.qty, unit: it.unit, category: it.category, updated: now });
  }
  return out;
}
