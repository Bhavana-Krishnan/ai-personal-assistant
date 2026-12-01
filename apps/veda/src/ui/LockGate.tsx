// App lock. Phones use the phone's own fingerprint, face or screen PIN; the web
// app uses a VEDA PIN (stored only as a salted hash). Locks on start and after
// the app has been in the background for the chosen number of minutes.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { useApp } from "../state/AppContext";
import { hashPin, randomId } from "../services/crypto";
import { Banner, Button, Chip, Field, Muted, Section, T } from "./kit";
import { palette, space, useTheme } from "./theme";

export function LockGate() {
  const app = useApp();
  const t = useTheme();
  const lock = app.settings.lock;
  const [locked, setLocked] = useState(!!lock?.enabled);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const hiddenAt = useRef<number | null>(null);

  const unlockNative = useCallback(async () => {
    setErr(null);
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock VEDA", cancelLabel: "Cancel" });
    if (r.success) setLocked(false); else if (r.error !== "user_cancel") setErr("Couldn't unlock. Try again.");
  }, []);

  useEffect(() => { if (locked && Platform.OS !== "web") unlockNative(); }, [locked]);

  useEffect(() => {
    if (!lock?.enabled) { setLocked(false); return; }
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current >= lock.afterMin * 60_000) setLocked(true);
    });
    return () => sub.remove();
  }, [lock?.enabled, lock?.afterMin]);

  if (!lock?.enabled || !locked) return null;
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: palette.ink, alignItems: "center", justifyContent: "center", padding: space.xl }}>
      <T v="hero" color="#fff">VEDA is locked</T>
      <Muted style={{ color: "#D6CCC1", marginTop: space.s, marginBottom: space.xl }}>Your day stays private.</Muted>
      {Platform.OS === "web" ? (
        <View style={{ width: "100%", maxWidth: 320 }}>
          <Field value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" placeholder="PIN" autoFocus
            onSubmitEditing={() => { if (hashPin(pin, lock.pinSalt ?? "") === lock.pinHash) { setLocked(false); setPin(""); } else setErr("That PIN isn't right."); }} />
          <Button kind="accent" label="Unlock" onPress={() => { if (hashPin(pin, lock.pinSalt ?? "") === lock.pinHash) { setLocked(false); setPin(""); } else setErr("That PIN isn't right."); }} />
        </View>
      ) : <Button kind="accent" icon="finger-print" label="Unlock" onPress={unlockNative} />}
      {err ? <Muted style={{ color: "#FFD27A", marginTop: space.m }}>{err}</Muted> : null}
      {Platform.OS === "web" ? <Muted v="tiny" style={{ color: "#D6CCC1", marginTop: space.xl, textAlign: "center", maxWidth: 360 }}>Forgot the PIN? Clearing this site's data in the browser removes the lock and everything stored here. Restore from a backup afterwards.</Muted> : null}
      <View style={{ position: "absolute", bottom: 0, height: 1, width: 1, backgroundColor: t.bg }} />
    </View>
  );
}

export function AppLockSettings() {
  const app = useApp();
  const lock = app.settings.lock ?? { enabled: false, afterMin: 1 };
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function enable() {
    setErr(null);
    if (Platform.OS !== "web") {
      const [hw, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
      const level = await LocalAuthentication.getEnrolledLevelAsync().catch(() => 0);
      if (!hw && !level) { setErr("This phone has no screen lock. Set one in the phone's settings first."); return; }
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Turn on app lock" });
      if (!r.success) return;
      void enrolled;
      await app.updateSettings({ lock: { ...lock, enabled: true } });
      return;
    }
    if (!/^\d{4,8}$/.test(pin) || pin !== pin2) { setErr("Use a 4 to 8 digit PIN, typed the same twice."); return; }
    const salt = randomId(12);
    await app.updateSettings({ lock: { ...lock, enabled: true, pinSalt: salt, pinHash: hashPin(pin, salt) } });
    setPin(""); setPin2("");
  }

  return (
    <Section title="App lock">
      <Muted style={{ marginBottom: space.m }}>{Platform.OS === "web" ? "Ask for a PIN when VEDA opens in this browser." : "Ask for your fingerprint, face or phone PIN when VEDA opens."}</Muted>
      {lock.enabled ? (
        <>
          <T v="small" style={{ fontWeight: "600", marginBottom: space.xs }}>Lock again after the app has been in the background for</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
            {[0, 1, 5, 15].map((m) => <Chip key={m} label={m === 0 ? "Right away" : `${m} min`} on={lock.afterMin === m} onPress={() => app.updateSettings({ lock: { ...lock, afterMin: m } })} />)}
          </View>
          <Button kind="quiet" label="Turn off app lock" onPress={() => app.updateSettings({ lock: { enabled: false, afterMin: lock.afterMin } })} />
        </>
      ) : (
        <>
          {Platform.OS === "web" ? (
            <View style={{ flexDirection: "row", gap: space.s }}>
              <View style={{ flex: 1 }}><Field value={pin} onChangeText={setPin} secureTextEntry keyboardType="number-pad" placeholder="New PIN" /></View>
              <View style={{ flex: 1 }}><Field value={pin2} onChangeText={setPin2} secureTextEntry keyboardType="number-pad" placeholder="Repeat PIN" /></View>
            </View>
          ) : null}
          <Button label="Turn on app lock" icon="lock-closed-outline" onPress={enable} />
        </>
      )}
      {err ? <Banner tone="bad" text={err} /> : null}
    </Section>
  );
}
