import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import {
  FrameCollector, applyPackage, backupFileText, buildPackage, estimateSeconds, makeMoveCode, normaliseMoveCode, openPackage,
  packageSummary, readBackupFile, sealPackage, toFrames, type ApplyMode, type VedaPackage,
} from "@veda/core";
import { useApp } from "../src/state/AppContext";
import { appCrypto, randomId } from "../src/services/crypto";
import { pickBackupFile, saveBackupFile } from "../src/services/files";
import { Banner, Button, Chip, Field, IconButton, Meter, Muted, Screen, Section, Segmented, Sheet, T } from "../src/ui/kit";
import { QR } from "../src/ui/QR";
import { QrScanner } from "../src/ui/QrScanner";
import { space, useTheme } from "../src/ui/theme";

type Tab = "send" | "receive" | "backup";
const FPS = 4;

export default function Move() {
  const app = useApp();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(app.settings.onboarded ? "send" : "receive");
  return (
    <Screen bottomInset={48}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace("/onboarding"))} />
        <T v="h1">Move your data</T>
      </View>
      <Muted>Copy everything between your phone and laptop by pointing one at the other. Nothing goes through the internet.</Muted>
      <View style={{ marginTop: space.l }}>
        <Segmented options={[{ key: "send", label: "Send from here" }, { key: "receive", label: "Receive here" }, { key: "backup", label: "Backup file" }]} value={tab} onChange={setTab} />
      </View>
      {tab === "send" && <Send />}
      {tab === "receive" && <Receive />}
      {tab === "backup" && <Backup />}
    </Screen>
  );
}

function Send() {
  const app = useApp();
  const t = useTheme();
  const [transcripts, setTranscripts] = useState(false);
  const [frames, setFrames] = useState<string[] | null>(null);
  const [code, setCode] = useState("");
  const [summary, setSummary] = useState("");
  const [i, setI] = useState(0);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!frames || frames.length < 2) return;
    const h = setInterval(() => setI((x) => (x + 1) % frames.length), 1000 / FPS);
    return () => clearInterval(h);
  }, [frames]);

  async function start() {
    setBusy(true);
    try {
      const pkg = await buildPackage(app.veda.store, app.veda.now(), { includeTranscripts: transcripts });
      const c = makeMoveCode(appCrypto.random);
      const sealed = await sealPackage(pkg, c, appCrypto);
      setSummary(packageSummary(pkg)); setCode(c); setI(0);
      setFrames(toFrames(sealed, randomId(), 450));
    } finally { setBusy(false); }
  }

  if (!frames) {
    return (
      <Section title="Send this device's data">
        <Muted style={{ marginBottom: space.m }}>On the other device, open Move your data → Receive here. Then tap Start. Your AI key is not copied; you'll add it on the other device.</Muted>
        <Chip icon={transcripts ? "checkbox" : "square-outline"} label="Include full meeting transcripts (slower)" on={transcripts} onPress={() => setTranscripts(!transcripts)} />
        <Muted v="tiny" style={{ marginTop: 4, marginBottom: space.m }}>Minutes are always included. Recorded audio stays on this device.</Muted>
        <Button kind="accent" icon="qr-code-outline" label="Start" busy={busy} onPress={start} />
      </Section>
    );
  }

  return (
    <Section title="Point the other device's camera here">
      <Sheet style={{ alignItems: "center", paddingVertical: space.l, gap: space.m }}>
        <QR value={frames[i]!} size={Platform.OS === "web" ? 340 : 300} />
        <Muted>Code {i + 1} of {frames.length} · about {estimateSeconds(frames.length, FPS)} seconds per round. Keep it showing until the other device says done.</Muted>
        <View style={{ alignItems: "center", gap: 4 }}>
          <Muted v="tiny">Type this code on the other device</Muted>
          <T v="hero" style={{ letterSpacing: 4, color: t.text }}>{code}</T>
        </View>
        <Muted v="tiny">Sending: {summary}</Muted>
      </Sheet>
      <Banner text="Do this where no one else is filming your screen. The code above is needed to unlock the data and is never inside the QR codes." />
      <Button kind="quiet" label="Stop" style={{ marginTop: space.m }} onPress={() => setFrames(null)} />
    </Section>
  );
}

function Receive() {
  const app = useApp();
  const router = useRouter();
  const collector = useRef(new FrameCollector());
  const [progress, setProgress] = useState({ got: 0, total: 0 });
  const [code, setCode] = useState("");
  const [pkg, setPkg] = useState<VedaPackage | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const complete = progress.total > 0 && progress.got === progress.total;

  const onCode = (text: string) => {
    const c = collector.current;
    if (c.done || !c.add(text)) return;
    setProgress({ got: c.received, total: c.total });
  };

  async function unlock() {
    setBusy(true); setErr(null);
    try { setPkg(await openPackage(collector.current.assemble(), normaliseMoveCode(code), appCrypto)); }
    catch (e: any) { setErr(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }

  if (done) return <Done text={done} />;
  if (pkg) return <ApplyChoice pkg={pkg} onDone={setDone} />;

  return (
    <Section title="Scan the codes on the other device">
      {!complete ? (
        <>
          <Muted style={{ marginBottom: space.m }}>On the other device: Move your data → Send from here → Start. Hold this {Platform.OS === "web" ? "laptop's camera" : "phone"} so the code fills most of the frame.</Muted>
          <QrScanner onCode={onCode} />
          <View style={{ marginTop: space.m }}>
            <Meter value={progress.got} max={Math.max(1, progress.total)} label={progress.total ? `${progress.got} of ${progress.total} codes` : "Looking for codes…"} />
          </View>
          {progress.total ? <Muted v="tiny" style={{ marginTop: 4 }}>Missed codes come round again; just keep pointing.</Muted> : null}
        </>
      ) : (
        <>
          <Banner text="All codes received. Now type the 8-character code shown on the other device." />
          <Field value={code} onChangeText={setCode} placeholder="ABCD-2345" autoCapitalize="characters" autoCorrect={false} style={{ marginTop: space.m, fontSize: 22, letterSpacing: 3 }} />
          {err ? <Banner tone="bad" text={err} /> : null}
          <Button kind="accent" label="Unlock" busy={busy} disabled={normaliseMoveCode(code).length !== 9} onPress={unlock} />
          <Button kind="quiet" label="Start over" style={{ marginTop: space.s }} onPress={() => { collector.current = new FrameCollector(); setProgress({ got: 0, total: 0 }); setCode(""); }} />
        </>
      )}
      {!app.settings.onboarded ? <Button kind="quiet" label="Set up from scratch instead" style={{ marginTop: space.l }} onPress={() => router.replace("/onboarding")} /> : null}
    </Section>
  );
}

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

function Backup() {
  const app = useApp();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [transcripts, setTranscripts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [sealed, setSealed] = useState<Uint8Array | null>(null);
  const [openPw, setOpenPw] = useState("");
  const [pkg, setPkg] = useState<VedaPackage | null>(null);
  const [done, setDone] = useState<string | null>(null);

  async function save() {
    setBusy(true); setMsg(null);
    try {
      const p = await buildPackage(app.veda.store, app.veda.now(), { includeTranscripts: transcripts, includeChat: true });
      const s = await sealPackage(p, pw, appCrypto);
      await saveBackupFile(`veda-backup-${app.veda.today()}.veda`, backupFileText(s, app.veda.now()));
      setMsg({ tone: "info", text: `Backup saved (${packageSummary(p)}). Keep the password safe; without it the file can't be opened.` });
      setPw(""); setPw2("");
    } catch (e: any) { setMsg({ tone: "bad", text: e?.message ?? String(e) }); }
    finally { setBusy(false); }
  }

  async function pick() {
    setMsg(null);
    const text = await pickBackupFile();
    if (!text) return;
    try { setSealed(readBackupFile(text)); } catch (e: any) { setMsg({ tone: "bad", text: e?.message ?? String(e) }); }
  }

  async function open() {
    setBusy(true); setMsg(null);
    try { setPkg(await openPackage(sealed!, openPw, appCrypto)); }
    catch (e: any) { setMsg({ tone: "bad", text: e?.message ?? String(e) }); }
    finally { setBusy(false); }
  }

  if (done) return <Done text={done} />;
  if (pkg) return <ApplyChoice pkg={pkg} onDone={setDone} />;

  return (
    <>
      {app.settings.onboarded ? (
        <Section title="Save a backup">
          <Muted style={{ marginBottom: space.m }}>An encrypted file you can keep in Google Drive, email to yourself or send on WhatsApp. Only your password opens it.</Muted>
          <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry placeholder="At least 8 characters" />
          <Field label="Repeat password" value={pw2} onChangeText={setPw2} secureTextEntry />
          <Chip icon={transcripts ? "checkbox" : "square-outline"} label="Include meeting transcripts" on={transcripts} onPress={() => setTranscripts(!transcripts)} />
          <Button kind="accent" icon="lock-closed-outline" label="Save encrypted backup" busy={busy} disabled={pw.length < 8 || pw !== pw2} style={{ marginTop: space.m }} onPress={save} />
          {pw2 && pw !== pw2 ? <Muted v="tiny" style={{ marginTop: 4 }}>The passwords don't match.</Muted> : null}
        </Section>
      ) : null}
      <Section title="Restore from a backup">
        {!sealed ? <Button kind="quiet" icon="folder-open-outline" label="Choose backup file" onPress={pick} /> : (
          <>
            <Field label="Backup password" value={openPw} onChangeText={setOpenPw} secureTextEntry />
            <Button kind="accent" label="Open backup" busy={busy} disabled={!openPw} onPress={open} />
          </>
        )}
      </Section>
      {msg ? <Banner tone={msg.tone} text={msg.text} /> : null}
    </>
  );
}
