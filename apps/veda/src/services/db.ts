// SQLite-backed Store (expo-sqlite works on iOS, Android and web).
// One generic records table keyed by collection keeps migrations trivial; the
// logical tables are described in docs/SPEC.md → Data model.
import * as SQLite from "expo-sqlite";
import type { Collection, Store } from "@veda/core";

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS records (col TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, updated TEXT NOT NULL, PRIMARY KEY (col, id));
CREATE INDEX IF NOT EXISTS records_col ON records(col);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, json TEXT NOT NULL);
`;

export class SqliteStore implements Store {
  private db: SQLite.SQLiteDatabase;
  private constructor(db: SQLite.SQLiteDatabase) { this.db = db; }

  static async open(name = "veda.db"): Promise<SqliteStore> {
    const db = await SQLite.openDatabaseAsync(name);
    await db.execAsync(SCHEMA);
    return new SqliteStore(db);
  }

  async get<T extends { id: string }>(col: Collection, id: string): Promise<T | null> {
    const row = await this.db.getFirstAsync<{ json: string }>("SELECT json FROM records WHERE col = ? AND id = ?", [col, id]);
    return row ? (JSON.parse(row.json) as T) : null;
  }
  async list<T extends { id: string }>(col: Collection): Promise<T[]> {
    const rows = await this.db.getAllAsync<{ json: string }>("SELECT json FROM records WHERE col = ?", [col]);
    return rows.map((r) => JSON.parse(r.json) as T);
  }
  async put<T extends { id: string }>(col: Collection, item: T): Promise<T> {
    await this.db.runAsync("INSERT OR REPLACE INTO records (col, id, json, updated) VALUES (?, ?, ?, ?)", [col, item.id, JSON.stringify(item), new Date().toISOString()]);
    return item;
  }
  async remove(col: Collection, id: string) { await this.db.runAsync("DELETE FROM records WHERE col = ? AND id = ?", [col, id]); }
  async getSetting<T>(key: string, fallback: T): Promise<T> {
    const row = await this.db.getFirstAsync<{ json: string }>("SELECT json FROM settings WHERE key = ?", [key]);
    return row ? (JSON.parse(row.json) as T) : fallback;
  }
  async setSetting<T>(key: string, value: T) { await this.db.runAsync("INSERT OR REPLACE INTO settings (key, json) VALUES (?, ?)", [key, JSON.stringify(value)]); }
  async clearAll() { await this.db.execAsync("DELETE FROM records; DELETE FROM settings;"); }

  async exportAll(): Promise<Record<string, unknown>> {
    const rows = await this.db.getAllAsync<{ col: string; json: string }>("SELECT col, json FROM records ORDER BY col");
    const settings = await this.db.getAllAsync<{ key: string; json: string }>("SELECT key, json FROM settings");
    const out: Record<string, unknown[]> = {};
    for (const r of rows) (out[r.col] ??= []).push(JSON.parse(r.json));
    return { exportedAt: new Date().toISOString(), settings: Object.fromEntries(settings.map((s) => [s.key, JSON.parse(s.json)])), ...out };
  }
}
