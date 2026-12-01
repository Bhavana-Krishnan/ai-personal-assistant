import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, useWindowDimensions, View } from "react-native";
import { useRouter } from "expo-router";
import {
  FrameCollector, applyPackage, backupFileText, buildPackage, estimateSeconds, makeMoveCode, normaliseMoveCode, openPackage,
  packageSummary, readVedaFile, sealPackage, toFrames, type ApplyMode, type VedaFileKind, type VedaPackage,
} from "@veda/core";
import { useApp } from "../src/state/AppContext";
import { appCrypto, randomId } from "../src/services/crypto";
import { pickBackupFile, saveBackupFile } from "../src/services/files";
import { Banner, Button, Chip, Field, IconButton, Meter, Muted, Screen, Section, Segmented, Sheet, T } from "../src/ui/kit";
import { QR } from "../src/ui/QR";
import { QrScanner } from "../src/ui/QrScanner";
import { goBack } from "../src/ui/nav";
import { space, useTheme } from "../src/ui/theme";

type Tab = "send" | "receive" | "backup";

export default function Move() {
  const app = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(app.settings.onboarded ? "send" : "receive");
  return (
    <Screen bottomInset={48}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, app.settings.onboarded ? "/more" : "/onboarding")} />
        <T v="h1">Move your data</T>
      </View>
      <Muted>Copy everything between your phone and laptop. Your data is locked with a code only you see, and VEDA never stores it anywhere else.</Muted>
      <View style={{ marginTop: space.l }}>
        <Segmented options={[{ key: "send", label: "Send from here" }, { key: "receive", label: "Receive here" }, { key: "backup", label: "Backup" }]} value={tab} onChange={setTab} />
      </View>
      {tab === "send" && <Send />}
      {tab === "receive" && <Receive />}
      {tab === "backup" && <Backup />}
    </Screen>
  );
}

// ── send ───────────────────────────────────────────────────────────────────────

function Send() {
  const app = useApp();
  const t = useTheme();
  const [how, setHow] = useState<"file" | "qr">("file");
  const [transcripts, setTranscripts] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [summary, setSummary] = useState("");
  const [frames, setFrames] = useState<string[] | null>(null);
  const [sent, setSent] = useState(false);

  async function prepare() {
    const pkg = await buildPackage(app.veda.store, app.veda.now(), { includeTranscripts: transcripts });
    const c = makeMoveCode(appCrypto.random);
    const sealed = await sealPackage(pkg, c, appCrypto);
    setSummary(packageSummary(pkg)); setCode(c);
    return sealed;
  }

  async function sendFile() {
    setBusy(true);
    try {
      const sealed = await prepare();
      await saveBackupFile(`veda-move-${app.veda.today()}.veda`, backupFileText(sealed, app.veda.now(), "move"));
      setSent(true);
    } finally { setBusy(false); }
  }

  async function showQr() {
    setBusy(true);
    try {
      const sealed = await prepare();
      // A phone screen is read by a laptop webcam: smaller codes are far easier for it.
      setFrames(toFrames(sealed, randomId(), Platform.OS === "web" ? 600 : 300));
    } finally { setBusy(false); }
  }

  const codeBox = code ? (
    <Sheet style={{ alignItems: "center", paddingVertical: space.l, marginTop: space.m }}>
      <Muted v="tiny">Type this code on the other device</Muted>
      <T v="hero" style={{ letterSpacing: 4, color: t.text }}>{code}</T>
      <Muted v="tiny">Sending: {summary}</Muted>
    </Sheet>
  ) : null;

  if (frames) return <QrSender frames={frames} codeBox={codeBox} onStop={() => { setFrames(null); setCode(""); }} />;

  if (sent) {
    return (
      <Section title="Now open it on the other device">
        {codeBox}
        <View style={{ gap: space.s, marginTop: space.m }}>
          <T v="small">1. On the other device, open the file you just sent (WhatsApp, Drive or email) and download it.</T>
          <T v="small">2. In VEDA there: More → Move to another device → Receive here → Open a VEDA file.</T>
          <T v="small">3. Type the code above.</T>
        </View>
        <Banner text="Keep this code to yourself. Delete the file from the chat or Drive once you've moved your data." />
        <Button kind="quiet" label="Done" style={{ marginTop: space.m }} onPress={() => { setSent(false); setCode(""); }} />
      </Section>
    );
  }

  return (
    <Section title="Send this device's data">
      <View style={{ gap: space.s, marginBottom: space.m }}>
        <Chip icon={how === "file" ? "radio-button-on" : "radio-button-off"} label="As a file: WhatsApp, Drive or email to yourself (easiest)" on={how === "file"} onPress={() => setHow("file")} />
        <Chip icon={how === "qr" ? "radio-button-on" : "radio-button-off"} label="As QR codes: no internet needed" on={how === "qr"} onPress={() => setHow("qr")} />
      </View>
      <Chip icon={transcripts ? "checkbox" : "square-outline"} label="Include full meeting transcripts" on={transcripts} onPress={() => setTranscripts(!transcripts)} />
      <Muted v="tiny" style={{ marginTop: 4, marginBottom: space.m }}>Minutes are always included. Your AI key and recorded audio stay on this device.</Muted>
      {how === "file"
        ? <Button kind="accent" icon="paper-plane-outline" label="Send as a file" busy={busy} onPress={sendFile} />
        : <Button kind="accent" icon="qr-code-outline" label="Show QR codes" busy={busy} onPress={showQr} />}
    </Section>
  );
}

function QrSender({ frames, codeBox, onStop }: { frames: string[]; codeBox: React.ReactNode; onStop: () => void }) {
  const { width } = useWindowDimensions();
  const [i, setI] = useState(0);
  const fps = Platform.OS === "web" ? 4 : 3;
  useEffect(() => {
    if (frames.length < 2) return;
    const h = setInterval(() => setI((x) => (x + 1) % frames.length), 1000 / fps);
    return () => clearInterval(h);
  }, [frames, fps]);
  const size = Math.min(width - 48, Platform.OS === "web" ? 380 : 360);
  return (
    <Section title="Show these codes to the other device">
      <Sheet style={{ alignItems: "center", paddingVertical: space.l, gap: space.m }}>
        <QR value={frames[i]!} size={size} />
        <Muted>Code {i + 1} of {frames.length} · about {estimateSeconds(frames.length, fps)} seconds per round</Muted>
      </Sheet>
      {Platform.OS !== "web"
        ? <Banner text="Turn screen brightness up. Lean the phone against something so its screen faces the laptop camera, about 30 cm away, and let go. Missed codes come round again." />
        : <Banner text="Point the phone's camera at this screen. Missed codes come round again." />}
      {codeBox}
      <Button kind="quiet" label="Stop" style={{ marginTop: space.m }} onPress={onStop} />
    </Section>
  );
}

// ── receive ────────────────────────────────────────────────────────────────────

function Receive() {
  const app = useApp();
  const router = useRouter();
  const [how, setHow] = useState<"file" | "qr">("file");
  const [pkg, setPkg] = useState<VedaPackage | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (done) return <Done text={done} />;
  if (pkg) return <ApplyChoice pkg={pkg} onDone={setDone} />;
  return (
    <>
      <View style={{ flexDirection: "row", gap: space.s, marginTop: space.l }}>
        <Chip icon="document-outline" label="Open a VEDA file" on={how === "file"} onPress={() => setHow("file")} />
        <Chip icon="qr-code-outline" label="Scan QR codes" on={how === "qr"} onPress={() => setHow("qr")} />
      </View>
      {how === "file" ? <OpenFile onOpened={setPkg} /> : <QrReceiver onOpened={setPkg} />}
      {!app.settings.onboarded ? <Button kind="quiet" label="Set up from scratch instead" style={{ marginTop: space.l }} onPress={() => router.replace("/onboarding")} /> : null}
    </>
  );
}

/** Opens a move file (unlocked with the 8-character code) or a backup (unlocked with its password). */
function OpenFile({ onOpened }: { onOpened: (p: VedaPackage) => void }) {
  const [file, setFile] = useState<{ kind: VedaFileKind; sealed: Uint8Array; createdAt: string } | null>(null);
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick() {
    setErr(null);
    const text = await pickBackupFile();
    if (!text) return;
    try { setFile(readVedaFile(text)); setSecret(""); } catch (e: any) { setErr(e?.message ?? String(e)); }
  }
  async function open() {
    if (!file) return;
    setBusy(true); setErr(null);
    try { onOpened(await openPackage(file.sealed, file.kind === "move" ? normaliseMoveCode(secret) : secret, appCrypto)); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Section title="Open a VEDA file">
      {!file ? (
        <>
          <Muted style={{ marginBottom: space.m }}>Download the .veda file you sent yourself (from WhatsApp, Drive or email), then choose it here. It works for move files and backups.</Muted>
          <Button kind="accent" icon="folder-open-outline" label="Choose file" onPress={pick} />
        </>
      ) : (
        <>
          <Muted style={{ marginBottom: space.s }}>{file.kind === "move" ? "Type the 8-character code shown on the device that sent it." : "Type the password you chose when you saved this backup."}</Muted>
          <Field value={secret} onChangeText={setSecret} secureTextEntry={file.kind === "backup"} autoCapitalize={file.kind === "move" ? "characters" : "none"} autoCorrect={false}
            placeholder={file.kind === "move" ? "ABCD-2345" : "Backup password"} style={file.kind === "move" ? { fontSize: 22, letterSpacing: 3 } : undefined} />
          <Button kind="accent" label="Open" busy={busy} disabled={file.kind === "move" ? normaliseMoveCode(secret).length !== 9 : !secret} onPress={open} />
          <Button kind="quiet" label="Choose a different file" style={{ marginTop: space.s }} onPress={() => setFile(null)} />
        </>
      )}
      {err ? <Banner tone="bad" text={err} /> : null}
    </Section>
  );
}

function QrReceiver({ onOpened }: { onOpened: (p: VedaPackage) => void }) {
  const collector = useRef(new FrameCollector());
  const [progress, setProgress] = useState({ got: 0, total: 0 });
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const complete = progress.total > 0 && progress.got === progress.total;
  const onCode = (text: string) => {
    const c = collector.current;
    if (c.done || !c.add(text)) return;
    setProgress({ got: c.received, total: c.total });
  };
  async function unlock() {
    setBusy(true); setErr(null);
    try { onOpened(await openPackage(collector.current.assemble(), normaliseMoveCode(code), appCrypto)); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }
  return (
    <Section title="Scan the codes on the other device">
      {!complete ? (
        <>
          <Muted style={{ marginBottom: space.m }}>On the other device: Send from here → As QR codes → Show QR codes.{Platform.OS === "web" ? " Lean the phone so its screen faces this camera, about 30 cm away." : " Hold this phone so the code fills most of the frame."}</Muted>
          <QrScanner onCode={onCode} />
          <View style={{ marginTop: space.m }}>
            <Meter value={progress.got} max={Math.max(1, progress.total)} label={progress.total ? `${progress.got} of ${progress.total} codes` : "Looking for codes…"} />
          </View>
        </>
      ) : (
        <>
          <Banner text="All codes received. Type the 8-character code shown on the other device." />
          <Field value={code} onChangeText={setCode} placeholder="ABCD-2345" autoCapitalize="characters" autoCorrect={false} style={{ marginTop: space.m, fontSize: 22, letterSpacing: 3 }} />
          {err ? <Banner tone="bad" text={err} /> : null}
          <Button kind="accent" label="Unlock" busy={busy} disabled={normaliseMoveCode(code).length !== 9} onPress={unlock} />
        </>
      )}
    </Section>
  );
}

// ── apply / done ───────────────────────────────────────────────────────────────

function ApplyChoice({ pkg, onDone }: { pkg: VedaPackage; onDone: (msg: string) => void }) {
  const app = useApp();
  const fresh = !app.settings.onboarded;
  const [mode, setMode] = useState<ApplyMode>(fresh ? "replace" : "merge");
  const [busy, setBusy] = useState(false);
  const when = useMemo(() => pkg.createdAt.replace("T", " at "), [pkg]);
  async function apply() {
    setBusy(true);
    try {
      const r = await applyPackage(app.veda.store, pkg, mode);
      await app.reload();
      onDone(`Done. ${r.items} items ${mode === "replace" ? "copied" : "added or updated"}.`);
    } finally { setBusy(false); }
  }
  return (
    <Section title="Ready to copy">
      <Sheet style={{ paddingVertical: space.m }}>
        <T>{packageSummary(pkg)}</T>
        <Muted v="tiny">From {when}</Muted>
      </Sheet>
      {!fresh ? (
        <View style={{ gap: space.s, marginTop: space.m }}>
          <Chip icon={mode === "merge" ? "radio-button-on" : "radio-button-off"} label="Add to what's on this device (recommended)" on={mode === "merge"} onPress={() => setMode("merge")} />
          <Chip icon={mode === "replace" ? "radio-button-on" : "radio-button-off"} label="Replace everything on this device" on={mode === "replace"} onPress={() => setMode("replace")} />
          {mode === "replace" ? <Banner tone="warn" text="Everything currently on this device will be removed and replaced with the copy." /> : null}
        </View>
      ) : null}
      <Button kind="accent" label={mode === "replace" ? "Copy to this device" : "Add to this device"} busy={busy} style={{ marginTop: space.m }} onPress={apply} />
    </Section>
  );
}

function Done({ text }: { text: string }) {
  const app = useApp();
  const router = useRouter();
  return (
    <Section title="All set">
      <Banner text={text} />
      {!app.hasKey ? <Banner tone="warn" text="Your AI key isn't copied between devices. Add it on this device to use planning, chat and minutes." action={<Button small label="Add key" onPress={() => router.replace("/settings")} />} /> : null}
      <Button kind="accent" label="Go to Today" style={{ marginTop: space.m }} onPress={() => router.replace("/")} />
    </Section>
  );
}

// ── backup ─────────────────────────────────────────────────────────────────────

function Backup() {
  const app = useApp();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [transcripts, setTranscripts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [pkg, setPkg] = useState<VedaPackage | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const p = await buildPackage(app.veda.store, app.veda.now(), { includeTranscripts: transcripts, includeChat: true });
      const s = await sealPackage(p, pw, appCrypto);
      await saveBackupFile(`veda-backup-${app.veda.today()}.veda`, backupFileText(s, app.veda.now(), "backup"));
      setMsg({ tone: "info", text: `Backup saved (${packageSummary(p)}). To restore it, open VEDA → More → Move to another device → Receive here → Open a VEDA file. Other apps (like Notepad) only show scrambled text, because the file is encrypted.` });
      setPw(""); setPw2("");
    } catch (e: any) { setMsg({ tone: "bad", text: e?.message ?? String(e) }); }
    finally { setBusy(false); }
  }

  if (done) return <Done text={done} />;
  if (pkg) return <ApplyChoice pkg={pkg} onDone={setDone} />;

  return (
    <>
      {app.settings.onboarded ? (
        <Section title="Save a backup">
          <Muted style={{ marginBottom: space.m }}>An encrypted file to keep in Google Drive, email to yourself or send on WhatsApp. Only your password opens it, and only inside VEDA.</Muted>
          <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry placeholder="At least 8 characters" />
          <Field label="Repeat password" value={pw2} onChangeText={setPw2} secureTextEntry />
          <Chip icon={transcripts ? "checkbox" : "square-outline"} label="Include meeting transcripts" on={transcripts} onPress={() => setTranscripts(!transcripts)} />
          <Button kind="accent" icon="lock-closed-outline" label="Save encrypted backup" busy={busy} disabled={pw.length < 8 || pw !== pw2} style={{ marginTop: space.m }} onPress={save} />
          {pw2 && pw !== pw2 ? <Muted v="tiny" style={{ marginTop: 4 }}>The passwords don't match.</Muted> : null}
          {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}
        </Section>
      ) : null}
      <OpenFile onOpened={setPkg} />
    </>
  );
}
