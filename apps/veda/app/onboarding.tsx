import React, { useState } from "react";
import { Linking, View } from "react-native";
import { useRouter } from "expo-router";
import { PROVIDERS, detectProvider, testKey, type Diet, type Lang, type ModuleId, type ProviderId, type Region } from "@veda/core";
import { useApp } from "../src/state/AppContext";
import { Banner, Button, Chip, Field, Muted, Screen, Section, T } from "../src/ui/kit";
import { space, useTheme } from "../src/ui/theme";
import { ensurePermission } from "../src/services/notify";
import { keyStorageIsSecure } from "../src/services/keys";

const STEPS = ["welcome", "key", "modules", "you", "home"] as const;
type Step = (typeof STEPS)[number];

const MODULES: { id: ModuleId; label: string; hint: string }[] = [
  { id: "meetings", label: "Meetings", hint: "Record, get minutes, share" },
  { id: "baby", label: "Baby", hint: "Routine, logs, meals, vaccines" },
  { id: "groceries", label: "Groceries", hint: "Monthly list, Friday veggies, budget" },
  { id: "home", label: "Home", hint: "Bills, household help, family medicines" },
  { id: "family", label: "Family", hint: "Birthdays, school events, festivals" },
  { id: "growth", label: "For you", hint: "Habits, me-time, goals, journal" },
  { id: "career", label: "Job search", hint: "Track applications" },
];

export default function Onboarding() {
  const app = useApp();
  const router = useRouter();
  const t = useTheme();
  const [step, setStep] = useState<Step>("welcome");
  const [provider, setProvider] = useState<ProviderId>(app.settings.provider);
  const [key, setKey] = useState("");
  const [testing, setTesting] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [modules, setModules] = useState<ModuleId[]>(app.settings.modules.filter((m) => m !== "core"));
  const [p, setP] = useState(app.profile);
  const [babyName, setBabyName] = useState("");
  const [babyDob, setBabyDob] = useState("");
  const [busy, setBusy] = useState(false);

  const idx = STEPS.indexOf(step);
  const next = () => setStep(STEPS[Math.min(STEPS.length - 1, idx + 1)]!);
  const back = () => setStep(STEPS[Math.max(0, idx - 1)]!);

  async function checkKey() {
    setTesting(true); setKeyError(null);
    const info = PROVIDERS[provider];
    const r = await testKey({ provider, apiKey: key.trim(), model: info.defaultModel });
    setTesting(false);
    if (!r.ok) { setKeyError(r.error); return; }
    setModels(r.models);
    await app.setKey(provider, key);
    const model = r.models.includes(info.defaultModel) ? info.defaultModel : r.models[0] ?? info.defaultModel;
    await app.updateSettings({ provider, model, fastModel: r.models.includes(info.fastModel) ? info.fastModel : model });
    next();
  }

  async function finish() {
    setBusy(true);
    try {
      await app.updateProfile(p);
      const mods: ModuleId[] = ["core", "tasks", ...modules];
      if (modules.includes("baby") && babyName.trim() && /^\d{4}-\d{2}-\d{2}$/.test(babyDob)) {
        await app.veda.saveBaby({ name: babyName.trim(), dob: babyDob, feeding: "mixed", allergies: [] });
      }
      await ensurePermission();
      await app.updateSettings({ modules: mods, onboarded: true });
      router.replace("/");
    } finally { setBusy(false); }
  }

  const progress = (
    <View style={{ flexDirection: "row", gap: 6, marginBottom: space.xl }} accessibilityLabel={`Step ${idx + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => <View key={s} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= idx ? t.primary : t.line }} />)}
    </View>
  );

  return (
    <Screen bottomInset={48}>
      {progress}
      {step === "welcome" && (
        <View style={{ gap: space.l }}>
          <T v="hero">Your day, sorted out loud.</T>
          <T>VEDA listens to what's on your mind, plans your day around work, baby and home, writes your meeting minutes, and keeps the groceries inside budget.</T>
          <Banner text="Everything stays on this device. The only thing that leaves it is text sent to the AI provider you choose, using your own key." />
          <Button kind="accent" label="Get started" onPress={next} />
          <Button kind="quiet" icon="qr-code-outline" label="Already use VEDA on another device? Move your data here" onPress={() => router.push("/move")} />
        </View>
      )}

      {step === "key" && (
        <View>
          <T v="h1">Connect your AI</T>
          <Muted style={{ marginBottom: space.l }}>VEDA works with your own key. You pay the provider directly, usually a few rupees a day.</Muted>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.l }}>
            {(Object.keys(PROVIDERS) as ProviderId[]).map((id) => <Chip key={id} label={PROVIDERS[id].label} on={provider === id} onPress={() => setProvider(id)} />)}
          </View>
          <Field label="API key" value={key} placeholder={PROVIDERS[provider].keyHint} autoCapitalize="none" autoCorrect={false} secureTextEntry
            onChangeText={(v) => { setKey(v); const d = detectProvider(v); if (d) setProvider(d); }}
            hint={keyStorageIsSecure ? "Stored in your phone's secure keychain." : "In a browser the key is kept in this browser's storage. Use the phone app for keychain protection."} />
          <Button kind="quiet" small icon="open-outline" label={`Get a ${PROVIDERS[provider].label} key`} onPress={() => Linking.openURL(PROVIDERS[provider].keyUrl)} style={{ alignSelf: "flex-start", marginBottom: space.l }} />
          {keyError ? <Banner tone="bad" text={keyError} /> : null}
          <View style={{ flexDirection: "row", gap: space.s, marginTop: space.l }}>
            <Button kind="quiet" label="Back" onPress={back} />
            <Button style={{ flex: 1 }} label={testing ? "Checking your key" : "Check key and continue"} busy={testing} disabled={key.trim().length < 10} onPress={checkKey} />
          </View>
          {models.length ? <Muted v="tiny" style={{ marginTop: space.s }}>{models.length} models available</Muted> : null}
        </View>
      )}

      {step === "modules" && (
        <View>
          <T v="h1">What should VEDA help with?</T>
          <Muted style={{ marginBottom: space.l }}>Tasks and voice capture are always on. Change this any time in Settings.</Muted>
          <View style={{ gap: space.s }}>
            {MODULES.map((m) => {
              const sel = modules.includes(m.id);
              return (
                <Chip key={m.id} icon={sel ? "checkmark-circle" : "ellipse-outline"} label={`${m.label} · ${m.hint}`} on={sel}
                  onPress={() => setModules(sel ? modules.filter((x) => x !== m.id) : [...modules, m.id])} />
              );
            })}
          </View>
          <View style={{ flexDirection: "row", gap: space.s, marginTop: space.xl }}>
            <Button kind="quiet" label="Back" onPress={back} />
            <Button style={{ flex: 1 }} label="Continue" onPress={next} />
          </View>
        </View>
      )}

      {step === "you" && (
        <View>
          <T v="h1">About your day</T>
          <Muted style={{ marginBottom: space.l }}>VEDA plans around these times.</Muted>
          <Field label="Your name" value={p.name} onChangeText={(name) => setP({ ...p, name })} placeholder="e.g. Bhavana" />
          <View style={{ flexDirection: "row", gap: space.m }}>
            <View style={{ flex: 1 }}><Field label="Wake up" value={p.wakeTime} onChangeText={(wakeTime) => setP({ ...p, wakeTime })} placeholder="06:30" /></View>
            <View style={{ flex: 1 }}><Field label="Sleep" value={p.sleepTime} onChangeText={(sleepTime) => setP({ ...p, sleepTime })} placeholder="22:30" /></View>
          </View>
          <View style={{ flexDirection: "row", gap: space.m }}>
            <View style={{ flex: 1 }}><Field label="Work starts" value={p.workStart} onChangeText={(workStart) => setP({ ...p, workStart })} /></View>
            <View style={{ flex: 1 }}><Field label="Work ends" value={p.workEnd} onChangeText={(workEnd) => setP({ ...p, workEnd })} /></View>
          </View>
          <Section title="Language">
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s }}>
              {([["en-IN", "English"], ["hi-IN", "हिन्दी"], ["kn-IN", "ಕನ್ನಡ"], ["ta-IN", "தமிழ்"], ["te-IN", "తెలుగు"]] as [Lang, string][]).map(([l, label]) => (
                <Chip key={l} label={label} on={p.language === l} onPress={() => setP({ ...p, language: l })} />
              ))}
            </View>
          </Section>
          <View style={{ flexDirection: "row", gap: space.s, marginTop: space.xl }}>
            <Button kind="quiet" label="Back" onPress={back} />
            <Button style={{ flex: 1 }} label="Continue" disabled={!p.name.trim()} onPress={next} />
          </View>
        </View>
      )}

      {step === "home" && (
        <View>
          <T v="h1">Your home</T>
          <Muted style={{ marginBottom: space.l }}>Used to size grocery lists and plan meals.</Muted>
          <View style={{ flexDirection: "row", gap: space.m }}>
            <View style={{ flex: 1 }}><Field label="Adults" keyboardType="number-pad" value={String(p.household.adults)} onChangeText={(v) => setP({ ...p, household: { ...p.household, adults: Number(v) || 0 } })} /></View>
            <View style={{ flex: 1 }}><Field label="Children over 2" keyboardType="number-pad" value={String(p.household.children)} onChangeText={(v) => setP({ ...p, household: { ...p.household, children: Number(v) || 0 } })} /></View>
          </View>
          <T v="small" style={{ fontWeight: "600", marginBottom: space.xs }}>Food at home</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
            {([["veg", "Vegetarian"], ["egg", "Eggetarian"], ["nonveg", "Non-veg"], ["jain", "Jain"]] as [Diet, string][]).map(([d, label]) => (
              <Chip key={d} label={label} on={p.household.diet === d} onPress={() => setP({ ...p, household: { ...p.household, diet: d } })} />
            ))}
          </View>
          <T v="small" style={{ fontWeight: "600", marginBottom: space.xs }}>Cooking style</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.s, marginBottom: space.m }}>
            {([["south", "South"], ["north", "North"], ["west", "West"], ["east", "East"]] as [Region, string][]).map(([r, label]) => (
              <Chip key={r} label={label} on={p.household.region === r} onPress={() => setP({ ...p, household: { ...p.household, region: r } })} />
            ))}
          </View>
          {modules.includes("groceries") && (
            <View style={{ flexDirection: "row", gap: space.m }}>
              <View style={{ flex: 1 }}><Field label="Monthly groceries (₹)" keyboardType="number-pad" value={String(p.budgets.monthlyGroceryInr)} onChangeText={(v) => setP({ ...p, budgets: { ...p.budgets, monthlyGroceryInr: Number(v) || 0 } })} /></View>
              <View style={{ flex: 1 }}><Field label="Weekly veggies (₹)" keyboardType="number-pad" value={String(p.budgets.weeklyVegInr)} onChangeText={(v) => setP({ ...p, budgets: { ...p.budgets, weeklyVegInr: Number(v) || 0 } })} /></View>
            </View>
          )}
          {modules.includes("baby") && (
            <View style={{ flexDirection: "row", gap: space.m }}>
              <View style={{ flex: 1 }}><Field label="Baby's name" value={babyName} onChangeText={setBabyName} /></View>
              <View style={{ flex: 1 }}><Field label="Date of birth" value={babyDob} onChangeText={setBabyDob} placeholder="2026-05-10" hint="YYYY-MM-DD" /></View>
            </View>
          )}
          <View style={{ flexDirection: "row", gap: space.s, marginTop: space.l }}>
            <Button kind="quiet" label="Back" onPress={back} />
            <Button style={{ flex: 1 }} kind="accent" label="Start using VEDA" busy={busy} onPress={finish} />
          </View>
        </View>
      )}
    </Screen>
  );
}
