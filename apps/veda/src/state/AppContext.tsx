import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Veda, createProvider, runAgent, planNotifications, systemClock, PROVIDERS,
  type AppSettings, type ChatMessage, type JobContext, type Profile, type Provider, type ProviderId, type ToolDraft,
} from "@veda/core";
import { openStore, type AppStore } from "../services/openStore";
import { Text, View } from "react-native";
import { loadKey, saveKey, deleteAllKeys } from "../services/keys";
import { reschedule } from "../services/notify";
import { setPhoneOnlineVoice, setWebVoiceEngine } from "../services/voice";

interface Ctx {
  ready: boolean;
  veda: Veda;
  store: AppStore;
  settings: AppSettings;
  profile: Profile;
  hasKey: boolean;
  /** Bumped after any data change so screens can reload. */
  version: number;
  refresh(): void;
  /** Re-read settings and profile from storage (after restoring a backup). */
  reload(): Promise<void>;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  updateProfile(patch: Partial<Profile>): Promise<void>;
  setKey(p: ProviderId, key: string): Promise<void>;
  provider(): Promise<Provider>;
  jobCtx(fast?: boolean): Promise<JobContext>;
  chat(text: string): Promise<{ reply: string; drafts: ToolDraft[] }>;
  chatHistory: ChatMessage[];
  clearChat(): void;
  /** Label of the last undoable change VEDA made, shown in the undo bar. */
  undoLabel: string | null;
  noteUndoable(): void;
  undo(): Promise<void>;
  dismissUndo(): void;
  /** Settings for the web "transcribe with my AI key" voice engine. */
  voiceTranscribe(): Promise<{ provider: ProviderId; apiKey: string } | undefined>;
  wipeEverything(): Promise<void>;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error("useApp outside AppProvider");
  return c;
}

/** Reload data whenever the app's data version changes. */
export function useData<T>(load: (veda: Veda) => Promise<T>, deps: unknown[] = []): [T | undefined, () => void] {
  const { veda, version, ready } = useApp();
  const [data, setData] = useState<T>();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let alive = true;
    load(veda).then((d) => { if (alive) setData(d); }).catch(() => { /* screen shows empty state */ });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, version, tick, ...deps]);
  return [data, () => setTick((x) => x + 1)];
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [store, setStore] = useState<AppStore | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [veda, setVeda] = useState<Veda | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [version, setVersion] = useState(0);
  const history = useRef<ChatMessage[]>([]);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [undoLabel, setUndoLabel] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const s = await openStore();
      const v = new Veda(s, systemClock("Asia/Kolkata"));
      const prof = await v.profile();
      v.clock = systemClock(prof.timezone || "Asia/Kolkata");
      const set = await v.settings();
      setWebVoiceEngine(set.voiceEngine ?? "chrome");
      setPhoneOnlineVoice(!!set.phoneOnlineVoice);
      if (set.modules.includes("family")) await v.life.seedFestivals().catch(() => {});
      setStore(s); setVeda(v); setSettings(set); setProfile(prof);
      setHasKey(!!(await loadKey(set.provider)));
    })().catch((e) => { console.error("VEDA failed to start", e); setBootError(e?.message ?? String(e)); });
  }, []);

  const refresh = useCallback(() => setVersion((x) => x + 1), []);

  // Keep scheduled notifications in step with the data.
  useEffect(() => {
    if (!veda || !settings?.onboarded) return;
    const t = setTimeout(async () => {
      const [tasks, vaccines, bills, helpers, meds, habits, familyDates] = await Promise.all([
        veda.tasks(), veda.vaccines(), veda.life.bills(), veda.life.helpers(), veda.life.meds(), veda.life.habits(), veda.life.upcoming(60),
      ]);
      await reschedule(planNotifications({ prefs: settings.checkins, today: veda.today(), tasks, modules: settings.modules, vaccines, userName: profile?.name, bills, helpers, meds, habits, familyDates }));
    }, 800);
    return () => clearTimeout(t);
  }, [veda, settings, profile?.name, version]);

  const value = useMemo<Ctx | null>(() => {
    if (!veda || !store || !settings || !profile) return null;
    const provider = async (): Promise<Provider> => {
      const key = await loadKey(settings.provider);
      if (!key) throw new Error("Add your AI key in Settings → AI provider first.");
      return createProvider({ provider: settings.provider, apiKey: key, model: settings.model });
    };
    const logUsage = (feature: string, i: number, o: number, model: string) => veda.logUsage(feature, settings.provider, model, i, o).catch(() => {});
    return {
      ready: true, veda, store, settings, profile, hasKey, version, refresh, chatHistory, undoLabel,
      async reload() {
        const [s, p] = await Promise.all([veda.settings(), veda.profile()]);
        setWebVoiceEngine(s.voiceEngine ?? "chrome");
        veda.clock = systemClock(p.timezone || "Asia/Kolkata");
        setSettings(s); setProfile(p); setHasKey(!!(await loadKey(s.provider))); refresh();
      },
      noteUndoable() { const c = veda.lastChange(); setUndoLabel(c ? c.label : null); },
      async undo() { await veda.undo(); setUndoLabel(null); refresh(); },
      dismissUndo() { setUndoLabel(null); },
      async voiceTranscribe() {
        // Prefer a key that can do audio: the current provider if it's OpenAI/Gemini, else any saved one.
        const order: ProviderId[] = [settings.provider, "openai", "gemini"].filter((p, i, a) => p !== "anthropic" && a.indexOf(p) === i) as ProviderId[];
        for (const p of order) { const k = await loadKey(p); if (k) return { provider: p, apiKey: k }; }
        return undefined;
      },
      async updateSettings(patch) {
        const s = await veda.saveSettings(patch); setSettings(s);
        if (patch.voiceEngine) setWebVoiceEngine(patch.voiceEngine);
        if (patch.phoneOnlineVoice !== undefined) setPhoneOnlineVoice(patch.phoneOnlineVoice);
        if (patch.modules?.includes("family")) await veda.life.seedFestivals().catch(() => {});
        if (patch.provider) setHasKey(!!(await loadKey(s.provider))); refresh();
      },
      async updateProfile(patch) { const p = await veda.saveProfile(patch); if (patch.timezone) veda.clock = systemClock(patch.timezone); setProfile(p); refresh(); },
      async setKey(p, key) { await saveKey(p, key.trim()); if (p === settings.provider) setHasKey(!!key.trim()); },
      provider,
      async jobCtx(fast = false) {
        const p = await provider();
        const model = fast ? settings.fastModel || PROVIDERS[settings.provider].fastModel : settings.model;
        return { provider: p, model, onUsage: (f, i, o) => logUsage(f, i, o, model) };
      },
      async chat(text) {
        const p = await provider();
        const r = await runAgent(text, history.current, { provider: p, veda });
        history.current = r.history;
        setChatHistory(r.history);
        logUsage("chat", r.usage.inputTokens, r.usage.outputTokens, settings.model);
        await veda.store.put("chat", { id: `c${Date.now()}u`, role: "user", content: text, created: veda.now() });
        await veda.store.put("chat", { id: `c${Date.now()}a`, role: "assistant", content: r.reply, created: veda.now() });
        if (r.toolsUsed.length) { refresh(); const c = veda.lastChange(); setUndoLabel(c ? c.label : null); }
        return { reply: r.reply, drafts: r.drafts };
      },
      clearChat() { history.current = []; setChatHistory([]); },
      async wipeEverything() {
        await store.clearAll(); await deleteAllKeys(); history.current = []; setChatHistory([]);
        await reschedule([]);
        setSettings(await veda.settings()); setProfile(await veda.profile()); setHasKey(false); refresh();
      },
    };
  }, [veda, store, settings, profile, hasKey, version, refresh, chatHistory, undoLabel]);

  if (bootError) {
    return (
      <View style={{ flex: 1, padding: 24, justifyContent: "center", backgroundColor: "#F5F2EE" }}>
        <Text style={{ fontSize: 20, fontWeight: "700", color: "#2B2420", marginBottom: 8 }}>VEDA couldn't start</Text>
        <Text style={{ fontSize: 15, color: "#2B2420" }}>{bootError}</Text>
        <Text style={{ fontSize: 13, color: "#6B635C", marginTop: 12 }}>Share this message with the developer. Your data has not been changed.</Text>
      </View>
    );
  }
  if (!value) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F5F2EE" }}>
        <Text style={{ fontSize: 28, fontWeight: "700", color: "#2B2420" }}>VEDA</Text>
        <Text style={{ fontSize: 14, color: "#6B635C", marginTop: 6 }}>Getting your day ready…</Text>
      </View>
    );
  }
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
