// Browser storage for the web app. expo-sqlite on web needs WebAssembly plus
// cross-origin isolation headers, which most hosts don't send, so the web
// build keeps the same data in this browser's localStorage instead.
import type { Collection, Store } from "@veda/core";

const PREFIX = "veda:";

function ls(): Storage | null {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export class WebStore implements Store {
  private mem = new Map<string, string>(); // fallback when localStorage is blocked

  private read(key: string): string | null { const s = ls(); return s ? s.getItem(PREFIX + key) : this.mem.get(key) ?? null; }
  private write(key: string, v: string) { const s = ls(); if (s) s.setItem(PREFIX + key, v); else this.mem.set(key, v); }

  private col(c: Collection): Record<string, unknown> {
    try { return JSON.parse(this.read(`col:${c}`) ?? "{}"); } catch { return {}; }
  }
  private save(c: Collection, data: Record<string, unknown>) { this.write(`col:${c}`, JSON.stringify(data)); }

  async get<T extends { id: string }>(c: Collection, id: string) { return (this.col(c)[id] as T) ?? null; }
  async list<T extends { id: string }>(c: Collection) { return Object.values(this.col(c)) as T[]; }
  async put<T extends { id: string }>(c: Collection, item: T) { const d = this.col(c); d[item.id] = item; this.save(c, d); return item; }
  async remove(c: Collection, id: string) { const d = this.col(c); delete d[id]; this.save(c, d); }
  async getSetting<T>(key: string, fallback: T) {
    const v = this.read(`set:${key}`);
    if (v === null) return fallback;
    try { return JSON.parse(v) as T; } catch { return fallback; }
  }
  async setSetting<T>(key: string, value: T) { this.write(`set:${key}`, JSON.stringify(value)); }
  async clearAll() {
    const s = ls();
    if (s) { for (let i = s.length - 1; i >= 0; i--) { const k = s.key(i); if (k?.startsWith(PREFIX + "col:") || k?.startsWith(PREFIX + "set:")) s.removeItem(k); } }
    this.mem.clear();
  }
  async exportAll(): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = { exportedAt: new Date().toISOString() };
    const s = ls();
    if (s) for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(PREFIX + "col:")) out[k.slice(PREFIX.length + 4)] = Object.values(JSON.parse(s.getItem(k) ?? "{}"));
    }
    return out;
  }
}
