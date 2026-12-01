import React, { useEffect, useState } from "react";
import { goBack } from "../src/ui/nav";
import { Platform, Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { parseCapture, parseStandup, standupText, nextFriday, type CapturedItem, type Standup } from "@veda/core";
import { useApp } from "../src/state/AppContext";
import { useVoice, voiceAvailableHere, voicePrivacyNote } from "../src/services/voice";
import { Banner, Button, Check, Divider, Field, IconButton, Muted, Row, Screen, Segmented, Sheet, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { VoiceFix } from "../src/ui/VoiceFix";
import { palette, radius, space, useTheme } from "../src/ui/theme";

type Mode = "capture" | "standup";
const KIND_LABEL: Record<CapturedItem["kind"], string> = { task: "Task", event: "Event", note: "Note", grocery: "To buy", baby_log: "Baby log", memory: "Remember" };

export default function Capture() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<Mode>(params.mode === "standup" ? "standup" : "capture");
  const [tx, setTx] = useState<{ provider: any; apiKey: string } | undefined>();
  useEffect(() => { app.voiceTranscribe().then(setTx); }, [app.hasKey]);
  const voice = useVoice({ lang: app.profile.language, continuous: true, transcribe: tx });
  const [spoken, setSpoken] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [items, setItems] = useState<(CapturedItem & { keep: boolean })[] | null>(null);
  const [standup, setStandup] = useState<Standup | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const canSpeak = voiceAvailableHere();

  useEffect(() => { if (voice.text) { setTyped(voice.text); setSpoken(true); } }, [voice.text]);
  const text = voice.state === "listening" ? voice.fullText : typed;

  async function process() {
    setBusy(true); setErr(null);
    try {
      const ctx = await app.jobCtx(true);
      if (mode === "standup") setStandup(await parseStandup(ctx, text));
      else setItems((await parseCapture(ctx, text, app.veda.now(), app.settings.modules)).map((i) => ({ ...i, keep: true })));
    } catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  /** Keep what was said, word for word, so it's searchable later. */
  async function keepVoiceNote() { if (spoken && typed.trim()) { await app.veda.life.addVoiceNote(typed); setSpoken(false); } }

  async function saveAsNote() {
    await app.veda.undoable("Voice note", async () => {
      if (spoken) await app.veda.life.addVoiceNote(typed); else await app.veda.addNote("Note", typed.trim());
    });
    setSpoken(false); app.noteUndoable(); app.refresh();
    setSaved("Saved to your notes."); setTyped(""); voice.reset();
  }

  async function saveItems() {
    if (!items) return;
    const v = app.veda;
    let n = 0;
    v.store.begin("Brain dump", v.now());
    try {
    await keepVoiceNote();
    const babies = await v.babies();
    for (const i of items.filter((x) => x.keep)) {
      if (i.kind === "task") await v.addTask({ title: i.title, due: i.when, priority: i.priority, category: i.category });
      else if (i.kind === "event" && i.when && i.when.length > 10) await v.addEvent({ title: i.title, start: i.when, category: i.category });
      else if (i.kind === "event") await v.addTask({ title: i.title, due: i.when, priority: i.priority, category: i.category });
      else if (i.kind === "note") await v.addNote("Brain dump", i.detail ? `${i.title}\n${i.detail}` : i.title);
      else if (i.kind === "memory") await v.remember(i.title, "user");
      else if (i.kind === "grocery") {
        const fri = nextFriday(v.today());
        const list = (await v.lists("weekly_veg")).find((l) => l.period === fri) ?? (await v.buildWeeklyVeg(fri));
        list.items.push({ name: i.title, qty: 1, unit: i.qty ?? "pc", category: "other", estPrice: 0, bought: false, reason: "you added" });
        await v.saveList(list);
      } else if (i.kind === "baby_log" && babies[0]) await v.logBaby(babies[0].id, guessBabyKind(i.title), { text: i.title }, i.when ?? undefined);
      n++;
    }
    } finally { v.store.end(); }
    app.noteUndoable();
    app.refresh();
    setSaved(`Saved ${n} item${n === 1 ? "" : "s"}.`);
    setItems(null); setTyped(""); voice.reset();
  }

  async function saveStandup() {
    if (!standup) return;
    const day = app.veda.today();
    await app.veda.undoable(`Standup ${day}`, async () => {
      await keepVoiceNote();
      await app.veda.addNote(`Standup ${day}`, standupText(standup, day, app.profile.name));
      for (const s of standup.today) await app.veda.addTask({ title: s, due: day, category: "work", source: `standup:${day}` });
    });
    app.noteUndoable();
    app.refresh();
    setSaved(`Standup saved. ${standup.today.length} item${standup.today.length === 1 ? "" : "s"} added to today.`);
  }

  const listening = voice.state === "listening";

  return (
    <Screen bottomInset={48}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T v="h1">{mode === "standup" ? "Standup" : "What's on your mind?"}</T>
        <IconButton icon="close" label="Close" onPress={() => goBack(router, "/")} />
      </View>
      <View style={{ marginVertical: space.m }}>
        <Segmented options={[{ key: "capture", label: "Brain dump" }, { key: "standup", label: "Standup" }]} value={mode} onChange={(m) => { setMode(m); setItems(null); setStandup(null); setSaved(null); }} />
      </View>
      <Muted>{mode === "standup" ? "Say what you did yesterday, what you'll do today, and anything blocking you." : "Say everything: tasks, reminders, things to buy, baby's feed. VEDA sorts it and asks before saving."}</Muted>

      {canSpeak ? (
        <View style={{ alignItems: "center", marginVertical: space.xl }}>
          <Pressable accessibilityRole="button" accessibilityLabel={listening ? "Stop listening" : "Start listening"} onPress={listening ? voice.stop : voice.start}
            style={({ pressed }) => ({ width: 112, height: 112, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: listening ? palette.chilli : pressed ? palette.haldiDeep : palette.haldi })}>
            <Ionicons name={listening ? "stop" : "mic"} size={44} color={listening ? "#fff" : palette.ink} />
          </Pressable>
          <Muted style={{ marginTop: space.s, textAlign: "center", alignSelf: "stretch" }}>{voice.state === "transcribing" ? "Turning your recording into text…" : listening ? "Listening. Take your time; tap again when you're done." : "Tap to speak"}</Muted>
          {Platform.OS === "web" ? <Muted v="tiny" style={{ marginTop: space.xs, textAlign: "center", maxWidth: 420 }}>{voicePrivacyNote()}</Muted> : null}
        </View>
      ) : (
        <Banner text={Platform.OS === "web" ? `${voicePrivacyNote()} This browser can't use that option, so type here or pick another option in Settings → Voice.` : "This phone can't recognise speech offline, so VEDA won't send your voice anywhere. Type instead, or use the keyboard's mic."} />
      )}
      {voice.state === "denied" ? <Banner tone="bad" text="Microphone access is off. Turn it on in your phone's settings for VEDA." /> : null}
      <VoiceFix voice={voice} />
      {voice.error && voice.state !== "needs_download" ? <Banner tone="bad" text={voice.error} /> : null}

      <Field multiline value={text} onChangeText={(v) => { setTyped(v); voice.setText(v); }} placeholder={mode === "standup" ? "Yesterday I finished… Today I'll… Blocked on…" : "Call the plumber tomorrow at 10, buy curd, standup moved to 10:30…"}
        style={{ minHeight: 120, textAlignVertical: "top", marginTop: space.m }} editable={!listening} />
      {err ? <Banner tone="bad" text={err} /> : null}
      {saved ? <Banner text={saved} action={<Button small kind="quiet" label="Done" onPress={() => goBack(router, "/")} />} /> : null}

      {!items && !standup && (
        <View style={{ flexDirection: "row", gap: space.s }}>
          {mode === "capture" ? <Button kind="quiet" label="Just save as a note" disabled={!text.trim() || listening} onPress={saveAsNote} /> : null}
          <Button style={{ flex: 1 }} kind="primary" label={mode === "standup" ? "Sort my standup" : "Sort this out"} busy={busy} disabled={!text.trim() || listening} onPress={process} />
        </View>
      )}

      {items && (
        <View style={{ marginTop: space.l }}>
          <T v="h2">Here's what I heard</T>
          <Muted style={{ marginBottom: space.s }}>Untick anything you don't want saved.</Muted>
          <Sheet>
            {items.length === 0 ? <Muted style={{ paddingVertical: space.m }}>Nothing to save in that. Try saying it another way.</Muted> : items.map((i, n) => (
              <View key={n}>
                {n > 0 ? <Divider /> : null}
                <Row left={<Check on={i.keep} label={`Keep ${i.title}`} onPress={() => setItems(items.map((x, k) => (k === n ? { ...x, keep: !x.keep } : x)))} />}
                  title={i.title} subtitle={[KIND_LABEL[i.kind], i.when ? i.when.replace("T", " ") : null, i.qty].filter(Boolean).join(" · ")} />
              </View>
            ))}
          </Sheet>
          <View style={{ flexDirection: "row", gap: space.s, marginTop: space.m }}>
            <Button kind="quiet" label="Edit text" onPress={() => setItems(null)} />
            <Button style={{ flex: 1 }} kind="accent" label="Save selected" disabled={!items.some((i) => i.keep)} onPress={saveItems} />
          </View>
        </View>
      )}

      {standup && (
        <View style={{ marginTop: space.l }}>
          <Sheet style={{ paddingVertical: space.m }}>
            <T>{standupText(standup, app.veda.today(), app.profile.name).replace(/\*/g, "")}</T>
          </Sheet>
          {!saved ? <Button kind="accent" label="Save and add today's items as tasks" onPress={saveStandup} style={{ marginTop: space.m }} /> : null}
          <ShareBar text={standupText(standup, app.veda.today(), app.profile.name)} subject={`Standup ${app.veda.today()}`} />
        </View>
      )}
    </Screen>
  );
}

function guessBabyKind(s: string) {
  const t = s.toLowerCase();
  if (/(nap|slept|sleep)/.test(t)) return "sleep" as const;
  if (/(diaper|nappy|poop|pee)/.test(t)) return "diaper" as const;
  if (/(new food|first time|tried)/.test(t)) return "food_intro" as const;
  return "feed" as const;
}
