import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MemoryStore, Veda, nextDueAfter, nextYearly, helperMonth, habitStreak, searchItems, festivalEvents, planNotifications,
  toolsFor, runAgent, validateRecipes, type Clock, type ModelTurn, type Provider,
} from "../src/index.ts";

const clock: Clock = { now: () => new Date("2026-11-27T13:30:00Z"), tz: "Asia/Kolkata" }; // Fri 27 Nov 2026, 19:00 IST
const mk = () => new Veda(new MemoryStore(), clock);

test("bill due dates roll forward and clamp month ends", () => {
  assert.equal(nextDueAfter("2026-11-05", "monthly"), "2026-12-05");
  assert.equal(nextDueAfter("2027-01-31", "monthly"), "2027-02-28");
  assert.equal(nextDueAfter("2026-12-10", "quarterly"), "2027-03-10");
  assert.equal(nextDueAfter("2026-11-30", "bimonthly"), "2027-01-30");
  assert.equal(nextDueAfter("2026-11-30", "once"), null);
});

test("paying a bill moves it to the next due date and keeps history", async () => {
  const v = mk();
  const b = await v.life.addBill({ name: "BESCOM electricity", category: "electricity", amountInr: 1800, nextDue: "2026-11-30" });
  const paid = await v.life.payBill(b.id);
  assert.equal(paid.nextDue, "2026-12-30");
  assert.equal(paid.payments.length, 1);
  assert.equal((await v.life.billsDue(7)).length, 0);
});

test("helper salary deducts unpaid leave and advances", async () => {
  const v = mk();
  const h = await v.life.addHelper({ name: "Lakshmi", salaryInr: 6000, payDay: 1, paidLeavesPerMonth: 2 });
  for (const d of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05"]) await v.life.markAttendance(h.id, "absent", d);
  await v.life.markAttendance(h.id, "half", "2026-11-06");
  await v.life.addAdvance(h.id, 500);
  const m = helperMonth((await v.life.findHelper("lak"))!, "2026-11");
  assert.equal(m.unpaidDays, 2.5); // 4 absent + 0.5 half - 2 paid leaves
  assert.equal(m.payable, Math.round(6000 - (6000 / 30) * 2.5 - 500));
});

test("birthdays, festivals and family dates come back soonest first", async () => {
  const v = mk();
  await v.life.addPerson({ name: "Amma", relation: "mother", birthday: "1962-12-03" });
  await v.life.addFamilyEvent({ title: "School annual day", date: "2026-12-12", kind: "school", prep: ["Costume"] });
  await v.life.seedFestivals();
  await v.life.seedFestivals(); // idempotent
  const up = await v.life.upcoming(40);
  assert.deepEqual(up.slice(0, 3).map((x) => x.title), ["Amma's birthday", "School annual day", "Christmas"]);
  assert.equal(up.filter((x) => x.title === "Christmas").length, 1);
  assert.equal(nextYearly("02-29", "2027-03-01"), "2028-02-29");
  assert.ok(!festivalEvents("south", "2027-03-01", "2027-03-31").some((f) => f.title === "Holi"), "Holi is not shown to south by default");
});

test("habits track the week and streaks", async () => {
  const v = mk();
  const h = await v.life.addHabit({ title: "20 min walk", timesPerWeek: 5 });
  for (const d of ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]) await v.life.toggleHabit(h.id, d);
  const s = habitStreak((await v.life.habits())[0]!, "2026-11-27");
  assert.deepEqual(s, { thisWeek: 4, streakDays: 4, doneToday: true });
});

test("goals create a task per step and track completion", async () => {
  const v = mk();
  const g = await v.life.addGoal({ title: "Learn LangGraph", steps: ["Finish tutorial", "Build a small agent"] });
  await v.updateTask(g.steps[0]!.taskId!, { status: "done" });
  const goals = await v.life.goals();
  assert.deepEqual(goals[0]!.steps.map((s) => s.done), [true, false]);
});

test("minutes put other people's actions on the waiting list once", async () => {
  const v = mk();
  const m = await v.createMeeting({ title: "Vendor call", transcript: "...", attendees: [{ name: "Ravi", email: "ravi@x.com" }] });
  const minutes = { summary: "s", decisions: [], openQuestions: [], actions: [{ task: "Send quote", owner: "Ravi" }, { task: "Approve budget", owner: "Bhavana" }] };
  const r1 = await v.saveMinutes(m.id, minutes, "Bhavana");
  await v.saveMinutes(m.id, minutes, "Bhavana");
  const w = await v.life.waiting();
  assert.equal(r1.waiting, 1);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.contact, "ravi@x.com");
  assert.ok(v.life.followUpText(w[0]!, "Bhavana").startsWith("Hi Ravi, just checking on Send quote"));
});

test("search finds voice notes and meeting minutes by keyword", async () => {
  const v = mk();
  await v.life.addVoiceNote("Remember the school fees for term two are due before the 10th of January");
  await v.addNote("Recipes", "ragi dosa batter tips");
  const hits = await v.life.search("what did I say about school fees");
  assert.equal(hits[0]!.kind, "voice");
  assert.ok(hits[0]!.snippet.includes("school fees"));
  assert.deepEqual(searchItems("", []), []);
});

test("undo reverts a whole batch, including deletes", async () => {
  const v = mk();
  const keep = await v.addTask({ title: "Keep me" });
  await v.undoable("Brain dump", async () => {
    await v.addTask({ title: "New one" });
    await v.updateTask(keep.id, { title: "Renamed" });
  });
  assert.equal(v.lastChange()!.label, "Brain dump");
  await v.undo();
  const tasks = await v.tasks();
  assert.deepEqual(tasks.map((t) => t.title), ["Keep me"]);
});

test("reminders cover bills, salary day, medicines, family dates and habits", async () => {
  const v = mk();
  const bill = await v.life.addBill({ name: "Rent", category: "rent", amountInr: 25000, nextDue: "2026-12-01", remindDaysBefore: 2 });
  const helper = await v.life.addHelper({ name: "Raju", role: "driver", salaryInr: 15000, payDay: 5 });
  const med = await v.life.addMed({ person: "Appa", medicine: "BP tablet", times: ["8:00", "20:00"] });
  const habit = await v.life.addHabit({ title: "Read", remindAt: "21:30" });
  await v.life.addPerson({ name: "Arjun", relation: "nephew", birthday: "12-02" });
  const plan = planNotifications({ prefs: { morning: null, midday: null, evening: null, fridayList: null, monthlyListDay: 1 }, today: v.today(), tasks: [], modules: ["home", "family", "growth"],
    bills: [bill], helpers: [helper], meds: [med], habits: [habit], familyDates: await v.life.upcoming(30) });
  const ids = plan.map((p) => p.id);
  assert.ok(ids.includes(`bill-${bill.id}-pre`) && plan.find((p) => p.id === `bill-${bill.id}-pre`)!.at === "2026-11-29T09:00");
  assert.ok(plan.find((p) => p.id === `helper-pay-${helper.id}`)!.at.startsWith("2026-12-05"));
  assert.ok(ids.includes(`med-${med.id}-08:00`) && ids.includes(`med-${med.id}-20:00`));
  assert.ok(ids.includes(`habit-${habit.id}`));
  assert.ok(ids.some((i) => i.startsWith("fam-bday_")));
});

test("weekday medicine reminders repeat only on those days", async () => {
  const v = mk(); // Friday 27 Nov 2026
  const med = await v.life.addMed({ person: "Amma", medicine: "Vitamin D", times: ["09:00"], days: [0, 3] }); // Sun, Wed
  const plan = planNotifications({ prefs: { morning: null, midday: null, evening: null, fridayList: null, monthlyListDay: 1 }, today: v.today(), tasks: [], modules: ["home"], meds: [med] });
  const meds = plan.filter((p) => p.id.startsWith(`med-${med.id}`));
  assert.deepEqual(meds.map((m) => [m.at, m.repeat]), [["2026-11-29T09:00", "weekly"], ["2026-12-02T09:00", "weekly"]]);
});

test("new modules expose their tools only when switched on", () => {
  const off = toolsFor(["tasks"]).map((t) => t.name);
  const on = toolsFor(["tasks", "home", "family", "growth"]).map((t) => t.name);
  assert.ok(off.includes("search_everything") && off.includes("add_waiting") && !off.includes("add_bill"));
  assert.ok(on.includes("add_bill") && on.includes("add_person") && on.includes("add_habit") && on.includes("add_medicine_reminder"));
});

test("a chat turn's changes can be undone in one step", async () => {
  const v = mk();
  await v.saveSettings({ modules: ["core", "tasks", "home"] });
  let i = 0;
  const turns: Partial<ModelTurn>[] = [
    { toolCalls: [{ id: "1", name: "add_bill", args: { name: "Gas cylinder", category: "gas", next_due: "2026-12-04", amount_inr: 900 } }, { id: "2", name: "add_task", args: { title: "Book cylinder" } }], stop: "tool_use" },
    { text: "Added." },
  ];
  const p: Provider = { id: "anthropic", async generate() { return { text: "", toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 }, stop: "end", ...turns[i++] } as ModelTurn; }, async listModels() { return []; } };
  await runAgent("track gas cylinder due 4 Dec and remind me to book it", [], { provider: p, veda: v });
  assert.equal((await v.life.bills()).length, 1);
  await v.undo();
  assert.equal((await v.life.bills()).length, 0);
  assert.equal((await v.tasks()).length, 0);
});

test("recipe replies are validated", () => {
  const r = validateRecipes({ recipes: [{ name: "Ragi dosa", forWho: "both", minutes: 20, uses: ["ragi"], missing: [], steps: ["Mix", "Cook"] }, { name: "", steps: [] }] });
  assert.equal(r.length, 1);
  assert.throws(() => validateRecipes({ nope: 1 }));
});
