import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { daysUntil, inr, nextStep, planDay, localParts, weekdayOf, type CalEvent, type Task } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { Banner, Button, Check, Divider, Empty, Field, IconButton, Meter, Muted, Row, Screen, Section, Sheet, T } from "../../src/ui/kit";
import { space, useTheme } from "../../src/ui/theme";

function greeting(hour: number) { return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; }

type Item = { key: string; time: string; title: string; sub?: string; kind: "event" | "task" | "baby" | "block"; task?: Task; done?: boolean };

export default function Today() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [planning, setPlanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [fTitle, setFTitle] = useState(""); const [fTime, setFTime] = useState(""); const [fMins, setFMins] = useState("30");
  const [editErr, setEditErr] = useState<string | null>(null);

  const [data] = useData(async (v) => {
    const snap = await v.snapshot();
    const baby = snap.babies[0];
    const routine = baby ? await v.routine(baby.id) : [];
    const [bills, family, meds, waiting] = await Promise.all([v.life.billsDue(3), v.life.upcoming(7), v.life.meds(), v.life.waiting()]);
    const slots = await v.planSlots(v.today());
    return { snap, baby, routine, bills, family, meds, waiting, slots };
  });

  const now = app.veda.now();
  const parts = localParts(app.veda.clock.now(), app.veda.clock.tz);
  const day = app.veda.today();

  if (!data) return <Screen><View /></Screen>;
  const { snap, baby, routine, bills, family, meds, waiting, slots } = data;
  const nowHm = now.slice(11, 16);
  const mySlots = slots.filter((e) => (e.end ?? e.start).slice(11, 16) > nowHm);
  const wd = weekdayOf(day);
  const blocks = (app.profile.focusBlocks ?? []).filter((b) => b.days.includes(wd));
  const medsDue = meds.filter((m) => !m.days.length || m.days.includes(wd)).flatMap((m) => m.times.filter((tm) => !m.log.some((l) => l.date === day && l.time === tm)).map((tm) => ({ m, tm }))).sort((a, b) => a.tm.localeCompare(b.tm));
  const lateWaiting = waiting.filter((w) => w.due && w.due < day);
  const on = (m: string) => snap.modules.includes(m as any);

  const items: Item[] = [
    ...snap.events.map((e: CalEvent) => ({ key: e.id, time: e.start.slice(11, 16), title: e.title, sub: [e.end ? `until ${e.end.slice(11, 16)}` : null, e.note].filter(Boolean).join(" · ") || undefined, kind: "event" as const })),
    ...blocks.map((b) => ({ key: b.id, time: b.start, title: b.label, sub: `${b.kind === "me_time" ? "Me-time" : "Focus"} until ${b.end} · protected`, kind: "block" as const })),
    ...snap.due.filter((x) => x.due && x.due.length > 10 && x.due.startsWith(day)).map((x) => ({ key: x.id, time: x.due!.slice(11, 16), title: x.title, kind: "task" as const, task: x })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = items.filter((i) => i.time >= now.slice(11, 16)).slice(0, 6);
  const untimed = snap.due.filter((x) => !x.due || x.due.length <= 10 || !x.due.startsWith(day));
  const babyNext = baby ? nextStep(routine, now.slice(11, 16)) : null;

  async function plan() {
    setPlanning(true); setErr(null);
    try {
      const ctx = await app.jobCtx();
      const p = app.profile;
      const context = [
        `Today ${day} (${parts.weekday}), now ${now.slice(11, 16)}. Plan from now until ${p.sleepTime}.`,
        `Work hours ${p.workStart}-${p.workEnd}.`,
        `Fixed events: ${JSON.stringify(snap.events.filter((e) => !e.planDate).map((e) => ({ title: e.title, start: e.start.slice(11, 16), end: e.end?.slice(11, 16) })))}`,
        mySlots.some((e) => e.locked) ? `Slots the user set themselves (keep them, plan around them, don't repeat them): ${JSON.stringify(mySlots.filter((e) => e.locked).map((e) => ({ title: e.title, start: e.start.slice(11, 16), end: e.end?.slice(11, 16) })))}` : "",
        `Open tasks: ${JSON.stringify(snap.tasks.slice(0, 15).map((x) => ({ id: x.id, title: x.title, priority: x.priority, due: x.due })))}`,
        blocks.length ? `Protected blocks today (leave empty): ${JSON.stringify(blocks.map((b) => ({ label: b.label, start: b.start, end: b.end })))}` : "",
        bills.length ? `Bills due soon (suggest a short slot to pay): ${bills.map((b) => `${b.name} on ${b.nextDue}`).join("; ")}` : "",
        baby ? `Baby routine: ${JSON.stringify(routine.map((r) => ({ time: r.time, activity: r.activity })))}` : "",
      ].join("\n");
      const slots = await planDay(ctx, context);
      const inBlock = (tm: string) => blocks.some((b) => tm >= b.start && tm < b.end);
      await app.veda.undoable("Today's plan", () => app.veda.applyPlan(day, slots.filter((s) => s.time >= now.slice(11, 16) && !inBlock(s.time))));
      app.noteUndoable();
      app.refresh();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setPlanning(false); }
  }

  const mins = (e: CalEvent) => { const [a, b] = [e.start, e.end ?? e.start].map((x) => Number(x.slice(11, 13)) * 60 + Number(x.slice(14, 16))); return b - a > 0 ? b - a : 30; };
  const validTime = (x: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x.trim());
  async function change(label: string, fn: () => Promise<unknown>) {
    setEditErr(null);
    try { await app.veda.undoable(label, fn); app.noteUndoable(); app.refresh(); }
    catch (e: any) { setEditErr(e?.message ?? String(e)); }
  }
  async function move(i: number, dir: -1 | 1) {
    const ids = mySlots.map((e) => e.id); const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    const first = mySlots[0]!.start.slice(11, 16);
    await change("Plan reordered", () => app.veda.reorderPlan(day, ids, first > nowHm ? first : nowHm));
  }
  function openForm(e?: CalEvent) {
    setEditErr(null); setEditId(e?.id ?? "new");
    setFTitle(e?.title ?? ""); setFTime(e ? e.start.slice(11, 16) : ""); setFMins(String(e ? mins(e) : 30));
  }
  async function saveForm() {
    const m = Number(fMins);
    if (!fTitle.trim()) { setEditErr("Give it a name."); return; }
    if (!validTime(fTime)) { setEditErr("Enter the time as HH:MM, for example 18:30."); return; }
    if (!(m > 0 && m <= 600)) { setEditErr("Enter how long it takes in minutes, for example 30."); return; }
    if (editId === "new") await change("Added to your day", () => app.veda.addPlanSlot(day, { title: fTitle, time: fTime.trim(), durationMin: m }));
    else if (editId) await change("Plan slot changed", () => app.veda.editPlanSlot(editId, { title: fTitle, time: fTime.trim(), durationMin: m }));
    setEditId(null);
  }
  const slotForm = (
    <View style={{ gap: space.s, paddingVertical: space.s }}>
      <Field value={fTitle} onChangeText={setFTitle} placeholder="What, e.g. Call the bank" />
      <View style={{ flexDirection: "row", gap: space.s }}>
        <View style={{ flex: 1 }}><Field value={fTime} onChangeText={setFTime} placeholder="Start, e.g. 18:30" /></View>
        <View style={{ flex: 1 }}><Field value={fMins} onChangeText={setFMins} keyboardType="number-pad" placeholder="Minutes" /></View>
      </View>
      <View style={{ flexDirection: "row", gap: space.s }}>
        <Button small label={editId === "new" ? "Add" : "Save"} onPress={saveForm} />
        <Button small kind="quiet" label="Cancel" onPress={() => { setEditId(null); setEditErr(null); }} />
      </View>
    </View>
  );

  async function toggle(task: Task) { await app.veda.updateTask(task.id, { status: task.status === "done" ? "open" : "done" }); app.refresh(); }

  return (
    <Screen>
      <T v="hero">{greeting(parts.hour)}{app.profile.name ? `, ${app.profile.name.split(" ")[0]}` : ""}</T>
      <Muted v="body">{parts.weekday}, {new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</Muted>

      {!app.hasKey ? <Banner tone="warn" text="Add your AI key to plan, chat and write minutes." action={<Button small label="Add key" onPress={() => router.push("/settings")} />} /> : null}

      <Section title="Next up" action={
        <View style={{ flexDirection: "row", gap: space.s }}>
          {editing ? null : <Button small kind="quiet" icon="create-outline" label="Edit" onPress={() => { setEditing(true); setEditId(null); }} />}
          {editing
            ? <Button small label="Done" onPress={() => { setEditing(false); setEditId(null); setEditErr(null); }} />
            : <Button small kind="quiet" icon="sparkles-outline" label={planning ? "Planning" : "Plan my day"} busy={planning} onPress={plan} />}
        </View>}>
        {err ? <Banner tone="bad" text={err} /> : null}
        {editing ? (
          <Sheet>
            <Muted style={{ paddingVertical: space.s }}>Move, change or remove anything in your plan, or add your own. Plan my day keeps your changes.</Muted>
            {editErr ? <Banner tone="bad" text={editErr} /> : null}
            {mySlots.map((e, n) => (
              <View key={e.id}>
                <Divider />
                {editId === e.id ? slotForm : (
                  <Row
                    left={<View style={{ width: 52 }}><T v="time">{e.start.slice(11, 16)}</T></View>}
                    title={e.title} subtitle={`${mins(e)} min${e.locked ? " · yours" : ""}`}
                    onPress={() => openForm(e)}
                    right={
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
                        {n > 0 ? <IconButton icon="arrow-up" size={20} label={`Move ${e.title} earlier`} onPress={() => move(n, -1)} /> : null}
                        {n < mySlots.length - 1 ? <IconButton icon="arrow-down" size={20} label={`Move ${e.title} later`} onPress={() => move(n, 1)} /> : null}
                        <IconButton icon="trash-outline" size={20} label={`Remove ${e.title}`} onPress={() => change("Removed from plan", () => app.veda.deleteEvent(e.id))} />
                      </View>
                    }
                  />
                )}
              </View>
            ))}
            <Divider />
            {editId === "new" ? slotForm : <Button small kind="quiet" icon="add" label="Add to my day" onPress={() => openForm()} style={{ alignSelf: "flex-start", marginVertical: space.s }} />}
          </Sheet>
        ) : (
        <Sheet>
          {upcoming.length === 0 ? (
            <Empty icon="calendar-clear-outline" title="Nothing scheduled for the rest of today" body="Tap Plan my day to fit your tasks around your fixed events, or Edit to add your own." />
          ) : upcoming.map((i, n) => (
            <View key={i.key}>
              {n > 0 ? <Divider /> : null}
              <Row
                left={<View style={{ width: 52 }}><T v="time" color={i.kind === "task" ? t.muted : i.kind === "block" ? t.good : t.text}>{i.time}</T></View>}
                title={i.title} subtitle={i.sub}
                right={i.task ? <Check on={i.task.status === "done"} label={`Mark ${i.title} done`} onPress={() => toggle(i.task!)} /> : undefined}
              />
            </View>
          ))}
        </Sheet>
        )}
      </Section>

      {untimed.length > 0 && (
        <Section title="To do today" action={<Muted>{untimed.length} left</Muted>}>
          <Sheet>
            {untimed.slice(0, 8).map((x, n) => (
              <View key={x.id}>
                {n > 0 ? <Divider /> : null}
                <Row left={<Check on={x.status === "done"} label={`Mark ${x.title} done`} onPress={() => toggle(x)} />} title={x.title}
                  subtitle={[x.priority === "high" ? "High priority" : null, x.due && x.due < day ? "Overdue" : null].filter(Boolean).join(" · ") || undefined} />
              </View>
            ))}
          </Sheet>
          {untimed.length > 8 ? <Button small kind="quiet" label={`See all ${untimed.length}`} onPress={() => router.push("/tasks")} style={{ alignSelf: "flex-start", marginTop: space.s }} /> : null}
        </Section>
      )}

      {(bills.length > 0 || medsDue.length > 0 || family.length > 0 || lateWaiting.length > 0) && (
        <Section title="Don't forget">
          <Sheet>
            {bills.map((b, n) => (
              <View key={b.id}>
                {n > 0 ? <Divider /> : null}
                <Row title={b.name} subtitle={`${b.amountInr ? `${inr(b.amountInr)} · ` : ""}${daysUntil(day, b.nextDue) <= 0 ? "due today" : `due ${b.nextDue}`}`}
                  right={<Button small kind="quiet" label="Paid" onPress={async () => { await app.veda.life.payBill(b.id); app.refresh(); }} />} />
              </View>
            ))}
            {medsDue.slice(0, 4).map(({ m, tm }, n) => (
              <View key={`${m.id}-${tm}`}>
                {n + bills.length > 0 ? <Divider /> : null}
                <Row left={<Check on={false} label={`Given ${m.medicine}`} onPress={async () => { await app.veda.life.markMedGiven(m.id, tm); app.refresh(); }} />} title={`${tm}  ${m.person}: ${m.medicine}`} subtitle={m.notes} />
              </View>
            ))}
            {family.slice(0, 3).map((f, n) => (
              <View key={f.id}>
                {n + bills.length + medsDue.length > 0 ? <Divider /> : null}
                <Row onPress={() => router.push("/family")} title={f.title} subtitle={f.inDays === 0 ? "today" : f.inDays === 1 ? "tomorrow" : `in ${f.inDays} days${f.prep.length ? ` · prepare: ${f.prep.slice(0, 2).join(", ")}` : ""}`} />
              </View>
            ))}
            {lateWaiting.slice(0, 2).map((w) => (
              <View key={w.id}>
                <Divider />
                <Row onPress={() => router.push("/work")} title={`Still waiting: ${w.item}`} subtitle={`${w.person} · was due ${w.due}`} />
              </View>
            ))}
          </Sheet>
        </Section>
      )}

      {on("baby") && baby && (
        <Section title={baby.name} action={<Button small kind="quiet" label="Open" onPress={() => router.push("/baby")} />}>
          <Sheet>
            <Row left={<T v="time">{babyNext?.time ?? "—"}</T>} title={babyNext ? babyNext.activity : "Routine done for today"} subtitle={babyNext ? `${babyNext.durationMin} min` : undefined} />
          </Sheet>
        </Section>
      )}

      {on("groceries") && (
        <Section title="Groceries this month">
          <Meter value={snap.budget.spent} max={snap.budget.budget} label={`${inr(snap.budget.spent)} spent`} sub={`${inr(Math.max(0, snap.budget.left))} left of ${inr(snap.budget.budget)}`} />
        </Section>
      )}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.xl }}>
        <Button kind="quiet" icon="megaphone-outline" label="Standup" onPress={() => router.push({ pathname: "/capture", params: { mode: "standup" } })} />
        <Button kind="quiet" icon="moon-outline" label="Evening wrap-up" onPress={() => router.push("/checkin")} />
        <Button kind="quiet" icon="chatbubble-ellipses-outline" label="Ask VEDA" onPress={() => router.push("/chat")} />
      </View>
    </Screen>
  );
}
