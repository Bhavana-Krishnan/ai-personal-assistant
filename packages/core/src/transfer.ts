// Moving data between devices without a server: an encrypted package that can be
// saved as a backup file or shown as a sequence of QR codes for another device's
// camera. The platform supplies compression, encryption and randomness, so this
// module stays dependency-free and testable.
import type { Collection } from "./model.ts";
import type { Store } from "./store.ts";

export const ALL_COLLECTIONS: Collection[] = [
  "memory", "tasks", "events", "notes", "meetings", "babies", "baby_logs", "baby_routine", "vaccines", "meals", "pantry",
  "grocery_lists", "spends", "applications", "chat", "usage", "bills", "helpers", "people", "family_events", "meds", "habits", "goals", "waiting",
];
const SETTING_KEYS = ["settings", "profile"];

export interface TransferCrypto {
  /** 32-byte key from a password or move code (scrypt or similar, slow on purpose). */
  deriveKey(secret: string, salt: Uint8Array): Promise<Uint8Array>;
  /** Authenticated encryption (AES-256-GCM). Must throw if the data was changed. */
  encrypt(key: Uint8Array, nonce: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  decrypt(key: Uint8Array, nonce: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  random(n: number): Uint8Array;
  deflate(data: Uint8Array): Uint8Array;
  inflate(data: Uint8Array): Uint8Array;
}

export interface PackageOptions {
  /** Meeting transcripts can be large; minutes are always kept. */
  includeTranscripts?: boolean;
  includeChat?: boolean;
}

export interface VedaPackage {
  format: "veda-data";
  version: 1;
  createdAt: string;
  settings: Record<string, unknown>;
  collections: Partial<Record<Collection, { id: string }[]>>;
  counts: Partial<Record<Collection, number>>;
}

export async function buildPackage(store: Store, createdAt: string, opts: PackageOptions = {}): Promise<VedaPackage> {
  const collections: VedaPackage["collections"] = {};
  const counts: VedaPackage["counts"] = {};
  for (const c of ALL_COLLECTIONS) {
    if (c === "chat" && !opts.includeChat) continue;
    if (c === "usage") continue;
    let rows = await store.list<{ id: string }>(c);
    if (c === "meetings" && !opts.includeTranscripts) rows = rows.map((m: any) => ({ ...m, transcript: m.minutes ? "" : m.transcript, audioUri: null }));
    else if (c === "meetings") rows = rows.map((m: any) => ({ ...m, audioUri: null })); // audio files stay on the device they were recorded on
    if (rows.length) { collections[c] = rows; counts[c] = rows.length; }
  }
  const settings: Record<string, unknown> = {};
  for (const k of SETTING_KEYS) {
    const v = await store.getSetting<unknown>(k, undefined);
    if (v !== undefined) settings[k] = v;
  }
  // API keys are never part of a package; they live in the OS keychain.
  return { format: "veda-data", version: 1, createdAt, settings, collections, counts };
}

export type ApplyMode = "merge" | "replace";

/** merge: incoming items are added or overwrite the same id, local-only items stay, local settings stay.
 *  replace: this device ends up with exactly the incoming data and settings. */
export async function applyPackage(store: Store, pkg: VedaPackage, mode: ApplyMode): Promise<{ items: number }> {
  if (pkg.format !== "veda-data" || pkg.version !== 1) throw new Error("This isn't a VEDA backup, or it's from a newer version of VEDA.");
  if (mode === "replace") {
    for (const c of ALL_COLLECTIONS) for (const r of await store.list<{ id: string }>(c)) await store.remove(c, r.id);
  }
  let items = 0;
  for (const [c, rows] of Object.entries(pkg.collections) as [Collection, { id: string }[]][]) {
    if (!ALL_COLLECTIONS.includes(c) || !Array.isArray(rows)) continue;
    for (const r of rows) {
      if (!r || typeof r.id !== "string") continue;
      if (mode === "merge" && c === "meetings") {
        const local = await store.get<any>(c, r.id);
        if (local?.transcript && !(r as any).transcript) (r as any).transcript = local.transcript; // keep a transcript only this device has
        if (local?.audioUri) (r as any).audioUri = local.audioUri;
      }
      await store.put(c, r); items++;
    }
  }
  if (mode === "replace") for (const [k, v] of Object.entries(pkg.settings)) await store.setSetting(k, v);
  else {
    // Keep this device's settings but take the profile if this device was never set up.
    const local = await store.getSetting<any>("settings", {});
    if (!local.onboarded) for (const [k, v] of Object.entries(pkg.settings)) await store.setSetting(k, v);
  }
  return { items };
}

// ── encryption envelope ────────────────────────────────────────────────────────

const MAGIC = [0x56, 0x45, 0x44, 0x41]; // "VEDA"
const te = new TextEncoder(), td = new TextDecoder();

export async function sealPackage(pkg: VedaPackage, secret: string, cr: TransferCrypto): Promise<Uint8Array> {
  const salt = cr.random(16), nonce = cr.random(12);
  const key = await cr.deriveKey(secret, salt);
  const body = await cr.encrypt(key, nonce, cr.deflate(te.encode(JSON.stringify(pkg))));
  const out = new Uint8Array(4 + 1 + 16 + 12 + body.length);
  out.set(MAGIC, 0); out[4] = 1; out.set(salt, 5); out.set(nonce, 21); out.set(body, 33);
  return out;
}

export async function openPackage(sealed: Uint8Array, secret: string, cr: TransferCrypto): Promise<VedaPackage> {
  if (sealed.length < 34 || MAGIC.some((b, i) => sealed[i] !== b)) throw new Error("This isn't a VEDA backup file.");
  if (sealed[4] !== 1) throw new Error("This backup is from a newer version of VEDA. Update the app first.");
  const key = await cr.deriveKey(secret, sealed.slice(5, 21));
  let plain: Uint8Array;
  try { plain = await cr.decrypt(key, sealed.slice(21, 33), sealed.slice(33)); }
  catch { throw new Error("Wrong password or code, or the backup is damaged."); }
  return JSON.parse(td.decode(cr.inflate(plain))) as VedaPackage;
}

// ── base64url ──────────────────────────────────────────────────────────────────

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export function toB64url(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : "") + (i + 2 < b.length ? B64[n & 63]! : "");
  }
  return s;
}
export function fromB64url(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9\-_]/g, "");
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const v = [0, 1, 2, 3].map((k) => (i + k < clean.length ? B64.indexOf(clean[i + k]!) : 0));
    if (v.some((x) => x < 0)) throw new Error("Damaged backup text");
    const n = (v[0]! << 18) | (v[1]! << 12) | (v[2]! << 6) | v[3]!;
    out[o++] = (n >> 16) & 255;
    if (i + 2 < clean.length) out[o++] = (n >> 8) & 255;
    if (i + 3 < clean.length) out[o++] = n & 255;
  }
  return out.slice(0, o);
}

// ── backup file ────────────────────────────────────────────────────────────────

export type VedaFileKind = "backup" | "move";

/** "backup" is opened with the user's password; "move" with the 8-character move code. */
export function backupFileText(sealed: Uint8Array, createdAt: string, kind: VedaFileKind = "backup"): string {
  return JSON.stringify({
    app: "VEDA", kind: kind === "move" ? "move-file" : "encrypted-backup", version: 1, createdAt,
    howToOpen: "Open VEDA → More → Move to another device → Open a VEDA file. This file is encrypted; other apps can't read it.",
    data: toB64url(sealed),
  });
}
export function readVedaFile(text: string): { kind: VedaFileKind; createdAt: string; sealed: Uint8Array } {
  let j: any;
  try { j = JSON.parse(text); } catch { throw new Error("This isn't a VEDA file."); }
  if (j?.app !== "VEDA" || !["encrypted-backup", "move-file"].includes(j?.kind) || typeof j.data !== "string") throw new Error("This isn't a VEDA file.");
  return { kind: j.kind === "move-file" ? "move" : "backup", createdAt: String(j.createdAt ?? ""), sealed: fromB64url(j.data) };
}
export function readBackupFile(text: string): Uint8Array { return readVedaFile(text).sealed; }

// ── move codes and QR frames ───────────────────────────────────────────────────

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
/** 8-character one-time code shown on the sending screen (not inside any QR). */
export function makeMoveCode(random: (n: number) => Uint8Array): string {
  const r = random(8);
  const s = Array.from(r, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normaliseMoveCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");

export const FRAME_PREFIX = "VEDA1";
/** Split sealed data into QR-sized text frames: VEDA1|session|index|total|payload */
export function toFrames(sealed: Uint8Array, session: string, chunkChars = 600): string[] {
  const text = toB64url(sealed);
  const total = Math.max(1, Math.ceil(text.length / chunkChars));
  return Array.from({ length: total }, (_, i) => `${FRAME_PREFIX}|${session}|${i}|${total}|${text.slice(i * chunkChars, (i + 1) * chunkChars)}`);
}

/** Collects frames in any order, ignoring repeats and other sessions. */
export class FrameCollector {
  session: string | null = null;
  total = 0;
  private parts = new Map<number, string>();
  add(frame: string): boolean {
    const m = /^VEDA1\|([A-Za-z0-9]+)\|(\d+)\|(\d+)\|([A-Za-z0-9\-_]*)$/.exec(frame.trim());
    if (!m) return false;
    const [, session, idx, tot, payload] = m as unknown as [string, string, string, string, string];
    if (this.session && session !== this.session) return false;
    if (!this.session) { this.session = session; this.total = Number(tot); }
    if (Number(tot) !== this.total) return false;
    const i = Number(idx);
    if (i >= this.total || this.parts.has(i)) return false;
    this.parts.set(i, payload);
    return true;
  }
  get received() { return this.parts.size; }
  get done() { return this.total > 0 && this.parts.size === this.total; }
  /** Indexes still missing, so the sender's loop just needs to come round again. */
  missing(): number[] { return Array.from({ length: this.total }, (_, i) => i).filter((i) => !this.parts.has(i)); }
  assemble(): Uint8Array {
    if (!this.done) throw new Error(`Still missing ${this.total - this.parts.size} of ${this.total} codes`);
    return fromB64url(Array.from({ length: this.total }, (_, i) => this.parts.get(i)!).join(""));
  }
}

/** Rough time for the receiving camera to read all frames at a given speed. */
export function estimateSeconds(frames: number, fps = 4) { return Math.ceil(frames / fps) + 2; }

export function packageSummary(pkg: VedaPackage): string {
  const c = pkg.counts;
  const parts = [
    c.tasks && `${c.tasks} tasks`, c.meetings && `${c.meetings} meetings`, c.notes && `${c.notes} notes`, c.bills && `${c.bills} bills`,
    c.baby_logs && `${c.baby_logs} baby logs`, c.grocery_lists && `${c.grocery_lists} lists`, c.people && `${c.people} people`, c.habits && `${c.habits} habits`,
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : "settings only";
}
