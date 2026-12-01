// Provider-neutral agent loop with module-scoped tools and approval drafts.
import type { ChatMessage, ModuleId, Provider, ToolCall } from "./types.ts";
import type { Veda } from "./domain.ts";
import type { MemoryItem, Profile } from "./model.ts";
import { runTool, toolSpecs, toolsFor, type ToolDraft, type ToolEnv } from "./tools/index.ts";
import { babySafetyNotice } from "./planners/baby.ts";
import { localParts } from "./time.ts";

const LANG_NAMES: Record<string, string> = { "en-IN": "English", "hi-IN": "Hindi", "ta-IN": "Tamil", "te-IN": "Telugu", "kn-IN": "Kannada" };

export function buildSystemPrompt(o: { profile: Profile; modules: ModuleId[]; memory: MemoryItem[]; now: string; weekday: string }): string {
  const p = o.profile;
  const mods = o.modules.filter((m) => m !== "core");
  const lines = [
    `You are VEDA, a warm, practical personal assistant for a busy parent in India. You help across work, family and home.`,
    `Now: ${o.weekday} ${o.now} (${p.timezone}). Reply in ${LANG_NAMES[p.language] ?? "English"} unless the user writes in another language.`,
    `User: ${p.name || "not set"}. Day: wakes ${p.wakeTime}, works ${p.workStart}–${p.workEnd}, sleeps ${p.sleepTime}.`,
    `Household: ${p.household.adults} adult(s), ${p.household.children} child(ren); diet ${p.household.diet}; ${p.household.region} Indian cooking. Budgets: groceries ₹${p.budgets.monthlyGroceryInr}/month, vegetables ₹${p.budgets.weeklyVegInr}/week.`,
    `Enabled areas: ${mods.join(", ") || "tasks only"}. Do not offer features from areas that are off.`,
    "",
    "How to work:",
    "- Use tools to read and change the user's data; never invent tasks, meetings, logs or prices.",
    "- Resolve relative dates with get_now first. Store dates as local ISO (2026-11-23T09:30).",
    "- When the user states a lasting fact or preference, save it with remember. Do not save guesses.",
    "- Anything for another person (minutes, lists, messages) goes through draft_share, share_minutes or share_list. Say it is ready to review; never say it was sent.",
    "- Keep replies short: a line or two, then bullets if needed. Use ₹ and Indian number grouping.",
    "- Before deleting anything, confirm with the user.",
  ];
  if (o.modules.includes("baby")) {
    lines.push("- Baby: you track routines and logs. Never give medicine doses, diagnoses or medical advice. For any symptom say to call the paediatrician, and 112 in an emergency.");
  }
  if (o.modules.includes("home")) lines.push("- Medicine reminders: only record medicines and times the user states. Never suggest a medicine, dose or change.");
  if (p.focusBlocks?.length) lines.push(`- Protected time (never schedule over it): ${p.focusBlocks.map((b) => `${b.label} ${b.start}-${b.end}`).join("; ")}.`);
  if (p.writingSample) lines.push(`- When drafting messages the user will send, match their style in these samples:\n"""${p.writingSample.slice(0, 1500)}"""`);
  if (o.memory.length) {
    lines.push("", "What the user has told you before:", ...o.memory.slice(-30).map((m) => `- ${m.text} [id ${m.id}]`));
  }
  return lines.join("\n");
}

export interface AgentResult {
  reply: string;
  history: ChatMessage[];
  drafts: ToolDraft[];
  toolsUsed: string[];
  usage: { inputTokens: number; outputTokens: number };
}

export interface AgentOptions {
  provider: Provider;
  veda: Veda;
  model?: string;
  maxHops?: number;
  historyTurns?: number;
  signal?: AbortSignal;
  onStep?: (s: { tool: string; args: unknown }) => void;
}

/** Trim history to the last N user turns, never starting on a dangling tool result. */
export function trimHistory(history: ChatMessage[], turns = 20): ChatMessage[] {
  let count = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i]!.role === "user") {
      count++;
      if (count === turns) return history.slice(i);
    }
  }
  return history;
}

export async function runAgent(userText: string, history: ChatMessage[], o: AgentOptions): Promise<AgentResult> {
  const settings = await o.veda.settings();
  const profile = await o.veda.profile();
  const memory = await o.veda.memories();
  const wd = localParts(o.veda.clock.now(), o.veda.clock.tz).weekday;
  const system = buildSystemPrompt({ profile, modules: settings.modules, memory, now: o.veda.now(), weekday: wd });
  const tools = toolsFor(settings.modules);
  const specs = toolSpecs(tools);
  const env: ToolEnv = { veda: o.veda, drafts: [] };
  const msgs: ChatMessage[] = [...trimHistory(history, o.historyTurns ?? 20), { role: "user", text: userText }];
  o.veda.store.begin(`Chat: ${userText.slice(0, 40)}`, o.veda.now());
  try { return await loop(); } finally { o.veda.store.end(); }
  async function loop(): Promise<AgentResult> {
  const usage = { inputTokens: 0, outputTokens: 0 };
  const toolsUsed: string[] = [];

  const safety = settings.modules.includes("baby") ? babySafetyNotice(userText) : null;

  for (let hop = 0; hop < (o.maxHops ?? 8); hop++) {
    const turn = await o.provider.generate({ system, messages: msgs, tools: specs, maxTokens: 2048 }, { model: o.model, signal: o.signal });
    usage.inputTokens += turn.usage.inputTokens;
    usage.outputTokens += turn.usage.outputTokens;
    msgs.push({ role: "assistant", text: turn.text, toolCalls: turn.toolCalls.length ? turn.toolCalls : undefined, raw: turn.raw });
    if (!turn.toolCalls.length) {
      let reply = turn.text || (turn.stop === "max_tokens" ? "That answer got cut off. Ask me to continue." : "Done.");
      if (safety && !reply.includes("112")) reply = `${safety}\n\n${reply}`;
      return { reply, history: msgs, drafts: env.drafts, toolsUsed, usage };
    }
    const results = await Promise.all(turn.toolCalls.map(async (c: ToolCall) => {
      o.onStep?.({ tool: c.name, args: c.args });
      toolsUsed.push(c.name);
      const r = await runTool(tools, c.name, c.args, env);
      return { callId: c.id, name: c.name, content: r.content, isError: r.isError };
    }));
    msgs.push({ role: "tool", results });
  }
  return { reply: "I needed more steps than allowed for that. Could you split it into smaller requests?", history: msgs, drafts: env.drafts, toolsUsed, usage };
  }
}
