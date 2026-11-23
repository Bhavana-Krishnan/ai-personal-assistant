import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { useRouter } from "expo-router";
import { PROVIDERS, createProvider, testKey, type ModuleId, type ProviderId } from "@veda/core";
import { useApp, useData } from "../src/state/AppContext";
import { keyStorageIsSecure, loadKey } from "../src/services/keys";
import { ensurePermission } from "../src/services/notify";
import { shareAny } from "../src/services/share";
import { Banner, Button, Chip, Field, IconButton, Muted, Screen, Section, Sheet, T } from "../src/ui/kit";
import { space } from "../src/ui/theme";

const MODULES: { id: ModuleId; label: string }[] = [
  { id: "meetings", label: "Meetings" }, { id: "baby", label: "Baby" }, { id: "groceries", label: "Groceries" }, { id: "career", label: "Job search" },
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
        <IconButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <T v="h1">Settings</T>
      </View>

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

      <Section title="Your data">
        <Muted style={{ marginBottom: space.m }}>All data lives on this device. Only the text needed for a request goes to {PROVIDERS[app.settings.provider].label}, and VEDA asks it not to store the request where the provider allows this.</Muted>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
          <Button kind="quiet" icon="download-outline" label="Export my data" onPress={async () => shareAny(JSON.stringify(await app.store.exportAll(), null, 2), "VEDA export")} />
          {!confirmWipe ? <Button kind="quiet" icon="trash-outline" label="Delete everything" onPress={() => setConfirmWipe(true)} /> :
            <Button kind="danger" label="Yes, delete all data and keys" onPress={async () => { await app.wipeEverything(); router.replace("/onboarding"); }} />}
        </View>
      </Section>
    </Screen>
  );
}
