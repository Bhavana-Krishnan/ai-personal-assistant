// Speech to text, on the device only. If the device cannot recognise speech
// offline we say so instead of silently falling back to a cloud service.
// Browsers' built-in recognition (Chrome) sends audio to Google, so on web we
// do not use it: users type, paste or upload a transcript instead (Whisper in
// the browser is planned for P2).
import { Platform } from "react-native";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { useCallback, useRef, useState } from "react";
import type { Lang, VoiceEngine } from "@veda/core";

export type VoiceState = "idle" | "listening" | "transcribing" | "unsupported" | "denied" | "error";

/** Phones always use on-device recognition; the engine setting only matters on web. */
export function setWebVoiceEngine(_e: VoiceEngine) { /* no-op on phones */ }
export function webVoiceEngine(): VoiceEngine { return "chrome"; }
export function voicePrivacyNote(_e?: VoiceEngine): string { return "Voice is turned into text on this phone. Audio isn't sent anywhere."; }

export function voiceAvailableHere(_e?: VoiceEngine): boolean {
  if (Platform.OS === "web") return false;
  try { return ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(); } catch { return false; }
}

export interface UseVoiceOpts {
  lang: Lang;
  continuous?: boolean;       // meetings: keep going until stopped
  persistAudio?: boolean;     // meetings: also keep the audio file on the device
  transcribe?: unknown;       // web only
}

/** Hook wrapping on-device recognition. `text` is the full transcript so far. */
export function useVoice({ lang, continuous = false, persistAudio = false }: UseVoiceOpts) {
  const [state, setState] = useState<VoiceState>("idle");
  const [text, setText] = useState("");
  const [partial, setPartial] = useState("");
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finals = useRef<string[]>([]);
  const partialRef = useRef("");
  const [heardAny, setHeardAny] = useState(false);
  const startedAt = useRef<number>(0);

  useSpeechRecognitionEvent("result", (e: any) => {
    const t = e.results?.[0]?.transcript ?? "";
    if (t) setHeardAny(true);
    if (e.isFinal) { finals.current.push(t); setText(finals.current.join(" ").trim()); setPartial(""); partialRef.current = ""; }
    else { setPartial(t); partialRef.current = t; }
  });
  useSpeechRecognitionEvent("end", () => setState((s) => (s === "listening" ? "idle" : s)));
  useSpeechRecognitionEvent("audioend", (e: any) => { if (e?.uri) setAudioUri(e.uri); });
  useSpeechRecognitionEvent("error", (e: any) => {
    if (e?.error === "no-speech") { setState("idle"); return; }
    setError(e?.message ?? String(e?.error ?? "Speech recognition stopped"));
    setState("error");
  });

  const start = useCallback(async () => {
    setError(null);
    if (!voiceAvailableHere()) { setState("unsupported"); return; }
    const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!perm.granted) { setState("denied"); return; }
    finals.current = []; setText(""); setPartial(""); setAudioUri(null);
    startedAt.current = Date.now();
    ExpoSpeechRecognitionModule.start({
      lang,
      interimResults: true,
      continuous,
      requiresOnDeviceRecognition: true,
      addsPunctuation: true,
      ...(persistAudio ? { recordingOptions: { persist: true } } : {}),
    } as any);
    setState("listening");
  }, [lang, continuous, persistAudio]);

  const stop = useCallback(async () => {
    try { ExpoSpeechRecognitionModule.stop(); } catch { /* already stopped */ }
    await new Promise((r) => setTimeout(r, 800)); // let the last result arrive
    setState("idle");
  }, []);
  const reset = useCallback(() => { finals.current = []; partialRef.current = ""; setText(""); setPartial(""); setAudioUri(null); setHeardAny(false); }, []);
  const getText = useCallback(() => [...finals.current, partialRef.current].join(" ").replace(/\s+/g, " ").trim(), []);
  const elapsedS = () => (startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0);

  return { state, text, partial, fullText: [text, partial].filter(Boolean).join(" "), audioUri, error, start, stop, reset, setText, elapsedS, getText, heardAny };
}
