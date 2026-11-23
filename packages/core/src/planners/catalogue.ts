// Starter catalogue of Indian household groceries. Prices are rough starting
// estimates in rupees; the app lets users correct them and learns from logged spends.
import type { Diet, GroceryCategory, Region } from "../model.ts";

export type Tier = "essential" | "regular" | "optional";

export interface CatalogueItem {
  name: string;
  category: GroceryCategory;
  unit: string;          // unit the price is quoted in
  pack: number;          // smallest sensible purchase step, in `unit`
  pricePerUnit: number;  // ₹ per unit
  perAdultMonth: number; // typical monthly use per adult, in `unit` (0 = fixed household qty)
  householdMonth?: number; // fixed monthly qty per household (cleaning etc.)
  tier: Tier;
  diets?: Diet[];        // omitted = all diets
  regions?: Region[];    // omitted = all regions
  rootVeg?: boolean;     // excluded for Jain diet
}

const ALL_BUT_JAIN: Diet[] = ["veg", "egg", "nonveg"];

export const MONTHLY_CATALOGUE: CatalogueItem[] = [
  { name: "Atta (whole wheat flour)", category: "grains", unit: "kg", pack: 5, pricePerUnit: 48, perAdultMonth: 4, tier: "essential", regions: ["north", "west", "east"] },
  { name: "Atta (whole wheat flour)", category: "grains", unit: "kg", pack: 1, pricePerUnit: 50, perAdultMonth: 1.5, tier: "regular", regions: ["south"] },
  { name: "Rice (sona masoori / everyday)", category: "grains", unit: "kg", pack: 5, pricePerUnit: 62, perAdultMonth: 5, tier: "essential", regions: ["south", "east"] },
  { name: "Rice (everyday)", category: "grains", unit: "kg", pack: 1, pricePerUnit: 65, perAdultMonth: 2, tier: "essential", regions: ["north", "west"] },
  { name: "Idli rice", category: "grains", unit: "kg", pack: 1, pricePerUnit: 55, perAdultMonth: 1, tier: "regular", regions: ["south"] },
  { name: "Poha", category: "grains", unit: "kg", pack: 0.5, pricePerUnit: 70, perAdultMonth: 0.5, tier: "optional" },
  { name: "Rava / sooji", category: "grains", unit: "kg", pack: 0.5, pricePerUnit: 60, perAdultMonth: 0.5, tier: "regular" },
  { name: "Toor dal", category: "pulses", unit: "kg", pack: 1, pricePerUnit: 160, perAdultMonth: 1, tier: "essential" },
  { name: "Moong dal", category: "pulses", unit: "kg", pack: 0.5, pricePerUnit: 130, perAdultMonth: 0.5, tier: "regular" },
  { name: "Urad dal", category: "pulses", unit: "kg", pack: 0.5, pricePerUnit: 140, perAdultMonth: 0.5, tier: "regular", regions: ["south"] },
  { name: "Chana dal", category: "pulses", unit: "kg", pack: 0.5, pricePerUnit: 100, perAdultMonth: 0.4, tier: "regular" },
  { name: "Rajma / chole", category: "pulses", unit: "kg", pack: 0.5, pricePerUnit: 150, perAdultMonth: 0.4, tier: "optional", regions: ["north", "west"] },
  { name: "Cooking oil", category: "oil", unit: "L", pack: 1, pricePerUnit: 150, perAdultMonth: 1, tier: "essential" },
  { name: "Ghee", category: "oil", unit: "kg", pack: 0.5, pricePerUnit: 600, perAdultMonth: 0.15, tier: "optional" },
  { name: "Salt", category: "spices", unit: "kg", pack: 1, pricePerUnit: 28, perAdultMonth: 0.4, tier: "essential" },
  { name: "Sugar", category: "staples", unit: "kg", pack: 1, pricePerUnit: 46, perAdultMonth: 1, tier: "regular" },
  { name: "Jaggery", category: "staples", unit: "kg", pack: 0.5, pricePerUnit: 80, perAdultMonth: 0.25, tier: "optional" },
  { name: "Tea powder", category: "staples", unit: "kg", pack: 0.25, pricePerUnit: 520, perAdultMonth: 0.15, tier: "regular" },
  { name: "Coffee powder", category: "staples", unit: "kg", pack: 0.2, pricePerUnit: 700, perAdultMonth: 0.1, tier: "optional", regions: ["south"] },
  { name: "Turmeric powder", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 300, perAdultMonth: 0.05, tier: "essential" },
  { name: "Chilli powder", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 350, perAdultMonth: 0.06, tier: "essential" },
  { name: "Coriander powder", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 250, perAdultMonth: 0.05, tier: "regular" },
  { name: "Mustard seeds", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 150, perAdultMonth: 0.04, tier: "regular" },
  { name: "Jeera (cumin)", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 500, perAdultMonth: 0.04, tier: "regular" },
  { name: "Sambar powder", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 400, perAdultMonth: 0.06, tier: "regular", regions: ["south"] },
  { name: "Garam masala", category: "spices", unit: "kg", pack: 0.1, pricePerUnit: 600, perAdultMonth: 0.03, tier: "optional", regions: ["north", "west", "east"] },
  { name: "Tamarind", category: "spices", unit: "kg", pack: 0.25, pricePerUnit: 200, perAdultMonth: 0.1, tier: "regular", regions: ["south"] },
  { name: "Milk", category: "dairy", unit: "L", pack: 1, pricePerUnit: 56, perAdultMonth: 12, tier: "essential" },
  { name: "Curd", category: "dairy", unit: "kg", pack: 0.5, pricePerUnit: 90, perAdultMonth: 2, tier: "regular" },
  { name: "Paneer", category: "dairy", unit: "kg", pack: 0.2, pricePerUnit: 400, perAdultMonth: 0.4, tier: "optional", diets: ["veg", "egg", "nonveg", "jain"] },
  { name: "Eggs", category: "staples", unit: "dozen", pack: 1, pricePerUnit: 84, perAdultMonth: 1.5, tier: "regular", diets: ["egg", "nonveg"] },
  { name: "Chicken", category: "staples", unit: "kg", pack: 0.5, pricePerUnit: 260, perAdultMonth: 1.5, tier: "regular", diets: ["nonveg"] },
  { name: "Biscuits and snacks", category: "snacks", unit: "pack", pack: 1, pricePerUnit: 40, perAdultMonth: 3, tier: "optional" },
  { name: "Dish wash liquid", category: "cleaning", unit: "pack", pack: 1, pricePerUnit: 110, perAdultMonth: 0, householdMonth: 1, tier: "essential" },
  { name: "Detergent", category: "cleaning", unit: "kg", pack: 1, pricePerUnit: 180, perAdultMonth: 0, householdMonth: 1.5, tier: "essential" },
  { name: "Floor cleaner", category: "cleaning", unit: "pack", pack: 1, pricePerUnit: 120, perAdultMonth: 0, householdMonth: 1, tier: "regular" },
  { name: "Bath soap", category: "personal", unit: "pack", pack: 1, pricePerUnit: 45, perAdultMonth: 1, tier: "essential" },
  { name: "Toothpaste", category: "personal", unit: "pack", pack: 1, pricePerUnit: 95, perAdultMonth: 0.5, tier: "essential" },
];

export interface VegItem {
  name: string;
  unit: "kg" | "bunch" | "pc" | "dozen";
  pack: number;
  pricePerUnit: number;
  perPersonWeek: number;
  basic: boolean;          // bought every week
  months?: number[];       // in season (1-12); omitted = all year
  rootVeg?: boolean;
  fruit?: boolean;
  regions?: Region[];
  aliases?: string[];      // words that map meal-plan ingredients to this item
}

export const VEG_CATALOGUE: VegItem[] = [
  { name: "Onion", unit: "kg", pack: 0.5, pricePerUnit: 40, perPersonWeek: 0.5, basic: true, rootVeg: true, aliases: ["onions", "pyaz", "vengayam"] },
  { name: "Tomato", unit: "kg", pack: 0.5, pricePerUnit: 40, perPersonWeek: 0.5, basic: true, aliases: ["tomatoes", "tamatar", "thakkali"] },
  { name: "Potato", unit: "kg", pack: 0.5, pricePerUnit: 35, perPersonWeek: 0.4, basic: true, rootVeg: true, aliases: ["potatoes", "aloo", "urulai"] },
  { name: "Ginger", unit: "kg", pack: 0.1, pricePerUnit: 160, perPersonWeek: 0.03, basic: true, rootVeg: true, aliases: ["adrak", "inji"] },
  { name: "Garlic", unit: "kg", pack: 0.1, pricePerUnit: 240, perPersonWeek: 0.03, basic: true, rootVeg: true, aliases: ["lahsun", "poondu"] },
  { name: "Green chilli", unit: "kg", pack: 0.1, pricePerUnit: 80, perPersonWeek: 0.03, basic: true, aliases: ["chilli", "chillies", "mirchi"] },
  { name: "Coriander leaves", unit: "bunch", pack: 1, pricePerUnit: 15, perPersonWeek: 0.5, basic: true, aliases: ["coriander", "dhania", "kothamalli"] },
  { name: "Curry leaves", unit: "bunch", pack: 1, pricePerUnit: 10, perPersonWeek: 0.3, basic: true, regions: ["south", "west"], aliases: ["kadi patta", "karuveppilai"] },
  { name: "Lemon", unit: "pc", pack: 3, pricePerUnit: 6, perPersonWeek: 1, basic: true, aliases: ["lemons", "nimbu"] },
  { name: "Carrot", unit: "kg", pack: 0.25, pricePerUnit: 60, perPersonWeek: 0.15, basic: false, rootVeg: true, aliases: ["carrots", "gajar"] },
  { name: "Beans", unit: "kg", pack: 0.25, pricePerUnit: 80, perPersonWeek: 0.12, basic: false, aliases: ["french beans", "green beans"] },
  { name: "Cabbage", unit: "pc", pack: 1, pricePerUnit: 35, perPersonWeek: 0.25, basic: false, aliases: ["patta gobhi", "muttaikose"] },
  { name: "Cauliflower", unit: "pc", pack: 1, pricePerUnit: 40, perPersonWeek: 0.25, basic: false, months: [11, 12, 1, 2, 3], aliases: ["gobi", "phool gobhi"] },
  { name: "Brinjal", unit: "kg", pack: 0.25, pricePerUnit: 50, perPersonWeek: 0.12, basic: false, aliases: ["baingan", "kathirikai", "eggplant"] },
  { name: "Ladies finger", unit: "kg", pack: 0.25, pricePerUnit: 60, perPersonWeek: 0.12, basic: false, months: [3, 4, 5, 6, 7, 8, 9, 10], aliases: ["okra", "bhindi", "vendakkai"] },
  { name: "Bottle gourd", unit: "pc", pack: 1, pricePerUnit: 35, perPersonWeek: 0.2, basic: false, aliases: ["lauki", "sorakkai", "dudhi"] },
  { name: "Spinach / palak", unit: "bunch", pack: 1, pricePerUnit: 25, perPersonWeek: 0.5, basic: false, months: [10, 11, 12, 1, 2, 3], aliases: ["spinach", "palak", "keerai", "greens"] },
  { name: "Methi leaves", unit: "bunch", pack: 1, pricePerUnit: 20, perPersonWeek: 0.25, basic: false, months: [11, 12, 1, 2], aliases: ["methi", "fenugreek leaves"] },
  { name: "Green peas", unit: "kg", pack: 0.25, pricePerUnit: 80, perPersonWeek: 0.1, basic: false, months: [11, 12, 1, 2], aliases: ["peas", "matar"] },
  { name: "Drumstick", unit: "pc", pack: 2, pricePerUnit: 10, perPersonWeek: 1, basic: false, regions: ["south"], aliases: ["drumsticks", "murungakkai"] },
  { name: "Pumpkin", unit: "kg", pack: 0.5, pricePerUnit: 40, perPersonWeek: 0.15, basic: false, aliases: ["kaddu", "parangikai"] },
  { name: "Sweet potato", unit: "kg", pack: 0.5, pricePerUnit: 50, perPersonWeek: 0.1, basic: false, rootVeg: true, months: [11, 12, 1, 2], aliases: ["shakarkandi"] },
  { name: "Banana", unit: "dozen", pack: 1, pricePerUnit: 60, perPersonWeek: 0.25, basic: true, fruit: true, aliases: ["bananas", "kela"] },
  { name: "Apple", unit: "kg", pack: 0.5, pricePerUnit: 180, perPersonWeek: 0.2, basic: false, fruit: true, aliases: ["apples", "seb"] },
  { name: "Guava", unit: "kg", pack: 0.5, pricePerUnit: 80, perPersonWeek: 0.2, basic: false, fruit: true, months: [8, 9, 10, 11, 12, 1, 2], aliases: ["guavas", "amrood"] },
  { name: "Papaya", unit: "pc", pack: 1, pricePerUnit: 50, perPersonWeek: 0.2, basic: false, fruit: true, aliases: ["papita"] },
  { name: "Orange", unit: "kg", pack: 0.5, pricePerUnit: 90, perPersonWeek: 0.2, basic: false, fruit: true, months: [11, 12, 1, 2, 3], aliases: ["oranges", "santra"] },
];

export function dietAllows(item: { diets?: Diet[]; rootVeg?: boolean }, diet: Diet): boolean {
  if (diet === "jain" && item.rootVeg) return false;
  if (item.diets) return item.diets.includes(diet);
  return true;
}

export const NON_JAIN = ALL_BUT_JAIN;
