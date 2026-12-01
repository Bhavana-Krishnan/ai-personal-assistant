// Plain-text formats for sharing over WhatsApp, SMS, email or a grocery app search box.
import type { GroceryList, Meeting, Minutes } from "./model.ts";
import { inr } from "./format.ts";

export function minutesText(m: Meeting, minutes: Minutes): string {
  const lines: string[] = [];
  lines.push(`*${m.title}*`, `${m.startedAt.slice(0, 10)}${m.attendees.length ? ` · ${m.attendees.map((a) => a.name).join(", ")}` : ""}`, "");
  lines.push("*Summary*", minutes.summary, "");
  if (minutes.decisions.length) { lines.push("*Decisions*", ...minutes.decisions.map((d) => `• ${d}`), ""); }
  if (minutes.actions.length) {
    lines.push("*Action items*", ...minutes.actions.map((a) => `• ${a.task} — ${a.owner || "unassigned"}${a.due ? ` (by ${a.due})` : ""}`), "");
  }
  if (minutes.openQuestions.length) { lines.push("*Open questions*", ...minutes.openQuestions.map((q) => `• ${q}`), ""); }
  if (minutes.nextMeeting) lines.push(`Next meeting: ${minutes.nextMeeting}`, "");
  lines.push("_Minutes drafted with VEDA_");
  return lines.join("\n").trim();
}

export function listText(list: GroceryList, title?: string): string {
  const head = title ?? (list.kind === "weekly_veg" ? `Vegetables for week of ${list.period}` : list.kind === "monthly" ? `Monthly groceries ${list.period}` : "Shopping list");
  const lines = [`*${head}*`];
  let cat = "";
  for (const i of list.items.filter((x) => !x.bought)) {
    if (i.category !== cat) { cat = i.category; lines.push("", `_${cat[0]!.toUpperCase()}${cat.slice(1)}_`); }
    lines.push(`• ${i.name} — ${fmtQty(i.qty, i.unit)}`);
  }
  lines.push("", `Estimated total ${inr(list.estTotal)} (budget ${inr(list.budget)})`);
  return lines.join("\n");
}

/** One item per line with no prices: pastes cleanly into Blinkit / Zepto / BigBasket search or a cart note. */
export function quickCommerceText(list: GroceryList): string {
  return list.items.filter((i) => !i.bought).map((i) => `${i.name.replace(/\s*\(.*?\)/g, "")} ${fmtQty(i.qty, i.unit)}`).join("\n");
}

export function fmtQty(q: number, unit: string): string {
  if (unit === "kg" && q < 1) return `${Math.round(q * 1000)} g`;
  if (unit === "L" && q < 1) return `${Math.round(q * 1000)} ml`;
  const n = Number.isInteger(q) ? String(q) : q.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `${n} ${unit}`;
}

export function whatsappUrl(text: string, phone?: string): string {
  const p = phone ? phone.replace(/[^\d]/g, "") : "";
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function mailtoUrl(to: string[], subject: string, body: string): string {
  return `mailto:${to.map(encodeURIComponent).join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\*/g, "").replace(/_/g, ""))}`;
}

/** Gmail's web compose window, for the browser app where mailto: often has no mail program behind it. */
export function gmailComposeUrl(to: string[], subject: string, body: string): string {
  const text = body.replace(/\*/g, "").replace(/_/g, "");
  const clipped = text.length > 6000 ? `${text.slice(0, 6000)}\n…` : text;
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to.join(","))}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(clipped)}`;
}

export function smsUrl(text: string, phone = ""): string {
  return `sms:${phone}?body=${encodeURIComponent(text)}`;
}
