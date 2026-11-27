import type { Collection } from "./model.ts";

/** Storage contract. The app implements it on SQLite (phone) or IndexedDB-backed
 *  SQLite (web); tests and previews use MemoryStore. */
export interface Store {
  get<T extends { id: string }>(col: Collection, id: string): Promise<T | null>;
  list<T extends { id: string }>(col: Collection): Promise<T[]>;
  put<T extends { id: string }>(col: Collection, item: T): Promise<T>;
  remove(col: Collection, id: string): Promise<void>;
  getSetting<T>(key: string, fallback: T): Promise<T>;
  setSetting<T>(key: string, value: T): Promise<void>;
  clearAll(): Promise<void>;
}

export class MemoryStore implements Store {
  private data = new Map<string, Map<string, unknown>>();
  private settings = new Map<string, unknown>();

  private col(c: Collection) {
    let m = this.data.get(c);
    if (!m) { m = new Map(); this.data.set(c, m); }
    return m;
  }
  async get<T extends { id: string }>(c: Collection, id: string) {
    const v = this.col(c).get(id);
    return v ? (structuredClone(v) as T) : null;
  }
  async list<T extends { id: string }>(c: Collection) {
    return [...this.col(c).values()].map((v) => structuredClone(v) as T);
  }
  async put<T extends { id: string }>(c: Collection, item: T) {
    this.col(c).set(item.id, structuredClone(item));
    return item;
  }
  async remove(c: Collection, id: string) { this.col(c).delete(id); }
  async getSetting<T>(key: string, fallback: T) {
    return this.settings.has(key) ? (structuredClone(this.settings.get(key)) as T) : fallback;
  }
  async setSetting<T>(key: string, value: T) { this.settings.set(key, structuredClone(value)); }
  async clearAll() { this.data.clear(); this.settings.clear(); }

  /** Export everything as plain JSON (used by "Export my data"). */
  async dump(): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = { settings: Object.fromEntries(this.settings) };
    for (const [k, v] of this.data) out[k] = [...v.values()];
    return out;
  }
}

let counter = 0;
export function newId(prefix = ""): string {
  const g = (globalThis as any).crypto;
  if (g?.randomUUID) return prefix + g.randomUUID();
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export interface ChangeBatch { label: string; at: string; changes: { col: Collection; id: string; before: unknown | null }[] }

/** Wraps a Store and remembers what each batch of changes overwrote, so VEDA's
 *  actions (a chat turn, saving a brain dump, re-planning the day) can be undone. */
export class UndoableStore implements Store {
  private inner: Store;
  private open: ChangeBatch | null = null;
  private history: ChangeBatch[] = [];
  constructor(inner: Store) { this.inner = inner; }

  begin(label: string, at: string) { if (!this.open) this.open = { label, at, changes: [] }; }
  end(): ChangeBatch | null {
    const b = this.open; this.open = null;
    if (b && b.changes.length) { this.history.push(b); if (this.history.length > 20) this.history.shift(); return b; }
    return null;
  }
  last(): ChangeBatch | null { return this.history[this.history.length - 1] ?? null; }
  async undo(): Promise<ChangeBatch | null> {
    const b = this.history.pop(); if (!b) return null;
    for (const c of [...b.changes].reverse()) {
      if (c.before === null) await this.inner.remove(c.col, c.id);
      else await this.inner.put(c.col, c.before as { id: string });
    }
    return b;
  }
  private async record(col: Collection, id: string) {
    if (!this.open || this.open.changes.some((c) => c.col === col && c.id === id)) return;
    this.open.changes.push({ col, id, before: await this.inner.get(col, id) });
  }
  get<T extends { id: string }>(c: Collection, id: string) { return this.inner.get<T>(c, id); }
  list<T extends { id: string }>(c: Collection) { return this.inner.list<T>(c); }
  async put<T extends { id: string }>(c: Collection, item: T) { await this.record(c, item.id); return this.inner.put(c, item); }
  async remove(c: Collection, id: string) { await this.record(c, id); return this.inner.remove(c, id); }
  getSetting<T>(k: string, f: T) { return this.inner.getSetting(k, f); }
  setSetting<T>(k: string, v: T) { return this.inner.setSetting(k, v); }
  clearAll() { this.history = []; this.open = null; return this.inner.clearAll(); }
}
