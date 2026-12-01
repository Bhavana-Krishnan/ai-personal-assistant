// Turn a recording into text with the user's own key (web "provider" voice engine).
// OpenAI: the audio transcriptions endpoint. Gemini: audio sent inline with a
// transcription instruction. Claude's API does not take audio input.
const LANG: Record<string, string> = { "en-IN": "en", "hi-IN": "hi", "ta-IN": "ta", "te-IN": "te", "kn-IN": "kn" };

async function toBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function transcribeWithProvider(audio: Blob, o: { provider: "openai" | "gemini" | "anthropic"; apiKey: string; model?: string; lang: string }): Promise<string> {
  if (o.provider === "anthropic") throw new Error("Claude can't turn audio into text. In Settings → Voice choose the browser option, or add an OpenAI or Gemini key for voice.");
  if (o.provider === "openai") {
    const form = new FormData();
    form.append("file", audio, "speech.webm");
    form.append("model", o.model || "gpt-4o-transcribe");
    if (LANG[o.lang]) form.append("language", LANG[o.lang]!);
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${o.apiKey}` }, body: form });
    if (!r.ok) throw new Error(`OpenAI couldn't transcribe this (${r.status}). ${(await r.text()).slice(0, 160)}`);
    return String((await r.json()).text ?? "").trim();
  }
  const body = {
    contents: [{ role: "user", parts: [
      { inlineData: { mimeType: audio.type || "audio/webm", data: await toBase64(audio) } },
      { text: `Transcribe this audio exactly as spoken (language hint: ${o.lang}). Return only the transcript text, no notes.` },
    ] }],
    generationConfig: { maxOutputTokens: 8192 },
  };
  const model = o.model || "gemini-3.8-flash";
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": o.apiKey, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Gemini couldn't transcribe this (${r.status}). ${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  return (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? "").join("").trim();
}
