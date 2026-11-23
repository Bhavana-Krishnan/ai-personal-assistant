import React, { useState } from "react";
import { View } from "react-native";
import { ageInMonths, foodIdeas, nextStep, summariseDay, templateFor, type BabyLog } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { Banner, Button, Check, Chip, Divider, Empty, Field, Muted, Row, Screen, Section, Sheet, T } from "../../src/ui/kit";
import { ShareBar } from "../../src/ui/ShareBar";
import { space, useTheme } from "../../src/ui/theme";

function ageLabel(months: number) { return months < 24 ? `${months} month${months === 1 ? "" : "s"}` : `${Math.floor(months / 12)} years`; }

export default function BabyScreen() {
  const app = useApp();
  const t = useTheme();
  const day = app.veda.today();
  const [data] = useData(async (v) => {
    const baby = (await v.babies())[0];
    if (!baby) return { baby: null as null };
    const [routine, logs, vaccines] = await Promise.all([v.routine(baby.id), v.babyLogs(baby.id, day), v.vaccines(baby.id)]);
    return { baby, routine, logs, vaccines };
  });
  const [name, setName] = useState("");
  const [dob, setDob] = useState("");
  const [food, setFood] = useState("");
  const [vName, setVName] = useState("");
  const [vDue, setVDue] = useState("");
  const [planning, setPlanning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (!data) return <Screen><View /></Screen>;

  if (!data.baby) {
    return (
      <Screen>
        <T v="h1">Baby</T>
        <Muted>Add your baby to get a daily routine, quick logs and meal ideas.</Muted>
        <Sheet style={{ marginTop: space.l, paddingVertical: space.l }}>
          <Field label="Name" value={name} onChangeText={setName} />
          <Field label="Date of birth" value={dob} onChangeText={setDob} placeholder="2026-05-10" hint="YYYY-MM-DD" />
          <Button kind="accent" label="Add baby" disabled={!name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(dob)} onPress={async () => { await app.veda.saveBaby({ name: name.trim(), dob, feeding: "mixed", allergies: [] }); app.refresh(); }} />
        </Sheet>
      </Screen>
    );
  }

  const { baby, routine, logs, vaccines } = data;
  const months = ageInMonths(baby.dob, day);
  const now = app.veda.now().slice(11, 16);
  const next = nextStep(routine, now);
  const sum = summariseDay(logs, day);
  const openSleep = logs.find((l: BabyLog) => l.kind === "sleep" && !l.end);
  const ideas = foodIdeas(months);

  const log = async (kind: BabyLog["kind"], detail: Record<string, unknown> = {}) => { await app.veda.logBaby(baby.id, kind, detail); app.refresh(); };

  const dayText = [
    `*${baby.name} today (${day})*`,
    `Feeds: ${sum.feeds}${sum.lastFeed ? `, last at ${sum.lastFeed.slice(11, 16)}` : ""}`,
    `Sleep: ${Math.floor(sum.sleepMin / 60)} h ${sum.sleepMin % 60} min`,
    `Diapers: ${sum.diapers}`,
    sum.newFoods.length ? `New foods: ${sum.newFoods.join(", ")}` : "",
    next ? `Next: ${next.activity} at ${next.time}` : "",
  ].filter(Boolean).join("\n");

  async function planMeals() {
    setPlanning(true); setMsg(null);
    try {
      const r = await app.chat(`Plan ${baby.name}'s meals for the next 7 days starting ${day}: age ${months} months, allergies ${baby.allergies.join(", ") || "none known"}. Use baby_food_ideas, introduce at most one new food every 3 days, and save each meal with save_meal (who = baby). Then tell me in two lines what you planned.`);
      setMsg(r.reply);
    } catch (e: any) { setMsg(e?.message ?? String(e)); }
    finally { setPlanning(false); }
  }

  return (
    <Screen>
      <T v="h1">{baby.name}</T>
      <Muted>{ageLabel(months)} · {templateFor(months).label} routine</Muted>

      <Sheet style={{ marginTop: space.l, paddingVertical: space.m }}>
        <Muted v="tiny">Next</Muted>
        <T v="h2">{next ? `${next.time}  ${next.activity}` : "Routine done for today"}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.m }}>
          <Button small icon="water-outline" label="Feed" onPress={() => log("feed")} />
          {openSleep
            ? <Button small kind="accent" icon="sunny-outline" label="Woke up" onPress={async () => { await app.veda.endSleep(openSleep.id); app.refresh(); }} />
            : <Button small kind="quiet" icon="moon-outline" label="Asleep" onPress={() => log("sleep")} />}
          <Button small kind="quiet" icon="refresh-outline" label="Diaper" onPress={() => log("diaper")} />
          <Button small kind="quiet" icon="time-outline" label="Running 15 min late" onPress={async () => { await app.veda.shiftRoutine(baby.id, now, 15); app.refresh(); }} />
        </View>
      </Sheet>

      <Section title="Today">
        <View style={{ flexDirection: "row", gap: space.m }}>
          {[["Feeds", String(sum.feeds)], ["Sleep", `${Math.floor(sum.sleepMin / 60)}h ${sum.sleepMin % 60}m`], ["Diapers", String(sum.diapers)]].map(([k, v]) => (
            <Sheet key={k} style={{ flex: 1, paddingVertical: space.m }}><Muted v="tiny">{k}</Muted><T v="h2">{v}</T></Sheet>
          ))}
        </View>
        <ShareBar text={dayText} subject={`${baby.name} today`} />
      </Section>

      <Section title="Routine">
        <Sheet>
          {routine.map((s, n) => (
            <View key={s.id}>
              {n > 0 ? <Divider /> : null}
              <Row left={<View style={{ width: 52 }}><T v="time" color={s.time < now ? t.muted : t.text}>{s.time}</T></View>} title={s.activity} subtitle={`${s.durationMin} min`} done={s.time < now && s !== next} />
            </View>
          ))}
        </Sheet>
        <Button small kind="quiet" label="Reset to age-based routine" style={{ alignSelf: "flex-start", marginTop: space.s }} onPress={async () => { await app.veda.resetRoutine(baby.id, app.profile.wakeTime); app.refresh(); }} />
      </Section>

      {months >= 6 && (
        <Section title="Food" action={<Button small kind="quiet" icon="sparkles-outline" label="Plan the week" busy={planning} onPress={planMeals} />}>
          {msg ? <Banner text={msg} /> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.s }}>
            {ideas.map((i) => <Chip key={i} label={i} onPress={() => setFood(i)} />)}
          </View>
          <View style={{ flexDirection: "row", gap: space.s, alignItems: "flex-start", marginTop: space.m }}>
            <View style={{ flex: 1 }}><Field value={food} onChangeText={setFood} placeholder="New food tried today" /></View>
            <Button label="Log" disabled={!food.trim()} onPress={async () => { await log("food_intro", { food: food.trim() }); setFood(""); }} />
          </View>
          <Muted v="tiny">Try one new food at a time and watch for 3 days.</Muted>
        </Section>
      )}

      <Section title="Vaccines and check-ups">
        <Sheet>
          {vaccines.length === 0 ? <Empty icon="medkit-outline" title="No dates added" body="Copy the dates from your baby's vaccination card. VEDA reminds you 2 days before and on the day." /> :
            vaccines.map((v, n) => (
              <View key={v.id}>
                {n > 0 ? <Divider /> : null}
                <Row left={<Check on={!!v.doneAt} label={`Mark ${v.name} done`} onPress={async () => { await app.veda.markVaccine(v.id); app.refresh(); }} />}
                  title={v.name} subtitle={v.doneAt ? `Done ${v.doneAt}` : `Due ${v.due}`} done={!!v.doneAt} />
              </View>
            ))}
        </Sheet>
        <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
          <View style={{ flex: 3 }}><Field value={vName} onChangeText={setVName} placeholder="Name, e.g. 9-month check-up" /></View>
          <View style={{ flex: 2 }}><Field value={vDue} onChangeText={setVDue} placeholder="YYYY-MM-DD" /></View>
        </View>
        <Button small kind="quiet" icon="add" label="Add date" style={{ alignSelf: "flex-start" }} disabled={!vName.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(vDue)}
          onPress={async () => { await app.veda.addVaccine(baby.id, vName.trim(), vDue); setVName(""); setVDue(""); app.refresh(); }} />
      </Section>

      <Muted v="tiny" style={{ marginTop: space.xl }}>For tracking, not medical advice. If your baby seems unwell, call your paediatrician. In an emergency call 112.</Muted>
    </Screen>
  );
}
