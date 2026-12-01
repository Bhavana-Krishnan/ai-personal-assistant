import React, { useState } from "react";
import { goBack } from "../src/ui/nav";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { daysUntil, draftInMyVoice } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { Banner, Button, Chip, Divider, Empty, Field, IconButton, Muted, Row, Screen, Section, Segmented, Sheet, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { space } from "../src/ui/theme";

export default function Work() {
  const router = useRouter();
  const [tab, setTab] = useState<"waiting" | "write">("waiting");
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Work</T>
      </View>
      <View style={{ marginTop: space.m }}>
        <Segmented options={[{ key: "waiting", label: "Waiting on others" }, { key: "write", label: "Write for me" }]} value={tab} onChange={setTab} />
      </View>
      {tab === "waiting" ? <Waiting /> : <WriteForMe />}
    </Screen>
  );
}

function Waiting() {
  const app = useApp();
  const today = app.veda.today();
  const [items] = useData((v) => v.life.waiting());
  const [open, setOpen] = useState<string | null>(null);
  const [person, setPerson] = useState("");
  const [item, setItem] = useState("");
  const [due, setDue] = useState("");
  return (
    <>
      <Section title="Waiting on">
        <Muted style={{ marginBottom: space.s }}>Other people's action items from your meetings land here automatically.</Muted>
        <Sheet>
          {!items?.length ? <Empty icon="hourglass-outline" title="Nothing pending" body="Add something someone owes you, like a reply, a file or a payment." /> :
            items.map((w, n) => {
              const late = w.due && daysUntil(today, w.due) < 0;
              return (
                <View key={w.id} style={{ paddingVertical: space.xs }}>
                  {n > 0 ? <Divider /> : null}
                  <Row title={`${w.person}: ${w.item}`} subtitle={[w.due ? (late ? `was due ${w.due}` : `due ${w.due}`) : null, w.lastNudged ? `nudged ${w.lastNudged}` : null, w.source?.startsWith("meeting:") ? "from a meeting" : null].filter(Boolean).join(" · ") || undefined}
                    right={<View style={{ flexDirection: "row" }}>
                      <Button small kind={late ? "accent" : "quiet"} label="Nudge" onPress={() => setOpen(open === w.id ? null : w.id)} />
                      <IconButton icon="checkmark-done-outline" label={`Received ${w.item}`} onPress={async () => { await app.veda.life.updateWaiting(w.id, { status: "done" }); app.refresh(); }} />
                    </View>} />
                  {open === w.id ? (
                    <View style={{ paddingBottom: space.m }}>
                      <T v="small">{app.veda.life.followUpText(w, app.profile.name)}</T>
                      <ShareBar text={app.veda.life.followUpText(w, app.profile.name)} subject={`Following up: ${w.item}`} emails={w.contact?.includes("@") ? [w.contact] : []} />
                      <Button small kind="quiet" label="Mark as nudged today" style={{ alignSelf: "flex-start", marginTop: space.s }} onPress={async () => { await app.veda.life.updateWaiting(w.id, { lastNudged: today }); setOpen(null); app.refresh(); }} />
                    </View>
                  ) : null}
                </View>
              );
            })}
        </Sheet>
      </Section>
      <Section title="Add">
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 2 }}><Field value={person} onChangeText={setPerson} placeholder="Who" /></View>
          <View style={{ flex: 3 }}><Field value={item} onChangeText={setItem} placeholder="What they owe you" /></View>
          <View style={{ flex: 2 }}><Field value={due} onChangeText={setDue} placeholder="By YYYY-MM-DD" /></View>
        </View>
        <Button small label="Add" disabled={!person.trim() || !item.trim()} style={{ alignSelf: "flex-start" }} onPress={async () => {
          await app.veda.life.addWaiting({ person, item, due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null }); setPerson(""); setItem(""); setDue(""); app.refresh();
        }} />
      </Section>
    </>
  );
}

function WriteForMe() {
  const app = useApp();
  const [channel, setChannel] = useState<"whatsapp" | "email" | "sms">("whatsapp");
  const [request, setRequest] = useState("");
  const [draft, setDraft] = useState<{ subject?: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sample, setSample] = useState(app.profile.writingSample ?? "");
  const [showSample, setShowSample] = useState(!app.profile.writingSample);

  async function write() {
    setBusy(true); setErr(null);
    try { setDraft(await draftInMyVoice(await app.jobCtx(), { request, sample: app.profile.writingSample, name: app.profile.name, channel })); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <Section title="How you write" action={<Button small kind="quiet" label={showSample ? "Hide" : "Edit"} onPress={() => setShowSample(!showSample)} />}>
        {showSample ? (
          <>
            <Muted style={{ marginBottom: space.s }}>Paste 3 to 5 messages or emails you've sent. VEDA copies your tone, greetings and sign-off. They stay on this device and go to your AI provider only when you ask for a draft.</Muted>
            <Field multiline value={sample} onChangeText={setSample} placeholder={"Hi Ravi, thanks for the quick turnaround…\n\nHey! Running 10 mins late, start without me 🙏"} style={{ minHeight: 120, textAlignVertical: "top" }} />
            <Button small label="Save my style" style={{ alignSelf: "flex-start" }} onPress={async () => { await app.updateProfile({ writingSample: sample.trim() }); setShowSample(false); }} />
          </>
        ) : <Muted>{app.profile.writingSample ? "Drafts will match your saved style." : "No style saved yet; drafts will be warm and brief."}</Muted>}
      </Section>
      <Section title="What should it say?">
        <View style={{ flexDirection: "row", gap: space.s, marginBottom: space.m }}>
          <Chip label="WhatsApp" on={channel === "whatsapp"} onPress={() => setChannel("whatsapp")} />
          <Chip label="Email" on={channel === "email"} onPress={() => setChannel("email")} />
          <Chip label="SMS" on={channel === "sms"} onPress={() => setChannel("sms")} />
        </View>
        <Field multiline value={request} onChangeText={setRequest} placeholder="e.g. Tell my manager I'll be on leave Friday for my baby's vaccination; I'll finish the report by Thursday" style={{ minHeight: 90, textAlignVertical: "top" }} />
        <Button kind="accent" label="Draft it" busy={busy} disabled={!request.trim()} onPress={write} />
        {err ? <Banner tone="bad" text={err} /> : null}
        {draft ? (
          <Sheet style={{ marginTop: space.m, paddingVertical: space.m }}>
            {draft.subject ? <Field label="Subject" value={draft.subject} onChangeText={(subject) => setDraft({ ...draft, subject })} /> : null}
            <Field multiline value={draft.text} onChangeText={(text) => setDraft({ ...draft, text })} style={{ minHeight: 120, textAlignVertical: "top" }} />
            <ShareBar text={draft.text} subject={draft.subject} />
          </Sheet>
        ) : null}
      </Section>
    </>
  );
}
