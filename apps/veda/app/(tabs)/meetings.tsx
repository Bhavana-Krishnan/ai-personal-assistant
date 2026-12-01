import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import { CONSENT_LINE, captionsToText } from "@veda/core";
import { useApp, useData } from "../../src/state/AppContext";
import { useVoice, voiceAvailableHere, voicePrivacyNote } from "../../src/services/voice";
import { Banner, Button, Divider, Empty, Field, Muted, Row, Screen, Section, Sheet, T } from "../../src/ui/kit";
import { space, useTheme } from "../../src/ui/theme";
import { VoiceFix } from "../../src/ui/VoiceFix";

const STATUS: Record<string, string> = { recorded: "Recorded", transcribed: "Transcript ready", minutes_ready: "Minutes ready", shared: "Shared" };

function fmtDur(s: number) { if (s < 60) return `${Math.max(1, Math.round(s))} sec`; const m = Math.floor(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; }

export default function Meetings() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [meetings] = useData((v) => v.meetings());
  const [title, setTitle] = useState("");
  const [recording, setRecording] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tx, setTx] = useState<{ provider: any; apiKey: string } | undefined>();
  useEffect(() => { app.voiceTranscribe().then(setTx); }, [app.hasKey]);
  const voice = useVoice({ lang: app.profile.language, continuous: true, persistAudio: true, transcribe: tx });
  const canRecord = voiceAvailableHere();

  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!recording) return;
    setSeconds(0);
    const h = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(h);
  }, [recording]);

  async function startRecording() { setErr(null); await voice.start(); setRecording(true); }

  // The provider engine only has text after stop() finishes transcribing.
  const [pendingSave, setPendingSave] = useState(false);
  useEffect(() => {
    if (!pendingSave || voice.state === "transcribing") return;
    setPendingSave(false);
    finishSave();
  }, [pendingSave, voice.state]);

  async function stopRecording() {
    await voice.stop();
    setRecording(false);
    setPendingSave(true);
  }

  async function finishSave() {
    const transcript = voice.getText();
    if (!transcript) { setErr("Nothing was picked up. Check the microphone and try again."); return; }
    const m = await app.veda.createMeeting({ title: title.trim() || "Meeting", transcript, audioUri: voice.audioUri, durationS: voice.elapsedS() });
    app.refresh();
    setTitle(""); voice.reset();
    router.push({ pathname: "/meeting/[id]", params: { id: m.id } });
  }

  async function upload() {
    setErr(null);
    const r = await DocumentPicker.getDocumentAsync({ type: ["text/plain", "text/vtt", "application/x-subrip", "*/*"], copyToCacheDirectory: true });
    if (r.canceled || !r.assets?.[0]) return;
    const a = r.assets[0];
    if (!/\.(txt|vtt|srt|md)$/i.test(a.name)) { setErr("Upload a transcript file (.txt, .vtt or .srt). Audio files are transcribed in a later version."); return; }
    const raw = await (await fetch(a.uri)).text();
    const transcript = /\.(vtt|srt)$/i.test(a.name) ? captionsToText(raw) : raw;
    const m = await app.veda.createMeeting({ title: title.trim() || a.name.replace(/\.[^.]+$/, ""), transcript });
    app.refresh();
    router.push({ pathname: "/meeting/[id]", params: { id: m.id } });
  }

  async function savePaste() {
    if (!paste?.trim()) return;
    const m = await app.veda.createMeeting({ title: title.trim() || "Meeting", transcript: paste.trim() });
    setPaste(null); app.refresh();
    router.push({ pathname: "/meeting/[id]", params: { id: m.id } });
  }

  return (
    <Screen>
      <T v="h1">Meetings</T>
      <Muted>Record the room, upload a transcript, or paste one. Minutes are drafted for you to check before anyone sees them.</Muted>

      <Sheet style={{ marginTop: space.l, paddingVertical: space.l }}>
        {recording ? (
          <View style={{ gap: space.m }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.s }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.bad }} />
              <T style={{ fontWeight: "700" }}>Recording {title ? `“${title}”` : ""}</T>
            </View>
            <Muted v="tiny">{Platform.OS === "web" ? voicePrivacyNote() : "Transcribing on this phone. Audio stays here."}</Muted>
            <T v="small" numberOfLines={6}>{voice.fullText || "Listening… start talking and the words will appear here."}</T>
            {!voice.heardAny && seconds >= 8 ? <Banner tone="warn" text={Platform.OS === "web" ? "Not hearing anything yet. Check the browser allows the microphone for this site (the icon at the left of the address bar) and that the right microphone is selected. Chrome or Edge works best." : "Not hearing anything yet. Check the microphone isn't blocked, and that the phone has the offline speech pack for your language."} /> : null}
            <Muted v="tiny">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} · {voice.getText().split(/\s+/).filter(Boolean).length} words so far</Muted>
            <Button kind="danger" icon="stop" label="Stop and save" onPress={stopRecording} />
          </View>
        ) : (
          <View>
            <Field label="Meeting name" value={title} onChangeText={setTitle} placeholder="e.g. Sprint sync" />
            {canRecord ? (
              <>
                <Banner tone="warn" text={`Before you start, let everyone know. You could say: “${CONSENT_LINE}”`} />
                <Button kind="accent" icon="radio-button-on" label="Start recording" onPress={startRecording} style={{ marginTop: space.m }} />
              </>
            ) : (
              <Banner text={Platform.OS === "web" ? `${voicePrivacyNote()} This browser can't record with that option. Try Chrome or Edge, change Settings → Voice, or upload a transcript.` : "This phone can't transcribe offline, so recording is off to keep audio private. Upload or paste a transcript instead."} />
            )}
            <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
              <Button style={{ flex: 1 }} kind="quiet" icon="document-text-outline" label="Upload transcript" onPress={upload} />
              <Button style={{ flex: 1 }} kind="quiet" icon="clipboard-outline" label="Paste" onPress={() => setPaste(paste === null ? "" : null)} />
            </View>
            {paste !== null && (
              <View style={{ marginTop: space.m }}>
                <Field multiline value={paste} onChangeText={setPaste} placeholder="Paste the transcript or your notes" style={{ minHeight: 140, textAlignVertical: "top" }} />
                <Button label="Save meeting" disabled={!paste.trim()} onPress={savePaste} />
              </View>
            )}
          </View>
        )}
        <VoiceFix voice={voice} />
        {err || (voice.error && voice.state !== "needs_download") ? <Banner tone="bad" text={err ?? voice.error ?? ""} /> : null}
      </Sheet>

      <Section title="Recent">
        <Sheet>
          {!meetings?.length ? (
            <Empty icon="people-outline" title="No meetings yet" body="Your first recorded or uploaded meeting will show here." />
          ) : meetings.map((m, n) => (
            <View key={m.id}>
              {n > 0 ? <Divider /> : null}
              <Row onPress={() => router.push({ pathname: "/meeting/[id]", params: { id: m.id } })} title={m.title}
                subtitle={[m.startedAt.slice(0, 10), m.durationS ? fmtDur(m.durationS) : null, STATUS[m.status]].filter(Boolean).join(" · ")}
                right={<Muted v="tiny">{m.minutes ? `${m.minutes.actions.length} actions` : ""}</Muted>} />
            </View>
          ))}
        </Sheet>
      </Section>
    </Screen>
  );
}
