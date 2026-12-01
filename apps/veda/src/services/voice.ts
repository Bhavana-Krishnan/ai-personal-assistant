// Speech to text, on the device only. If the device cannot recognise speech
// offline we say so instead of silently falling back to a cloud service.
// Browsers' built-in recognition (Chrome) sends audio to Google, so on web we
// do not use it: users type, paste or upload a transcript instead (Whisper in
// the browser is planned for P2).
import { Platform } from "react-native";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { useCallback, useRef, useState } from "react";
import type { Lang, VoiceEngine } from "@veda/core";

let allowOnline = false;
/** Set from Settings → Voice: use the phone's online speech service if offline isn't possible. */
export function setPhoneOnlineVoice(on: boolean) { allowOnline = on; }

export type VoiceState = "idle" | "listening" | "transcribing" | "unsupported" | "denied" | "error" | "needs_download";

/** Phones always use on-device recognition; the engine setting only matters on web. */
export function setWebVoiceEngine(_e: VoiceEngine) { /* no-op on phones */ }
export function webVoiceEngine(): VoiceEngine { return "chrome"; }
export function voicePrivacyNote(_e?: VoiceEngine): string { return "Voice is turned into text on this phone. Audio isn't sent anywhere."; }

export function voiceAvailableHere(_e?: VoiceEngine): boolean {
  if (Platform.OS === "web") return false;
  if (allowOnline) return true;
  // Some phones report false until the offline pack is downloaded; let them try,
  // and offer the download if recognition says the pack is missing.
  try { return ExpoSpeechRecognitionModule.supportsOnDeviceRecognition() || ExpoSpeechRecognitionModule.isRecognitionAvailable(); } catch { return false; }
}

const isHarmless = (e: any) => /^(client|busy|no-speech|aborted|speech-timeout)$/i.test(String(e?.error ?? "")) || /client side error|no match|busy/i.test(String(e?.message ?? ""));
const isMissingPack = (e: any) => /not yet downloaded|download|language-not-supported|offline/i.test(`${e?.error ?? ""} ${e?.message ?? ""}`);

export interface UseVoiceOpts {
  lang: Lang;
  continuous?: boolean;       // meetings: keep going until stopped
  persistAudio?: boolean;     // meetings: also keep the audio file on the device
  /** Talk mode: how long a pause ends your turn. Ignored when continuous. */
  pauseMs?: number;
  transcribe?: unknown;       // web only
}

/** Hook wrapping on-device recognition. `text` is the full transcript so far. */
export function useVoice({ lang, continuous = false, persistAudio = false, pauseMs = 2500 }: UseVoiceOpts) {
  const wantOn = useRef(false);
  const [state, setState] = useState<VoiceState>("idle");
  const [text, setText] = useState("");
  const [partial, setPartial] = useState("");
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finals = useRef<string[]>([]);
  const partialRef = useRef("");
  const [heardAny, setHeardAny] = useState(false);
  const startedAt = useRef<number>(0);
  const langInUse = useRef<string>(lang);
  const triedFallback = useRef(false);
  const startOpts = useRef<any>(null);

  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Android needs a moment between sessions, or it answers "busy"/"client".
  const restartSoon = () => {
    if (restartTimer.current) return;
    restartTimer.current = setTimeout(() => {
      restartTimer.current = null;
      if (!wantOn.current || !startOpts.current) return;
      try { ExpoSpeechRecognitionModule.start({ ...startOpts.current, lang: langInUse.current }); } catch { /* next end/error retries */ }
    }, 350);
  };

  useSpeechRecognitionEvent("result", (e: any) => {
    const t = e.results?.[0]?.transcript ?? "";
    if (t) setHeardAny(true);
    if (e.isFinal) { finals.current.push(t); setText(finals.current.join(" ").trim()); setPartial(""); partialRef.current = ""; }
    else { setPartial(t); partialRef.current = t; }
  });
  // Phones end a session at the first pause. In continuous mode keep listening
  // (start a new session, keeping the words so far) until the user taps Stop.
  useSpeechRecognitionEvent("end", () => {
    if (partialRef.current.trim()) { finals.current.push(partialRef.current.trim()); partialRef.current = ""; setText(finals.current.join(" ").trim()); setPartial(""); }
    if (wantOn.current && continuous && startOpts.current) { restartSoon(); return; }
    wantOn.current = false;
    setState((s) => (s === "listening" ? "idle" : s));
  });
  useSpeechRecognitionEvent("audioend", (e: any) => { if (e?.uri) setAudioUri(e.uri); });
  useSpeechRecognitionEvent("error", (e: any) => {
    // Android reports "client" / "busy" / "no-speech" when a session is stopped
    // or restarted between pauses. They aren't real failures: keep listening if
    // the user hasn't tapped Stop, otherwise just go quiet.
    if (isHarmless(e)) {
      if (wantOn.current && continuous && startOpts.current) { restartSoon(); return; }
      if (!wantOn.current || e?.error === "no-speech") { setState((s) => (s === "listening" ? "idle" : s)); }
      return;
    }
    // English (India) pack missing? Many phones already have English (US) offline.
    if (isMissingPack(e) && langInUse.current === "en-IN" && !triedFallback.current && startOpts.current) {
      triedFallback.current = true; langInUse.current = "en-US";
      try { ExpoSpeechRecognitionModule.start({ ...startOpts.current, lang: "en-US" }); return; } catch { /* fall through */ }
    }
    if (isMissingPack(e) && !allowOnline) {
      setError("This phone needs its offline speech pack for your language. Download it once (it's free and stays on the phone), or allow online speech.");
      setState("needs_download");
      return;
    }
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
    langInUse.current = lang; triedFallback.current = false;
    startOpts.current = {
      lang,
      interimResults: true,
      continuous,
      requiresOnDeviceRecognition: !allowOnline,
      addsPunctuation: true,
      // Android: wait longer before deciding you've finished a sentence.
      androidIntentOptions: {
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: continuous ? 6000 : pauseMs,
        EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: continuous ? 6000 : pauseMs,
        EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 2000,
      },
      // iOS: keep the session open across pauses.
      iosTaskHint: continuous ? "dictation" : "unspecified",
      ...(persistAudio ? { recordingOptions: { persist: true } } : {}),
    };
    wantOn.current = true;
    ExpoSpeechRecognitionModule.start(startOpts.current);
    setState("listening");
  }, [lang, continuous, persistAudio]);

  const stop = useCallback(async () => {
    wantOn.current = false;
    if (restartTimer.current) { clearTimeout(restartTimer.current); restartTimer.current = null; }
    try { ExpoSpeechRecognitionModule.stop(); } catch { /* already stopped */ }
    await new Promise((r) => setTimeout(r, 800)); // let the last result arrive
    setState("idle");
  }, []);
  const reset = useCallback(() => { finals.current = []; partialRef.current = ""; setText(""); setPartial(""); setAudioUri(null); setHeardAny(false); }, []);
  const getText = useCallback(() => [...finals.current, partialRef.current].join(" ").replace(/\s+/g, " ").trim(), []);
  const elapsedS = () => (startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0);

  /** Android 13+: opens the system prompt to download the offline speech pack. */
  const downloadPack = useCallback(async (): Promise<"started" | "unavailable"> => {
    try {
      await (ExpoSpeechRecognitionModule as any).androidTriggerOfflineModelDownload({ locale: lang });
      setError("Downloading the speech pack. When it finishes, tap the mic again."); setState("idle");
      return "started";
    } catch {
      setError("Couldn't start the download here. Open the Google app → Settings → Voice → Offline speech recognition and download your language.");
      return "unavailable";
    }
  }, [lang]);

  return { state, text, partial, fullText: [text, partial].filter(Boolean).join(" "), audioUri, error, start, stop, reset, setText, elapsedS, getText, heardAny, downloadPack };
}
