import React, { useEffect, useState } from "react";
import { goBack } from "../src/ui/nav";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import { addDays, habitStreak, newId, toMinutes, weeklyReflection, type FocusBlock } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { useVoice, voiceAvailableHere, voicePrivacyNote } from "../src/services/voice";
import { Banner, Button, Check, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Section, Sheet, T } from "../src/ui/kit";
import { space, useTheme } from "../src/ui/theme";
import { VoiceFix } from "../src/ui/VoiceFix";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Growth() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const today = app.veda.today();
  const [data] = useData(async (v) => ({ habits: await v.life.habits(), goals: (await v.life.goals()).filter((g) => g.status === "active"), journal: (await v.life.notesByTopic("Journal")).slice(0, 10) }));
  const [habit, setHabit] = useState("");
  const [habitKind, setHabitKind] = useState<"build" | "me_time">("build");
  const [perWeek, setPerWeek] = useState("5");
  const [remindAt, setRemindAt] = useState("");
  const [goal, setGoal] = useState("");
  const [steps, setSteps] = useState("");
  const [entry, setEntry] = useState("");
  const [reflection, setReflection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tx, setTx] = useState<{ provider: any; apiKey: string } | undefined>();
  useEffect(() => { app.voiceTranscribe().then(setTx); }, [app.hasKey]);
  const voice = useVoice({ lang: app.profile.language, continuous: true, transcribe: tx });
  useEffect(() => { if (voice.text) setEntry(voice.text); }, [voice.text]);

  if (!data) return <Screen><View /></Screen>;

  async function reflect() {
    setBusy(true); setErr(null);
    try {
      const weekAgo = addDays(today, -7);
      const done = (await app.veda.tasks({ status: "done" })).filter((x) => (x.completedAt ?? "") >= weekAgo).map((x) => x.title);
      const open = (await app.veda.tasks()).slice(0, 10).map((x) => x.title);
      const habits = data!.habits.map((h) => { const s = habitStreak(h, today); return `${h.title}: ${s.thisWeek}/${h.timesPerWeek} this week`; });
      const meTime = (app.profile.focusBlocks ?? []).filter((b) => b.kind === "me_time").reduce((s, b) => s + b.days.length * (toMinutes(b.end) - toMinutes(b.start)), 0) / 60;
      const journal = (await app.veda.life.notesByTopic("Journal")).filter((n) => n.created >= weekAgo).map((n) => n.body);
      const text = await weeklyReflection(await app.jobCtx(), { name: app.profile.name, done, open, habits, journal, meTimeHours: Math.round(meTime) });
      setReflection(text);
      await app.veda.addNote(`Weekly reflection ${today}`, text);
      app.refresh();
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">For you</T>
      </View>
      <Muted>Small habits, time that's yours, and goals broken into steps that fit your day.</Muted>

      <Section title="Habits this week">
        <Sheet>
          {!data.habits.length ? <Empty icon="leaf-outline" title="No habits yet" body="Start with one small thing, like a 15-minute walk or reading before bed." /> :
            data.habits.map((h, n) => {
              const s = habitStreak(h, today);
              return (
                <View key={h.id}>
                  {n > 0 ? <Divider /> : null}
                  <Row left={<Check on={s.doneToday} label={`Done ${h.title} today`} onPress={async () => { await app.veda.life.toggleHabit(h.id); app.refresh(); }} />}
                    title={h.title} subtitle={`${s.thisWeek} of ${h.timesPerWeek} this week${s.streakDays > 1 ? ` · ${s.streakDays}-day streak` : ""}${h.kind === "me_time" ? " · me-time" : ""}${h.remindAt ? ` · reminder ${h.remindAt}` : ""}`}
                    right={<IconButton icon="archive-outline" size={18} label={`Stop ${h.title}`} onPress={async () => { await app.veda.life.archiveHabit(h.id); app.refresh(); }} />} />
                </View>
              );
            })}
        </Sheet>
        <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
          <Chip label="Habit" on={habitKind === "build"} onPress={() => setHabitKind("build")} />
          <Chip label="Me-time" on={habitKind === "me_time"} onPress={() => setHabitKind("me_time")} />
        </View>
        <View style={{ flexDirection: "row", gap: space.s, marginTop: space.s }}>
          <View style={{ flex: 3 }}><Field value={habit} onChangeText={setHabit} placeholder={habitKind === "me_time" ? "e.g. Coffee alone, no phone" : "e.g. 15-minute walk"} /></View>
          <View style={{ flex: 1 }}><Field value={perWeek} onChangeText={setPerWeek} keyboardType="number-pad" placeholder="Days/wk" /></View>
          <View style={{ flex: 1 }}><Field value={remindAt} onChangeText={setRemindAt} placeholder="HH:MM" /></View>
        </View>
        <Button small label="Add" disabled={!habit.trim()} style={{ alignSelf: "flex-start" }} onPress={async () => {
          await app.veda.life.addHabit({ title: habit, kind: habitKind, timesPerWeek: Number(perWeek) || 5, remindAt: /^\d{2}:\d{2}$/.test(remindAt) ? remindAt : null });
          setHabit(""); setRemindAt(""); app.refresh();
        }} />
      </Section>

      <FocusBlocks />

      <Section title="Goals">
        <Sheet>
          {!data.goals.length ? <Empty icon="flag-outline" title="No goals yet" body="A goal gets split into small steps that land in your tasks." /> :
            data.goals.map((g, n) => (
              <View key={g.id} style={{ paddingVertical: space.s }}>
                {n > 0 ? <Divider /> : null}
                <T style={{ fontWeight: "700", marginTop: n > 0 ? space.s : 0 }}>{g.title}</T>
                <Muted v="tiny">{g.steps.filter((s) => s.done).length} of {g.steps.length} steps done{g.targetDate ? ` · by ${g.targetDate}` : ""}</Muted>
                {g.steps.map((s, i) => <T key={i} v="small" color={s.done ? t.muted : t.text} style={s.done ? { textDecorationLine: "line-through" } : undefined}>• {s.title}</T>)}
                {g.steps.length && g.steps.every((s) => s.done) ? <Button small kind="accent" label="Mark goal done" style={{ alignSelf: "flex-start", marginTop: space.s }} onPress={async () => { await app.veda.life.updateGoal(g.id, { status: "done" }); app.refresh(); }} /> : null}
              </View>
            ))}
        </Sheet>
        <Field value={goal} onChangeText={setGoal} placeholder="Goal, e.g. Finish the LangGraph course" style={{ marginTop: space.m }} />
        <Field value={steps} onChangeText={setSteps} placeholder="Steps, separated by commas (or ask VEDA to break it down)" />
        <View style={{ flexDirection: "row", gap: space.s }}>
          <Button small label="Add goal" disabled={!goal.trim() || !steps.trim()} onPress={async () => {
            await app.veda.undoable(`Goal: ${goal}`, () => app.veda.life.addGoal({ title: goal, steps: steps.split(",").map((x) => x.trim()).filter(Boolean) }));
            app.noteUndoable(); setGoal(""); setSteps(""); app.refresh();
          }} />
          <Button small kind="quiet" icon="sparkles-outline" label="Ask VEDA to plan it" disabled={!goal.trim()} onPress={() => router.push({ pathname: "/chat", params: { q: `Help me reach this goal: ${goal}. Break it into 3-5 small steps that fit a busy parent's week and save it with add_goal.` } })} />
        </View>
      </Section>

      <Section title="Journal">
        <Field multiline value={voice.state === "listening" ? voice.fullText : entry} onChangeText={setEntry} placeholder="How did today go? What drained you, what helped?" style={{ minHeight: 100, textAlignVertical: "top" }} />
        <View style={{ flexDirection: "row", gap: space.s }}>
          {voiceAvailableHere() ? <Button small kind="quiet" icon={voice.state === "listening" ? "stop" : "mic"} label={voice.state === "listening" ? "Stop" : "Speak"} onPress={voice.state === "listening" ? voice.stop : voice.start} /> : null}
          <Button small label="Save entry" disabled={!entry.trim()} onPress={async () => { await app.veda.life.addJournal(entry, voice.text ? "voice" : "typed"); setEntry(""); voice.reset(); app.refresh(); }} />
        </View>
        <VoiceFix voice={voice} />
        {Platform.OS === "web" && voiceAvailableHere() ? <Muted v="tiny" style={{ marginTop: space.xs }}>{voicePrivacyNote()}</Muted> : null}
        {data.journal.length ? (
          <Sheet style={{ marginTop: space.m }}>
            {data.journal.map((j, n) => (
              <View key={j.id} style={{ paddingVertical: space.s }}>
                {n > 0 ? <Divider /> : null}
                <Muted v="tiny">{j.created.replace("T", " ")}</Muted>
                <T v="small">{j.body}</T>
              </View>
            ))}
          </Sheet>
        ) : null}
      </Section>

      <Section title="Weekly reflection" action={<Button small kind="quiet" icon="sparkles-outline" label="Reflect on this week" busy={busy} onPress={reflect} />}>
        {err ? <Banner tone="bad" text={err} /> : null}
        {reflection ? <Sheet style={{ paddingVertical: space.m }}><T>{reflection}</T></Sheet> : <Muted>VEDA looks at what you finished, your habits, your me-time and your journal, and suggests three small things for next week.</Muted>}
      </Section>
    </Screen>
  );
}

/** Focus and me-time blocks the planner keeps free. */
function FocusBlocks() {
  const app = useApp();
  const blocks = app.profile.focusBlocks ?? [];
  const [label, setLabel] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [kind, setKind] = useState<FocusBlock["kind"]>("focus");
  const save = (next: FocusBlock[]) => app.updateProfile({ focusBlocks: next });
  return (
    <Section title="Protected time">
      <Muted style={{ marginBottom: space.s }}>"Plan my day" never puts anything inside these blocks.</Muted>
      <Sheet>
        {!blocks.length ? <Empty icon="shield-checkmark-outline" title="No protected time yet" body="Add a focus block for deep work, or me-time that's only yours." /> :
          blocks.map((b, n) => (
            <View key={b.id}>
              {n > 0 ? <Divider /> : null}
              <Row title={`${b.label} · ${b.start}–${b.end}`} subtitle={`${b.kind === "me_time" ? "Me-time" : "Focus"} · ${b.days.map((d) => DAYS[d]).join(", ")}`}
                right={<IconButton icon="trash-outline" size={18} label={`Remove ${b.label}`} onPress={() => save(blocks.filter((x) => x.id !== b.id))} />} />
            </View>
          ))}
      </Sheet>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
        <Chip label="Focus" on={kind === "focus"} onPress={() => setKind("focus")} />
        <Chip label="Me-time" on={kind === "me_time"} onPress={() => setKind("me_time")} />
      </View>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.s }}>
        <View style={{ flex: 2 }}><Field value={label} onChangeText={setLabel} placeholder={kind === "focus" ? "Deep work" : "My hour"} /></View>
        <View style={{ flex: 1 }}><Field value={start} onChangeText={setStart} placeholder="Start HH:MM" /></View>
        <View style={{ flex: 1 }}><Field value={end} onChangeText={setEnd} placeholder="End HH:MM" /></View>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: space.m }}>
        {DAYS.map((d, i) => <Chip key={d} label={d} on={days.includes(i)} onPress={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())} />)}
      </View>
      <Button small label="Add block" style={{ alignSelf: "flex-start" }} disabled={!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end) || start >= end || !days.length}
        onPress={async () => { await save([...blocks, { id: newId("fb_"), label: label.trim() || (kind === "focus" ? "Focus" : "Me-time"), start, end, days, kind }]); setLabel(""); setStart(""); setEnd(""); }} />
    </Section>
  );
}
