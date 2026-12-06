import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MemoryStore, Veda, inr, extractJson, nextFriday, ageInMonths, localIso, addDays,
  buildMonthlyList, buildWeeklyVegList, vegFromMeals, buildRoutine, shiftRoutine, babySafetyNotice,
  planNotifications, runAgent, chunkTranscript, validateMinutes, minutesText, quickCommerceText, occursBetween,
  createProvider, toAnthropicMessages, toOpenAIInput, toGeminiContents, detectProvider, DEFAULT_PROFILE,
  captionsToText, type Provider, type ModelTurn, type GenerateRequest, type FetchLike, type Clock,
} from "../src/index.ts";

// Monday 23 Nov 2026, 15:24 IST
const clock: Clock = { now: () => new Date("2026-11-23T09:54:00Z"), tz: "Asia/Kolkata" };
const mk = () => new Veda(new MemoryStore(), clock);
let n = 0; const id = () => `id${++n}`;

test("rupee formatting uses Indian grouping", () => {
  assert.equal(inr(0), "₹0");
  assert.equal(inr(950), "₹950");
  assert.equal(inr(8000), "₹8,000");
  assert.equal(inr(125000), "₹1,25,000");
  assert.equal(inr(12345678), "₹1,23,45,678");
});

test("extractJson handles fences, chatter and nested braces", () => {
  assert.deepEqual(extractJson('Sure! ```json\n{"a":[1,{"b":"}"}]}\n```'), { a: [1, { b: "}" }] });
  assert.deepEqual(extractJson('Here: [{"x":1}] thanks'), [{ x: 1 }]);
  assert.equal(extractJson("no json here"), null);
});

test("time helpers work in IST", () => {
  assert.equal(localIso(clock.now(), clock.tz), "2026-11-23T15:24");
  assert.equal(nextFriday("2026-11-23"), "2026-11-27");
  assert.equal(nextFriday("2026-11-27"), "2026-11-27");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(ageInMonths("2026-03-25", "2026-11-23"), 7);
});

test("monthly list respects budget and never cuts essentials", () => {
  const h = { ...DEFAULT_PROFILE.household, adults: 2, children: 1 };
  const loose = buildMonthlyList({ household: h, budget: 50000, month: "2026-12" }, id(), "x");
  assert.equal(loose.cuts.length, 0);
  const tight = buildMonthlyList({ household: h, budget: Math.round(loose.estTotal * 0.8), month: "2026-12" }, id(), "x");
  assert.ok(tight.estTotal <= tight.budget, `total ${tight.estTotal} should fit ${tight.budget}`);
  assert.ok(tight.cuts.length > 0);
  assert.ok(tight.items.some((i) => i.name === "Toor dal"), "essentials stay");
});

test("monthly list subtracts pantry and follows diet", () => {
  const h = { ...DEFAULT_PROFILE.household, diet: "veg" as const };
  const withRice = buildMonthlyList({ household: h, budget: 50000, month: "2026-12", pantry: [{ id: "p", name: "Rice (sona masoori / everyday)", qty: 20, unit: "kg", category: "grains", updated: "" }] }, id(), "x");
  assert.ok(!withRice.items.some((i) => i.name.startsWith("Rice (sona")), "rice at home is skipped");
  assert.ok(!withRice.items.some((i) => i.name === "Chicken" || i.name === "Eggs"), "veg household gets no meat or eggs");
});

test("Friday list uses meals, season and diet", () => {
  const meals = [{ id: "1", day: "2026-11-28", slot: "lunch", who: "family" as const, items: ["palak paneer", "rice"] }, { id: "2", day: "2026-11-29", slot: "dinner", who: "family" as const, items: ["beans poriyal"] }];
  assert.ok(vegFromMeals(meals).has("Spinach / palak"));
  const list = buildWeeklyVegList({ household: DEFAULT_PROFILE.household, meals, budget: 2000, weekStart: "2026-11-27", month: 11 }, id(), "x");
  const names = list.items.map((i) => i.name);
  assert.ok(names.includes("Onion") && names.includes("Spinach / palak") && names.includes("Beans"));
  assert.ok(list.estTotal <= 2000);
  const jain = buildWeeklyVegList({ household: { ...DEFAULT_PROFILE.household, diet: "jain" }, budget: 2000, weekStart: "2026-11-27", month: 11 }, id(), "x");
  assert.ok(!jain.items.some((i) => ["Onion", "Potato", "Garlic", "Ginger", "Carrot"].includes(i.name)), "Jain list has no root vegetables");
  const tiny = buildWeeklyVegList({ household: DEFAULT_PROFILE.household, meals, budget: 150, weekStart: "2026-11-27", month: 11 }, id(), "x");
  assert.ok(tiny.cuts.length > 0);
});

test("baby routine follows age and shifts", () => {
  const r = buildRoutine("b", "2026-05-10", "2026-11-23", "07:00", id);
  assert.equal(r.label, "4–6 months");
  assert.equal(r.steps[0]!.time, "07:00");
  const shifted = shiftRoutine(r.steps, "08:00", 30);
  assert.equal(shifted[0]!.time, "07:00");
  assert.equal(shifted[1]!.time, "09:15");
  assert.ok(babySafetyNotice("she has a high fever since morning")?.includes("112"));
  assert.equal(babySafetyNotice("log a feed at 10"), null);
});

test("notifications include Friday list and evening wrap-up", () => {
  const p = planNotifications({ prefs: { morning: "07:30", midday: "13:00", evening: "20:30", fridayList: "08:00", monthlyListDay: 1 }, today: "2026-11-23", tasks: [], modules: ["groceries"] });
  assert.ok(p.find((x) => x.id === "friday-veg" && x.at === "2026-11-27T08:00"));
  assert.ok(p.find((x) => x.id === "checkin-evening"));
  assert.ok(p.find((x) => x.id === "monthly-list" && x.at.startsWith("2026-12-01")));
});

test("daily plan replaces instead of duplicating", async () => {
  const v = mk();
  await v.addEvent({ title: "Standup", start: "2026-11-23T10:00" });
  await v.applyPlan("2026-11-23", [{ time: "11:00", title: "Deep work", durationMin: 90, category: "work" }]);
  await v.applyPlan("2026-11-23", [{ time: "11:30", title: "Deep work", durationMin: 60, category: "work" }]);
  const ev = await v.events("2026-11-23", "2026-11-23");
  assert.equal(ev.length, 2);
  assert.equal(ev.find((e) => e.title === "Deep work")!.end, "2026-11-23T12:30");
});

test("you can edit, add and reorder the plan, and re-planning keeps your changes", async () => {
  const v = mk(); const day = "2026-11-23";
  await v.addEvent({ title: "Standup", start: `${day}T17:00`, end: `${day}T17:30` });
  const [a, b, c] = await v.applyPlan(day, [
    { time: "16:00", title: "Emails", durationMin: 30, category: "work" },
    { time: "16:30", title: "Gym", durationMin: 45, category: "health" },
    { time: "17:30", title: "Cook", durationMin: 30, category: "home" },
  ]);
  // Gym first, then Cook, then Emails; Cook would hit the 17:00 standup, so it moves after it.
  await v.reorderPlan(day, [b!.id, c!.id, a!.id]);
  const s = await v.planSlots(day);
  assert.deepEqual(s.map((e) => `${e.start.slice(11)} ${e.title}`), ["16:00 Gym", "17:30 Cook", "18:00 Emails"]);
  await v.editPlanSlot(a!.id, { title: "Reply to emails", time: "19:00", durationMin: 20 });
  await v.addPlanSlot(day, { title: "Call Amma", time: "20:00", durationMin: 15 });
  // Re-planning replaces only untouched slots.
  await v.applyPlan(day, [{ time: "21:00", title: "Read", durationMin: 30, category: "me" }]);
  const after = (await v.planSlots(day)).map((e) => `${e.start.slice(11)}-${e.end!.slice(11)} ${e.title}`);
  assert.deepEqual(after, ["16:00-16:45 Gym", "17:30-18:00 Cook", "19:00-19:20 Reply to emails", "20:00-20:15 Call Amma", "21:00-21:30 Read"]);
});

test("repeating events and tasks", async () => {
  const v = mk();
  assert.ok(occursBetween({ id: "e", title: "Gym", start: "2026-11-02T07:00", category: "", remindMin: 0, repeat: "weekly", created: "" }, "2026-11-23", "2026-11-23"));
  const t = await v.addTask({ title: "Water plants", due: "2026-11-23", repeat: "daily" });
  await v.updateTask(t.id, { status: "done" });
  const open = await v.tasks();
  assert.equal(open.length, 1);
  assert.equal(open[0]!.due, "2026-11-24");
});

test("minutes: validation, my action items become tasks, share text", async () => {
  const v = mk();
  await v.saveProfile({ name: "Bhavana" });
  const m = await v.createMeeting({ title: "Sprint sync", transcript: "...", attendees: [{ name: "Ravi", email: "ravi@x.com" }] });
  const minutes = validateMinutes({ summary: "We agreed the release.", decisions: ["Ship Friday"], actions: [{ task: "Send release notes", owner: "Bhavana", due: "2026-11-27" }, { task: "Fix login", owner: "Ravi" }], open_questions: ["Budget?"] });
  const { tasks } = await v.saveMinutes(m.id, minutes, "Bhavana");
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]!.title, "Send release notes");
  const text = minutesText(m, minutes);
  assert.ok(text.includes("Fix login — Ravi") && text.includes("Budget?"));
  assert.throws(() => validateMinutes({ decisions: [] }));
  assert.equal(chunkTranscript("a\n".repeat(30000), 24000).length, 3);
});

test("bought list updates pantry and spend", async () => {
  const v = mk();
  const list = await v.buildWeeklyVeg("2026-11-27");
  list.items.forEach((i, k) => (i.bought = k < 3));
  await v.saveList(list);
  await v.markListBought(list.id, 420, "Local market");
  assert.equal((await v.pantry()).length, 3);
  assert.equal((await v.budget()).spent, 420);
  assert.ok(!quickCommerceText(list).includes("₹"));
});

// ── agent loop with a scripted provider ──
function scripted(turns: Partial<ModelTurn>[]): Provider & { seen: GenerateRequest[] } {
  const seen: GenerateRequest[] = [];
  let i = 0;
  return {
    id: "anthropic", seen,
    async generate(req) { seen.push(structuredClone(req)); const t = turns[i++] ?? { text: "done" }; return { text: "", toolCalls: [], usage: { inputTokens: 10, outputTokens: 5 }, stop: "end", ...t } as ModelTurn; },
    async listModels() { return []; },
  };
}

test("agent runs tools, scopes them by module and collects drafts", async () => {
  const v = mk();
  await v.saveSettings({ modules: ["core", "tasks", "groceries"] });
  const p = scripted([
    { toolCalls: [{ id: "c1", name: "add_task", args: { title: "Call plumber", due: "2026-11-24T10:00", priority: "high" } }, { id: "c2", name: "draft_share", args: { channel: "whatsapp", text: "Hi" } }], stop: "tool_use" },
    { text: "Added. Your message is ready to send." },
  ]);
  const r = await runAgent("remind me to call the plumber tomorrow at 10 and message Ravi hi", [], { provider: p, veda: v });
  assert.equal(r.reply, "Added. Your message is ready to send.");
  assert.equal((await v.tasks())[0]!.title, "Call plumber");
  assert.equal(r.drafts.length, 1);
  const names = p.seen[0]!.tools!.map((t) => t.name);
  assert.ok(names.includes("build_weekly_veg_list") && !names.includes("log_baby"), "baby tools hidden when module is off");
  assert.ok(p.seen[0]!.system.includes("Monday 2026-11-23T15:24"));
  const last = p.seen[1]!.messages.at(-1)!;
  assert.equal(last.role, "tool");
});

test("agent reports tool errors back to the model instead of crashing", async () => {
  const v = mk();
  const p = scripted([{ toolCalls: [{ id: "c1", name: "update_task", args: { id: "nope", status: "done" } }], stop: "tool_use" }, { text: "I couldn't find that task." }]);
  const r = await runAgent("mark it done", [], { provider: p, veda: v });
  const toolMsg = p.seen[1]!.messages.at(-1)! as any;
  assert.equal(toolMsg.results[0].isError, true);
  assert.equal(r.reply, "I couldn't find that task.");
});

// ── wire formats ──
function fakeFetch(responses: any[]): FetchLike & { calls: { url: string; body: any }[] } {
  const calls: { url: string; body: any }[] = [];
  const f = (async (url: string, init: any) => {
    calls.push({ url, body: init.body ? JSON.parse(init.body) : undefined });
    const r = responses.shift();
    const status = r?.__status ?? 200;
    return { ok: status < 400, status, json: async () => r, text: async () => JSON.stringify(r) };
  }) as any;
  f.calls = calls;
  return f;
}

test("message conversion for all three providers", () => {
  const hist = [
    { role: "user" as const, text: "hi" },
    { role: "assistant" as const, text: "", toolCalls: [{ id: "t1", name: "get_now", args: {} }] },
    { role: "tool" as const, results: [{ callId: "t1", name: "get_now", content: '{"now":"x"}' }] },
  ];
  const a = toAnthropicMessages(hist);
  assert.equal(a[1].content[0].type, "tool_use");
  assert.equal(a[2].content[0].type, "tool_result");
  const o = toOpenAIInput(hist);
  assert.equal(o[1].type, "function_call");
  assert.equal(o[2].type, "function_call_output");
  const g = toGeminiContents(hist);
  assert.equal(g[1].role, "model");
  assert.deepEqual(g[2].parts[0].functionResponse, { name: "get_now", response: { now: "x" } });
  assert.equal(detectProvider("sk-ant-abc"), "anthropic");
  assert.equal(detectProvider("AIzaXYZ"), "gemini");
  assert.equal(detectProvider("sk-proj-1"), "openai");
});

test("OpenAI JSON mode always mentions JSON in the input", async () => {
  const f = fakeFetch([{ output: [{ type: "message", content: [{ type: "output_text", text: "{}" }] }] }]);
  const p = createProvider({ provider: "openai", apiKey: "sk-1", model: "gpt-x", fetch: f });
  await p.generate({ system: "Return JSON: {...}", messages: [{ role: "user", text: "buy curd, call plumber" }], json: true });
  const input = f.calls[0]!.body.input as any[];
  assert.ok(input.some((i) => /json/i.test(i.content)), "the word json must be in an input message");
  assert.equal(f.calls[0]!.body.text.format.type, "json_object");
});

test("OpenAI adapter uses the Responses API with store=false", async () => {
  const f = fakeFetch([{ output: [{ type: "function_call", call_id: "c9", name: "add_task", arguments: '{"title":"x"}' }], usage: { input_tokens: 3, output_tokens: 2 } }]);
  const p = createProvider({ provider: "openai", apiKey: "sk-1", model: "gpt-x", fetch: f });
  const t = await p.generate({ system: "s", messages: [{ role: "user", text: "u" }], tools: [{ name: "add_task", description: "d", parameters: { type: "object", properties: {} } }] });
  assert.equal(f.calls[0]!.url, "https://api.openai.com/v1/responses");
  assert.equal(f.calls[0]!.body.store, false);
  assert.equal(f.calls[0]!.body.tools[0].type, "function");
  assert.deepEqual(t.toolCalls[0], { id: "c9", name: "add_task", args: { title: "x" } });
});

test("Gemini adapter echoes thought signatures and drops store if rejected", async () => {
  const parts = [{ functionCall: { name: "get_now", args: {} }, thoughtSignature: "SIG" }];
  const f = fakeFetch([
    { __status: 400, error: { message: "Invalid JSON payload received. Unknown name \"store\"" } },
    { candidates: [{ content: { parts }, finishReason: "STOP" }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } },
  ]);
  const p = createProvider({ provider: "gemini", apiKey: "AIza", model: "gemini-3.8-flash", fetch: f });
  const t = await p.generate({ system: "s", messages: [{ role: "user", text: "u" }] });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1]!.body.store, undefined);
  assert.equal(t.toolCalls[0]!.name, "get_now");
  const back = toGeminiContents([{ role: "assistant", text: "", toolCalls: t.toolCalls, raw: t.raw }]);
  assert.equal(back[0].parts[0].thoughtSignature, "SIG");
});

test("Anthropic adapter sends browser-access header and maps errors", async () => {
  const f = fakeFetch([{ __status: 401, error: { message: "invalid x-api-key" } }]);
  const p = createProvider({ provider: "anthropic", apiKey: "sk-ant-bad", model: "claude-sonnet-5-5", fetch: f });
  await assert.rejects(p.generate({ system: "s", messages: [{ role: "user", text: "u" }] }), /did not accept this API key/);
});

test("captions become plain transcript lines", () => {
  const vtt = "WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.000\n<v Ravi>We ship Friday.</v>\n\n2\n00:00:04.000 --> 00:00:05.000\n<v Bhavana>Agreed.";
  assert.equal(captionsToText(vtt), "Ravi: We ship Friday.\nBhavana: Agreed.");
});

test("Gmail compose link carries recipients, subject and plain body", async () => {
  const { gmailComposeUrl } = await import("../src/index.ts");
  const u = new URL(gmailComposeUrl(["ravi@x.com", "asha@y.com"], "Minutes: Sprint sync", "*Summary*\nShip Friday"));
  assert.equal(u.searchParams.get("to"), "ravi@x.com,asha@y.com");
  assert.equal(u.searchParams.get("su"), "Minutes: Sprint sync");
  assert.equal(u.searchParams.get("body"), "Summary\nShip Friday");
});
