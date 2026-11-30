// Speech to text in the browser.
//  • "chrome": the browser's built-in recognition (Chrome, Edge). Fast and free,
//    but audio is sent to Google (Microsoft in Edge) — the app says so clearly.
//  • "provider": record with the microphone, then transcribe with the user's own
//    OpenAI or Gemini key when they stop.
//  • "off": typing only.
// Same hook shape as voice.ts (phones), so screens don't care which runs.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Lang, VoiceEngine } from "@veda/core";
import { transcribeWithProvider } from "./transcribe";

export type VoiceState = "idle" | "listening" | "transcribing" | "unsupported" | "denied" | "error" | "needs_download";

export function setPhoneOnlineVoice(_on: boolean) { /* phones only */ }

const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : undefined;
const canRecord = () => typeof window !== "undefined" && !!navigator?.mediaDevices?.getUserMedia && typeof (window as any).MediaRecorder !== "undefined";

let currentEngine: VoiceEngine = "chrome";
/** Called by the app when the user changes Settings → Voice. */
export function setWebVoiceEngine(e: VoiceEngine) { currentEngine = e; }
export function webVoiceEngine() { return currentEngine; }

export function voiceAvailableHere(engine: VoiceEngine = currentEngine): boolean {
  if (engine === "chrome") return !!SR;
  if (engine === "provider") return canRecord();
  return false;
}

/** Plain-language note shown next to the mic on the web. */
export function voicePrivacyNote(engine: VoiceEngine = currentEngine): string {
  if (engine === "chrome") return "Voice uses your browser's speech service: audio is sent to Google (or Microsoft in Edge). Change this in Settings → Voice.";
  if (engine === "provider") return "Voice is recorded here and sent to your AI provider to turn into text when you stop.";
  return "Voice is off. Type instead, or turn it on in Settings → Voice.";
}

export interface UseVoiceOpts {
  lang: Lang;
  continuous?: boolean;
  persistAudio?: boolean;
  /** Needed for the "provider" engine. */
  transcribe?: { provider: "openai" | "gemini" | "anthropic"; apiKey: string; model?: string };
  pauseMs?: number;
}

export function useVoice({ lang, continuous = false, transcribe }: UseVoiceOpts) {
  const [state, setState] = useState<VoiceState>("idle");
  const [text, setText] = useState("");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const finals = useRef<string[]>([]);
  const partialRef = useRef("");
  const endWaiters = useRef<(() => void)[]>([]);
  const [heardAny, setHeardAny] = useState(false);
  const rec = useRef<any>(null);
  const media = useRef<{ recorder: any; stream: MediaStream; chunks: Blob[] } | null>(null);
  const wantOn = useRef(false);
  const startedAt = useRef(0);

  useEffect(() => () => { wantOn.current = false; try { rec.current?.abort(); } catch { /* */ } media.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const startChrome = useCallback(() => {
    const r = new SR();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = continuous;
    r.onresult = (e: any) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finals.current.push(res[0].transcript.trim());
        else interim += res[0].transcript;
      }
      setText(finals.current.join(" ").trim());
      setPartial(interim);
      partialRef.current = interim;
      if (interim || finals.current.length) setHeardAny(true);
    };
    r.onerror = (e: any) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "not-allowed" || e.error === "service-not-allowed") { wantOn.current = false; setState("denied"); return; }
      setError(e.error === "network" ? "The browser's speech service couldn't be reached. Check your internet, or switch Settings → Voice to your AI key." : `Speech stopped: ${e.error}`);
      wantOn.current = false; setState("error");
    };
    // Chrome ends sessions after a pause; restart while the user still wants to talk (meetings).
    r.onend = () => {
      // Keep a half-finished sentence rather than losing it.
      if (partialRef.current.trim()) { finals.current.push(partialRef.current.trim()); setText(finals.current.join(" ").trim()); }
      partialRef.current = ""; setPartial("");
      if (wantOn.current && continuous) { try { r.start(); return; } catch { /* fall through */ } }
      wantOn.current = false;
      setState((s) => (s === "listening" ? "idle" : s));
      endWaiters.current.splice(0).forEach((f) => f());
    };
    rec.current = r;
    r.start();
  }, [lang, continuous]);

  const start = useCallback(async () => {
    setError(null); finals.current = []; partialRef.current = ""; setText(""); setPartial(""); setAudioUri(null); setHeardAny(false);
    const engine = currentEngine;
    if (!voiceAvailableHere(engine)) { setState("unsupported"); return; }
    startedAt.current = Date.now();
    wantOn.current = true;
    if (engine === "chrome") { startChrome(); setState("listening"); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new (window as any).MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e: any) => { if (e.data?.size) chunks.push(e.data); };
      media.current = { recorder, stream, chunks };
      recorder.start(1000);
      setState("listening");
    } catch {
      wantOn.current = false; setState("denied");
    }
  }, [startChrome]);

  const stop = useCallback(async () => {
    wantOn.current = false;
    if (rec.current) {
      // Wait for Chrome's last results (they arrive just after stop) before reporting idle.
      const r = rec.current; rec.current = null;
      await new Promise<void>((res) => { endWaiters.current.push(res); try { r.stop(); } catch { res(); } setTimeout(res, 2500); });
      setState("idle");
      return;
    }
    const m = media.current; media.current = null;
    if (!m) { setState("idle"); return; }
    await new Promise<void>((res) => { m.recorder.onstop = () => res(); m.recorder.stop(); });
    m.stream.getTracks().forEach((t) => t.stop());
    const blob = new Blob(m.chunks, { type: m.recorder.mimeType || "audio/webm" });
    setAudioUri(URL.createObjectURL(blob));
    if (!transcribe?.apiKey) { setError("Add an OpenAI or Gemini key in Settings to turn recordings into text."); setState("error"); return; }
    setState("transcribing");
    try {
      const t = await transcribeWithProvider(blob, { ...transcribe, lang });
      finals.current = [t]; setText(t); setState("idle");
    } catch (e: any) { setError(e?.message ?? String(e)); setState("error"); }
  }, [transcribe, lang]);

  const reset = useCallback(() => { finals.current = []; partialRef.current = ""; setText(""); setPartial(""); setAudioUri(null); setHeardAny(false); }, []);
  /** The complete transcript right now, including anything not yet shown. */
  const getText = useCallback(() => [...finals.current, partialRef.current].join(" ").replace(/\s+/g, " ").trim(), []);
  const elapsedS = () => (startedAt.current ? Math.round((Date.now() - startedAt.current) / 1000) : 0);

  const downloadPack = useCallback(async () => "unavailable" as const, []);
  return { state, text, partial, fullText: [text, partial].filter(Boolean).join(" "), audioUri, error, start, stop, reset, setText, elapsedS, getText, heardAny, downloadPack };
}
