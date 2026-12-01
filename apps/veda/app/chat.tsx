import React, { useEffect, useRef, useState } from "react";
import { goBack } from "../src/ui/nav";
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ToolDraft } from "@veda/core";
import { useApp } from "../src/state/AppContext";
import { Banner, Button, IconButton, Muted, T } from "../src/ui/kit";
import { ShareBar } from "../src/ui/ShareBar";
import { UndoBar } from "../src/ui/UndoBar";
import { VoiceFix } from "../src/ui/VoiceFix";
import { useVoice, voiceAvailableHere, voicePrivacyNote } from "../src/services/voice";
import { speak, stopSpeaking } from "../src/services/speech";
import { radius, space, useTheme } from "../src/ui/theme";

type Msg = { id: string; role: "user" | "assistant"; text: string; drafts?: ToolDraft[] };

const STARTERS = ["What's left for today?", "What did I say about school fees?", "Electricity bill of ₹1,800 is due on the 5th every month", "What can I cook with what's at home?", "Lakshmi didn't come today", "Amma's birthday is on 3 December"];

export default function Chat() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<FlatList<Msg>>(null);
  const [talk, setTalk] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [tx, setTx] = useState<{ provider: any; apiKey: string } | undefined>();
  useEffect(() => { app.voiceTranscribe().then(setTx); }, [app.hasKey]);
  const voice = useVoice({ lang: app.profile.language, pauseMs: 2500, transcribe: tx });
  const talkRef = useRef(false);
  talkRef.current = talk;
  const canTalk = voiceAvailableHere();
  const params = useLocalSearchParams<{ q?: string; talk?: string }>();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    if (params.q) send(String(params.q));
    else if (params.talk && canTalk) startTalk();
  }, []);

  // Conversation mode: when you stop speaking, send it; read the reply aloud; listen again.
  const lastSent = useRef("");
  useEffect(() => {
    if (!talk || voice.state !== "idle" || busy) return;
    const said = voice.text.trim();
    if (said && said !== lastSent.current) { lastSent.current = said; voice.reset(); send(said); }
  }, [talk, voice.state, voice.text, busy]);

  function startTalk() { stopSpeaking(); setTalk(true); lastSent.current = ""; voice.start(); }
  function endTalk() { setTalk(false); voice.stop(); stopSpeaking(); setSpeaking(false); }

  async function send(v = text) {
    const q = v.trim();
    if (!q || busy) return;
    setText("");
    setMsgs((m) => [...m, { id: `u${Date.now()}`, role: "user", text: q }]);
    setBusy(true);
    try {
      const r = await app.chat(q);
      setMsgs((m) => [...m, { id: `a${Date.now()}`, role: "assistant", text: r.reply, drafts: r.drafts }]);
      if (talkRef.current) {
        if (app.settings.speakReplies !== false) {
          setSpeaking(true);
          speak(r.reply, app.profile.language, () => { setSpeaking(false); if (talkRef.current) voice.start(); });
        } else voice.start();
      }
    } catch (e: any) {
      setMsgs((m) => [...m, { id: `e${Date.now()}`, role: "assistant", text: e?.message ?? String(e) }]);
    } finally { setBusy(false); setTimeout(() => list.current?.scrollToEnd({ animated: true }), 50); }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space.s }}>
          <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/")} />
          <T v="h2" style={{ flex: 1 }}>Ask VEDA</T>
          <IconButton icon="trash-outline" label="Clear conversation" onPress={() => { app.clearChat(); setMsgs([]); }} />
        </View>
        {!app.hasKey ? <View style={{ paddingHorizontal: space.l }}><Banner tone="warn" text="Add your AI key in Settings to chat." /></View> : null}
        <FlatList
          ref={list} data={msgs} keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: space.l, gap: space.m, maxWidth: 760, width: "100%", alignSelf: "center" }}
          ListEmptyComponent={
            <View style={{ gap: space.s }}>
              <Muted>Try one of these:</Muted>
              {STARTERS.map((s) => <Button key={s} kind="quiet" label={s} onPress={() => send(s)} style={{ alignSelf: "flex-start" }} />)}
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ alignSelf: item.role === "user" ? "flex-end" : "flex-start", maxWidth: "88%", backgroundColor: item.role === "user" ? t.primary : t.surface, borderRadius: radius.sheet, padding: space.m }}>
              <T color={item.role === "user" ? t.onPrimary : t.text}>{item.text}</T>
              {item.drafts?.map((d, i) => (
                <View key={i} style={{ marginTop: space.m, borderTopWidth: 1, borderTopColor: t.line, paddingTop: space.m }}>
                  <Muted v="tiny">Ready for you to send</Muted>
                  <T v="small">{d.text.replace(/\*/g, "")}</T>
                  <ShareBar text={d.text} subject={d.subject} emails={d.to.filter((x) => x.includes("@"))} />
                </View>
              ))}
            </View>
          )}
          ListFooterComponent={busy ? <Muted>VEDA is working on it…</Muted> : null}
        />
        {talk ? (
          <View style={{ padding: space.m, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.surface, alignItems: "center", gap: space.s }}>
            <T style={{ fontWeight: "700" }}>{speaking ? "VEDA is speaking…" : busy ? "Thinking…" : voice.state === "transcribing" ? "Turning that into text…" : voice.state === "listening" ? "Listening… pause when you're done" : "Tap the mic to talk"}</T>
            {voice.fullText ? <Muted numberOfLines={2}>{voice.fullText}</Muted> : null}
            <VoiceFix voice={voice} />
            {voice.error && voice.state !== "needs_download" ? <Banner tone="bad" text={voice.error} /> : null}
            <View style={{ flexDirection: "row", gap: space.s }}>
              {voice.state === "listening" ? <Button kind="accent" icon="send" label="Done talking" onPress={() => voice.stop()} /> : <Button kind="accent" icon="mic" label="Talk" disabled={busy || speaking} onPress={() => { stopSpeaking(); voice.start(); }} />}
              <Button kind="quiet" icon="close" label="End conversation" onPress={endTalk} />
            </View>
            {Platform.OS === "web" ? <Muted v="tiny" style={{ textAlign: "center" }}>{voicePrivacyNote()}</Muted> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: "row", gap: space.s, padding: space.m, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.surface }}>
          <TextInput value={text} onChangeText={setText} placeholder="Ask or tell VEDA anything" placeholderTextColor={t.muted} onSubmitEditing={() => send()} returnKeyType="send"
            style={{ flex: 1, minHeight: 48, borderRadius: radius.pill, backgroundColor: t.bg, color: t.text, paddingHorizontal: space.l, fontSize: 16 }} />
          <IconButton icon="mic-outline" label="Talk to VEDA" onPress={canTalk ? startTalk : () => router.push("/capture")} />
          <Button label="Send" busy={busy} disabled={!text.trim()} onPress={() => send()} />
        </View>
        <UndoBar bottom={90} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
