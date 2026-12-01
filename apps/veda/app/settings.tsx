import React, { useEffect, useState } from "react";
import { goBack } from "../src/ui/nav";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import { PROVIDERS, createProvider, testKey, type Lang, type ModuleId, type ProviderId, type VoiceEngine } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { keyStorageIsSecure, loadKey } from "../src/services/keys";
import { ensurePermission } from "../src/services/notify";
import { shareAny } from "../src/services/share";
import { isInstalled, onInstallAvailable, promptInstall } from "../src/services/installApp";
import { AppLockSettings } from "../src/ui/LockGate";
import { Banner, Button, Chip, Field, IconButton, Muted, Screen, Section, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

const MODULES: { id: ModuleId; label: string }[] = [
  { id: "meetings", label: "Meetings" }, { id: "baby", label: "Baby" }, { id: "groceries", label: "Groceries" },
  { id: "home", label: "Home" }, { id: "family", label: "Family" }, { id: "growth", label: "For you" }, { id: "career", label: "Job search" },
];

export default function Settings() {
  const app = useApp();
  const router = useRouter();
  const [provider, setProvider] = useState<ProviderId>(app.settings.provider);
  const [key, setKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [keyMsg, setKeyMsg] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkins, setCheckins] = useState(app.settings.checkins);
  const [budgets, setBudgets] = useState(app.profile.budgets);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [usage] = useData((v) => v.usageThisMonth());
  const [canInstall, setCanInstall] = useState(false);
  useEffect(() => onInstallAvailable(setCanInstall), []);

  useEffect(() => {
    (async () => {
      const k = await loadKey(provider);
      if (!k) { setModels(PROVIDERS[provider].fallbackModels); return; }
      try { setModels(await createProvider({ provider, apiKey: k, model: PROVIDERS[provider].defaultModel }).listModels()); }
      catch { setModels(PROVIDERS[provider].fallbackModels); }
    })();
  }, [provider]);

  async function saveKeyAndProvider() {
    setBusy(true); setKeyMsg(null);
    const k = key.trim() || (await loadKey(provider));
    const info = PROVIDERS[provider];
    const r = await testKey({ provider, apiKey: k, model: info.defaultModel });
    setBusy(false);
    if (!r.ok) { setKeyMsg({ tone: "bad", text: r.error }); return; }
    await app.setKey(provider, k);
    setModels(r.models);
    const model = provider === app.settings.provider && r.models.includes(app.settings.model) ? app.settings.model : r.models.includes(info.defaultModel) ? info.defaultModel : r.models[0]!;
    await app.updateSettings({ provider, model, fastModel: r.models.includes(info.fastModel) ? info.fastModel : model });
    setKey(""); setKeyMsg({ tone: "info", text: `Connected to ${info.label}.` });
  }

  const totalTokens = Object.values(usage ?? {}).reduce((s, u) => s + u.tokensIn + u.tokensOut, 0);

  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton icon="chevron-back" label="Back" onPress={() => goBack(router, "/more")} />
        <T v="h1">Settings</T>
      </View>

      {Platform.OS === "web" && !isInstalled() ? (
        <Section title="Install VEDA on this computer">
          <Muted style={{ marginBottom: space.s }}>Get VEDA as a desktop app with its own window and icon. It works offline and keeps your data in this browser profile.</Muted>
          {canInstall ? <Button kind="accent" icon="download-outline" label="Install VEDA" onPress={promptInstall} /> :
            <Muted v="tiny">In Chrome or Edge, use the install icon at the right end of the address bar, or the menu → "Install VEDA".</Muted>}
        </Section>
      ) : null}

      <Section title="AI provider">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
          {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => <Chip key={id} label={PROVIDERS[id].label} on={provider === id} onPress={() => setProvider(id)} />)}
        </View>
        <Field label={provider === app.settings.provider && app.hasKey ? "Replace key (leave empty to keep the current one)" : "API key"} value={key} onChangeText={setKey}
          secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder={PROVIDERS[provider].keyHint}
          hint={keyStorageIsSecure ? "Kept in this phone's secure keychain." : "Kept in this browser's storage. Anyone with access to this browser profile could read it."} />
        <Button label={busy ? "Checking" : "Check and use"} busy={busy} onPress={saveKeyAndProvider} />
        {keyMsg ? <Banner tone={keyMsg.tone} text={keyMsg.text} /> : null}
        {provider === app.settings.provider && models.length > 0 && (
          <>
            <T v="small" style={{ fontWeight: "600", marginTop: space.l, marginBottom: space.xs }}>Main model (planning, minutes, chat)</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
              {models.slice(0, 8).map((m) => <Chip key={m} label={m} on={app.settings.model === m} onPress={() => app.updateSettings({ model: m })} />)}
            </View>
            <T v="small" style={{ fontWeight: "600", marginTop: space.m, marginBottom: space.xs }}>Quick model (sorting voice notes, standups)</T>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
              {models.slice(0, 8).map((m) => <Chip key={m} label={m} on={app.settings.fastModel === m} onPress={() => app.updateSettings({ fastModel: m })} />)}
            </View>
          </>
        )}
      </Section>

      <Section title="Voice">
        {Platform.OS === "web" ? (
          <View style={{ gap: space.s }}>
            {([
              ["chrome", "Browser speech (default)", "Fast and free. Your audio is sent to Google (or Microsoft in Edge) to be turned into text."],
              ["provider", "Through my AI key", "Recorded here, then turned into text by your OpenAI or Gemini key when you stop. Claude keys can't do audio."],
              ["off", "Off", "Type only."],
            ] as [VoiceEngine, string, string][]).map(([id, label, hint]) => (
              <View key={id}>
                <Chip icon={(app.settings.voiceEngine ?? "chrome") === id ? "radio-button-on" : "radio-button-off"} label={label} on={(app.settings.voiceEngine ?? "chrome") === id} onPress={() => app.updateSettings({ voiceEngine: id })} />
                <Muted v="tiny" style={{ marginTop: 4, marginLeft: space.s }}>{hint}</Muted>
              </View>
            ))}
          </View>
        ) : (
          <View style={{ gap: space.s }}>
            {([
              [false, "On this phone only (private, default)", "Speech is turned into text on the phone. Needs the phone's free offline speech pack for your language."],
              [true, "Allow the phone's online speech", "Used when offline isn't possible. Audio goes to Google's speech service."],
            ] as [boolean, string, string][]).map(([on, label, hint]) => (
              <View key={String(on)}>
                <Chip icon={!!app.settings.phoneOnlineVoice === on ? "radio-button-on" : "radio-button-off"} label={label} on={!!app.settings.phoneOnlineVoice === on} onPress={() => app.updateSettings({ phoneOnlineVoice: on })} />
                <Muted v="tiny" style={{ marginTop: 4, marginLeft: space.s }}>{hint}</Muted>
              </View>
            ))}
          </View>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.m }}>
          <Chip icon={app.settings.speakReplies !== false ? "volume-high" : "volume-mute"} label={app.settings.speakReplies !== false ? "Read replies aloud in conversation mode" : "Replies are silent"} on={app.settings.speakReplies !== false} onPress={() => app.updateSettings({ speakReplies: app.settings.speakReplies === false })} />
        </View>
        <T v="small" style={{ fontWeight: "600", marginTop: space.m, marginBottom: space.xs }}>Language for voice and replies</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
          {([["en-IN", "English"], ["hi-IN", "हिन्दी"], ["kn-IN", "ಕನ್ನಡ"], ["ta-IN", "தமிழ்"], ["te-IN", "తెలుగు"]] as [Lang, string][]).map(([l, label]) => (
            <Chip key={l} label={label} on={app.profile.language === l} onPress={() => app.updateProfile({ language: l })} />
          ))}
        </View>
      </Section>

      <Section title="What VEDA helps with">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
          {MODULES.map((m) => {
            const on = app.settings.modules.includes(m.id);
            return <Chip key={m.id} icon={on ? "checkmark-circle" : "ellipse-outline"} label={m.label} on={on}
              onPress={() => app.updateSettings({ modules: on ? app.settings.modules.filter((x) => x !== m.id) : [...app.settings.modules, m.id] })} />;
          })}
        </View>
      </Section>

      <Section title="Check-ins">
        <Muted style={{ marginBottom: space.m }}>Leave a time empty to turn that check-in off.</Muted>
        <View style={{ flexDirection: "row", gap: space.s }}>
          <View style={{ flex: 1 }}><Field label="Morning" value={checkins.morning ?? ""} onChangeText={(v) => setCheckins({ ...checkins, morning: v || null })} placeholder="07:30" /></View>
          <View style={{ flex: 1 }}><Field label="Midday" value={checkins.midday ?? ""} onChangeText={(v) => setCheckins({ ...checkins, midday: v || null })} placeholder="13:00" /></View>
          <View style={{ flex: 1 }}><Field label="Evening" value={checkins.evening ?? ""} onChangeText={(v) => setCheckins({ ...checkins, evening: v || null })} placeholder="20:30" /></View>
        </View>
        {app.settings.modules.includes("groceries") && (
          <View style={{ flexDirection: "row", gap: space.s }}>
            <View style={{ flex: 1 }}><Field label="Friday list at" value={checkins.fridayList ?? ""} onChangeText={(v) => setCheckins({ ...checkins, fridayList: v || null })} placeholder="08:00" /></View>
            <View style={{ flex: 1 }}><Field label="Monthly list on day" keyboardType="number-pad" value={String(checkins.monthlyListDay)} onChangeText={(v) => setCheckins({ ...checkins, monthlyListDay: Math.min(28, Math.max(1, Number(v) || 1)) })} /></View>
          </View>
        )}
        <Button label="Save check-ins" onPress={async () => { await ensurePermission(); await app.updateSettings({ checkins }); }} />
        {Platform.OS === "web" ? <Muted v="tiny" style={{ marginTop: space.s }}>Reminders arrive on the phone app. Browsers can't schedule them while closed.</Muted> : null}
      </Section>

      {app.settings.modules.includes("groceries") && (
        <Section title="Budgets">
          <View style={{ flexDirection: "row", gap: space.s }}>
            <View style={{ flex: 1 }}><Field label="Monthly groceries ₹" keyboardType="number-pad" value={String(budgets.monthlyGroceryInr)} onChangeText={(v) => setBudgets({ ...budgets, monthlyGroceryInr: Number(v) || 0 })} /></View>
            <View style={{ flex: 1 }}><Field label="Weekly veggies ₹" keyboardType="number-pad" value={String(budgets.weeklyVegInr)} onChangeText={(v) => setBudgets({ ...budgets, weeklyVegInr: Number(v) || 0 })} /></View>
          </View>
          <Button label="Save budgets" onPress={() => app.updateProfile({ budgets })} />
        </Section>
      )}

      <Section title="Usage this month">
        <Sheet style={{ paddingVertical: space.m }}>
          {totalTokens === 0 ? <Muted>No AI calls yet this month.</Muted> : Object.entries(usage ?? {}).map(([f, u]) => (
            <View key={f} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <T v="small">{f.replace("_", " ")}</T><Muted>{u.calls} calls · {Math.round((u.tokensIn + u.tokensOut) / 1000)}k tokens</Muted>
            </View>
          ))}
        </Sheet>
        <Muted v="tiny" style={{ marginTop: space.xs }}>Check your provider's pricing page to turn tokens into rupees.</Muted>
      </Section>

      <AppLockSettings />

      <Section title="Your data">
        <Muted style={{ marginBottom: space.m }}>All data lives on this device. Only the text needed for a request goes to {PROVIDERS[app.settings.provider].label}, and VEDA asks it not to store the request where the provider allows this.</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
          <Button kind="quiet" icon="qr-code-outline" label="Move or back up" onPress={() => router.push("/move")} />
          <Button kind="quiet" icon="download-outline" label="Export as readable file" onPress={async () => shareAny(JSON.stringify(await app.store.exportAll(), null, 2), "VEDA export")} />
          {!confirmWipe ? <Button kind="quiet" icon="trash-outline" label="Delete everything" onPress={() => setConfirmWipe(true)} /> :
            <Button kind="danger" label="Yes, delete all data and keys" onPress={async () => { await app.wipeEverything(); router.replace("/onboarding"); }} />}
        </View>
      </Section>
    </Screen>
  );
}
