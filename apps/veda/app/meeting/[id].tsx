import React, { useEffect, useState } from "react";
import { goBack } from "../../src/ui/nav";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { makeMinutes, minutesText, type Meeting, type Minutes } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { Banner, Button, Divider, Field, IconButton, Muted, Screen, Section, Sheet, T } from "../../src/ui/kit";
import { ShareBar } from "../../src/ui/ShareBar";
import { space } from "../../src/ui/theme";

const lines = (s: string) => s.split("\n").map((x) => x.replace(/^[•\-*]\s*/, "").trim()).filter(Boolean);

export default function MeetingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const [m] = useData((v) => v.meeting(String(id)), [id]);
  const [draft, setDraft] = useState<Minutes | null>(null);
  const [attendees, setAttendees] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);

  useEffect(() => {
    if (!m) return;
    setDraft(m.minutes ?? null);
    setAttendees(m.attendees.map((a) => [a.name, a.email ?? a.phone].filter(Boolean).join(" ")).join("\n"));
  }, [m?.id, m?.minutes]);

  if (!m) return <Screen><View /></Screen>;

  const parsedAttendees = (): Meeting["attendees"] => lines(attendees).map((l) => {
    const email = /\S+@\S+/.exec(l)?.[0];
    const phone = /\+?\d[\d\s-]{8,}\d/.exec(l)?.[0]?.replace(/[\s-]/g, "");
    return { name: l.replace(email ?? "", "").replace(phone ?? "", "").trim() || email || phone || l, email, phone };
  });

  async function write() {
    setBusy(true); setErr(null);
    try {
      const att = parsedAttendees();
      await app.veda.updateMeeting(m!.id, { attendees: att });
      const minutes = await makeMinutes(await app.jobCtx(), { title: m!.title, date: m!.startedAt.slice(0, 10), attendees: att.map((a) => a.name), transcript: m!.transcript, userName: app.profile.name });
      setDraft(minutes);
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  async function save() {
    if (!draft) return;
    await app.veda.updateMeeting(m!.id, { attendees: parsedAttendees() });
    const { tasks, waiting } = await app.veda.undoable(`Minutes: ${m!.title}`, () => app.veda.saveMinutes(m!.id, draft, app.profile.name));
    app.noteUndoable(); app.refresh();
    const parts = [tasks.length ? `${tasks.length} of your action item${tasks.length > 1 ? "s" : ""} added to your tasks` : null, waiting ? `${waiting} added to Waiting on others` : null].filter(Boolean);
    setNote(parts.length ? `Saved. ${parts.join("; ")}.` : "Saved.");
  }

  async function remove() { await app.veda.deleteMeeting(m!.id); app.refresh(); goBack(router, "/meetings"); }

  const att = parsedAttendees();
  const emails = att.map((a) => a.email).filter(Boolean) as string[];

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/meetings")} />
        <View style={{ flex: 1 }}>
          <T v="h1" numberOfLines={2}>{m.title}</T>
          <Muted>{m.startedAt.replace("T", " at ")}</Muted>
        </View>
        <IconButton icon="trash-outline" label="Delete meeting" onPress={remove} />
      </View>

      <Section title="Who was there">
        <Field multiline value={attendees} onChangeText={setAttendees} placeholder={"One per line, with email or phone if you want to send them the minutes\nRavi ravi@company.com"} style={{ minHeight: 88, textAlignVertical: "top" }} />
      </Section>

      <Section title="Minutes" action={<Button small kind={draft ? "quiet" : "accent"} icon="sparkles-outline" label={draft ? "Write again" : "Write minutes"} busy={busy} disabled={!m.transcript.trim()} onPress={write} />}>
        {err ? <Banner tone="bad" text={err} /> : null}
        {!draft ? (
          <Muted>VEDA reads the transcript and drafts a summary, decisions and action items with owners. You can edit everything before sharing.</Muted>
        ) : (
          <Sheet style={{ paddingVertical: space.m }}>
            <Field label="Summary" multiline value={draft.summary} onChangeText={(summary) => setDraft({ ...draft, summary })} style={{ minHeight: 96, textAlignVertical: "top" }} />
            <Field label="Decisions (one per line)" multiline value={draft.decisions.join("\n")} onChangeText={(v) => setDraft({ ...draft, decisions: lines(v) })} style={{ minHeight: 72, textAlignVertical: "top" }} />
            <T v="small" style={{ fontWeight: "600", marginBottom: space.xs }}>Action items</T>
            {draft.actions.map((a, i) => (
              <View key={i} style={{ flexDirection: "row", gap: space.s }}>
                <View style={{ flex: 3 }}><Field value={a.task} onChangeText={(task) => setDraft({ ...draft, actions: draft.actions.map((x, k) => (k === i ? { ...x, task } : x)) })} /></View>
                <View style={{ flex: 2 }}><Field value={a.owner} placeholder="Owner" onChangeText={(owner) => setDraft({ ...draft, actions: draft.actions.map((x, k) => (k === i ? { ...x, owner } : x)) })} /></View>
              </View>
            ))}
            <Button small kind="quiet" icon="add" label="Add action" style={{ alignSelf: "flex-start", marginBottom: space.m }} onPress={() => setDraft({ ...draft, actions: [...draft.actions, { task: "", owner: "", due: null }] })} />
            <Field label="Open questions (one per line)" multiline value={draft.openQuestions.join("\n")} onChangeText={(v) => setDraft({ ...draft, openQuestions: lines(v) })} style={{ minHeight: 60, textAlignVertical: "top" }} />
            <Button kind="accent" label="Save minutes" onPress={save} />
            {note ? <Banner text={note} /> : null}
            <Divider />
            <T v="small" style={{ fontWeight: "600", marginTop: space.m }}>Send to {emails.length ? `${emails.length} attendee${emails.length > 1 ? "s" : ""}` : "people"}</T>
            <ShareBar text={minutesText({ ...m, attendees: att }, { ...draft, actions: draft.actions.filter((a) => a.task.trim()) })} subject={`Minutes: ${m.title}`} emails={emails} />
          </Sheet>
        )}
      </Section>

      <Section title="Transcript" action={<Button small kind="quiet" label={showTranscript ? "Hide" : "Show"} onPress={() => setShowTranscript(!showTranscript)} />}>
        {showTranscript ? <Sheet style={{ paddingVertical: space.m }}><T v="small">{m.transcript || "No transcript."}</T></Sheet> : <Muted>{m.transcript.split(/\s+/).filter(Boolean).length} words, stored only on this device.</Muted>}
      </Section>
    </Screen>
  );
}
