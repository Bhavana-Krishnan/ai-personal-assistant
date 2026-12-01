// Spoken replies on phones (expo-speech uses the phone's own voices, offline).
import * as Speech from "expo-speech";

const LOCALE: Record<string, string> = { "en-IN": "en-IN", "hi-IN": "hi-IN", "ta-IN": "ta-IN", "te-IN": "te-IN", "kn-IN": "kn-IN" };

export function speak(text: string, lang: string, onDone?: () => void) {
  Speech.stop();
  Speech.speak(text.replace(/[*_#`]/g, ""), { language: LOCALE[lang] ?? "en-IN", rate: 1.0, onDone, onStopped: onDone, onError: onDone });
}
export function stopSpeaking() { Speech.stop(); }
