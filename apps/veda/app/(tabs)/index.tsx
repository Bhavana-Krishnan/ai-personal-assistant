import React, { useState } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { inr, nextStep, planDay, localParts, type CalEvent, type Task } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { Banner, Button, Check, Divider, Empty, Meter, Muted, Row, Screen, Section, Sheet, T } from "../../src/ui/kit";
import { space, useTheme } from "../../src/ui/theme";

function greeting(hour: number) { return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"; }

type Item = { key: string; time: string; title: string; sub?: string; kind: "event" | "task" | "baby"; task?: Task; done?: boolean };

export default function Today() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [planning, setPlanning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [data] = useData(async (v) => {
    const snap = await v.snapshot();
    const baby = snap.babies[0];
    const routine = baby ? await v.routine(baby.id) : [];
    return { snap, baby, routine };
  });

  const now = app.veda.now();
  const parts = localParts(app.veda.clock.now(), app.veda.clock.tz);
  const day = app.veda.today();

  if (!data) return <Screen><View /></Screen>;
  const { snap, baby, routine } = data;
  const on = (m: string) => snap.modules.includes(m as any);

  const items: Item[] = [
    ...snap.events.map((e: CalEvent) => ({ key: e.id, time: e.start.slice(11, 16), title: e.title, sub: e.end ? `until ${e.end.slice(11, 16)}` : undefined, kind: "event" as const })),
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
        `Open tasks: ${JSON.stringify(snap.tasks.slice(0, 15).map((x) => ({ id: x.id, title: x.title, priority: x.priority, due: x.due })))}`,
        baby ? `Baby routine: ${JSON.stringify(routine.map((r) => ({ time: r.time, activity: r.activity })))}` : "",
      ].join("\n");
      const slots = await planDay(ctx, context);
      await app.veda.applyPlan(day, slots.filter((s) => s.time >= now.slice(11, 16)));
      app.refresh();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setPlanning(false); }
  }

  async function toggle(task: Task) { await app.veda.updateTask(task.id, { status: task.status === "done" ? "open" : "done" }); app.refresh(); }

  return (
    <Screen>
      <T v="hero">{greeting(parts.hour)}{app.profile.name ? `, ${app.profile.name.split(" ")[0]}` : ""}</T>
      <Muted v="body">{parts.weekday}, {new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}</Muted>

      {!app.hasKey ? <Banner tone="warn" text="Add your AI key to plan, chat and write minutes." action={<Button small label="Add key" onPress={() => router.push("/settings")} />} /> : null}

      <Section title="Next up" action={<Button small kind="quiet" icon="sparkles-outline" label={planning ? "Planning" : "Plan my day"} busy={planning} onPress={plan} />}>
        {err ? <Banner tone="bad" text={err} /> : null}
        <Sheet>
          {upcoming.length === 0 ? (
            <Empty icon="calendar-clear-outline" title="Nothing scheduled for the rest of today" body="Tap Plan my day to fit your tasks around your fixed events." />
          ) : upcoming.map((i, n) => (
            <View key={i.key}>
              {n > 0 ? <Divider /> : null}
              <Row
                left={<View style={{ width: 52 }}><T v="time" color={i.kind === "event" ? t.text : t.muted}>{i.time}</T></View>}
                title={i.title} subtitle={i.sub}
                right={i.task ? <Check on={i.task.status === "done"} label={`Mark ${i.title} done`} onPress={() => toggle(i.task!)} /> : undefined}
              />
            </View>
          ))}
        </Sheet>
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
