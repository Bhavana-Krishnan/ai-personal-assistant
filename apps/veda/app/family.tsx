import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { FESTIVAL_NOTE, addDays } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Banner, Button, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Section, Sheet, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { space, useTheme } from "../src/ui/theme";

const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });

export default function Family() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [data] = useData(async (v) => ({ upcoming: await v.life.upcoming(90), people: await v.life.people() }));
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [birthday, setBirthday] = useState("");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"school" | "family" | "other">("school");
  const [prep, setPrep] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  if (!data) return <Screen><View /></Screen>;

  async function prepToTasks(e: { title: string; date: string; prep: string[] }) {
    const due = addDays(e.date, -1);
    await app.veda.undoable(`Prep for ${e.title}`, async () => {
      for (const p of e.prep) await app.veda.addTask({ title: `${p} (${e.title})`, due, category: "family" });
    });
    app.noteUndoable(); app.refresh();
    setMsg(`Added ${e.prep.length} prep task${e.prep.length > 1 ? "s" : ""} for ${e.title}.`);
  }

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Family</T>
      </View>
      <Muted>Birthdays, anniversaries, school events and festivals, with reminders to prepare.</Muted>
      {msg ? <Banner text={msg} /> : null}

      <Section title="Coming up">
        <Sheet>
          {!data.upcoming.length ? <Empty icon="gift-outline" title="Nothing in the next 3 months" body="Add birthdays and school events below." /> :
            data.upcoming.slice(0, 15).map((e, n) => (
              <View key={e.id} style={{ paddingVertical: space.s }}>
                {n > 0 ? <Divider /> : null}
                <Row title={e.title} subtitle={`${fmt(e.date)} · ${e.inDays === 0 ? "today" : e.inDays === 1 ? "tomorrow" : `in ${e.inDays} days`}${e.approximate ? " · date may vary by a day" : ""}`}
                  right={e.kind === "festival" ? <IconButton icon="eye-off-outline" size={18} label={`Hide ${e.title}`} onPress={async () => { await app.veda.life.updateFamilyEvent(e.id, { hidden: true }); app.refresh(); }} /> : undefined} />
                {e.prep.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, alignItems: "center" }}>
                    <Muted v="tiny" style={{ flexShrink: 1 }}>Prepare: {e.prep.join(", ")}</Muted>
                    <Button small kind="quiet" icon="add" label="Add to tasks" onPress={() => prepToTasks(e)} />
                  </View>
                ) : null}
              </View>
            ))}
        </Sheet>
        <Muted v="tiny" style={{ marginTop: space.xs, color: t.muted }}>{FESTIVAL_NOTE}</Muted>
        {data.upcoming.length ? <ShareBar text={["*Coming up for the family*", ...data.upcoming.slice(0, 10).map((e) => `• ${fmt(e.date)}: ${e.title}`)].join("\n")} subject="Family dates" /> : null}
      </Section>

      <Section title="People">
        <Sheet>
          {!data.people.length ? <Empty icon="people-circle-outline" title="No one added" body="Add family and friends with birthdays so VEDA reminds you 3 days before." /> :
            data.people.map((p, n) => (
              <View key={p.id}>
                {n > 0 ? <Divider /> : null}
                <Row title={p.name} subtitle={[p.relation, p.birthday ? `birthday ${p.birthday.slice(-5)}` : null, p.anniversary ? `anniversary ${p.anniversary.slice(-5)}` : null].filter(Boolean).join(" · ")}
                  right={<IconButton icon="trash-outline" size={18} label={`Remove ${p.name}`} onPress={async () => { await app.veda.life.removePerson(p.id); app.refresh(); }} />} />
              </View>
            ))}
        </Sheet>
        <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
          <View style={{ flex: 2 }}><Field value={name} onChangeText={setName} placeholder="Name" /></View>
          <View style={{ flex: 2 }}><Field value={relation} onChangeText={setRelation} placeholder="Relation" /></View>
          <View style={{ flex: 2 }}><Field value={birthday} onChangeText={setBirthday} placeholder="Birthday MM-DD" /></View>
        </View>
        <Button small label="Add person" disabled={!name.trim()} style={{ alignSelf: "flex-start" }} onPress={async () => {
          await app.veda.life.addPerson({ name, relation, birthday: /^\d{2}-\d{2}$|^\d{4}-\d{2}-\d{2}$/.test(birthday) ? birthday : null });
          setName(""); setRelation(""); setBirthday(""); app.refresh();
        }} />
      </Section>

      <Section title="Add an event">
        <View style={{ flexDirection: "row", gap: space.s, marginBottom: space.m }}>
          {(["school", "family", "other"] as const).map((k) => <Chip key={k} label={k[0]!.toUpperCase() + k.slice(1)} on={kind === k} onPress={() => setKind(k)} />)}
        </View>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 3 }}><Field value={title} onChangeText={setTitle} placeholder="e.g. School annual day" /></View>
          <View style={{ flex: 2 }}><Field value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" /></View>
        </View>
        <Field value={prep} onChangeText={setPrep} placeholder="Things to prepare, separated by commas" />
        <Button small label="Add event" disabled={!title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date)} style={{ alignSelf: "flex-start" }} onPress={async () => {
          await app.veda.life.addFamilyEvent({ title, date, kind, prep: prep.split(",").map((x) => x.trim()).filter(Boolean) });
          setTitle(""); setDate(""); setPrep(""); app.refresh();
        }} />
      </Section>
    </Screen>
  );
}
