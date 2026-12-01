import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import * as nodeCrypto from "node:crypto";
import {
  MemoryStore, Veda, buildPackage, applyPackage, sealPackage, openPackage, toFrames, FrameCollector, toB64url, fromB64url,
  backupFileText, readBackupFile, readVedaFile, makeMoveCode, normaliseMoveCode, packageSummary, type TransferCrypto, type Clock,
} from "../src/index.ts";

// Node stand-in for the app's crypto (the app uses @noble AES-GCM + scrypt and pako).
const subtle = globalThis.crypto.subtle;
const cr: TransferCrypto = {
  async deriveKey(secret, salt) { return new Uint8Array(nodeCrypto.scryptSync(secret, salt, 32, { N: 2 ** 14, r: 8, p: 1 })); },
  async encrypt(key, nonce, data) { const k = await subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]); return new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv: nonce }, k, data)); },
  async decrypt(key, nonce, data) { const k = await subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]); return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv: nonce }, k, data)); },
  random: (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
  deflate: (d) => new Uint8Array(deflateRawSync(d)),
  inflate: (d) => new Uint8Array(inflateRawSync(d)),
};


const clock: Clock = { now: () => new Date("2026-11-27T16:00:00Z"), tz: "Asia/Kolkata" };

async function sample() {
  const v = new Veda(new MemoryStore(), clock);
  await v.saveProfile({ name: "Bhavana" });
  await v.saveSettings({ onboarded: true });
  await v.addTask({ title: "Pay school fees", due: "2026-12-10" });
  await v.life.addBill({ name: "BESCOM", category: "electricity", nextDue: "2026-12-05", amountInr: 1800 });
  const m = await v.createMeeting({ title: "Sprint sync", transcript: "a long transcript ".repeat(500), audioUri: "file:///rec.m4a" });
  await v.saveMinutes(m.id, { summary: "Agreed release", decisions: [], actions: [], openQuestions: [] }, "Bhavana");
  return v;
}

test("base64url round-trips any bytes", () => {
  for (const len of [0, 1, 2, 3, 4, 100, 1001]) {
    const b = new Uint8Array(len).map((_, i) => (i * 37 + 11) & 255);
    assert.deepEqual(fromB64url(toB64url(b)), b);
  }
});

test("package leaves out keys, audio and (by default) transcripts that have minutes", async () => {
  const v = await sample();
  const pkg = await buildPackage(v.store, v.now());
  assert.equal(pkg.counts.tasks, 1);
  const mt = (pkg.collections.meetings as any[])[0];
  assert.equal(mt.transcript, "");
  assert.equal(mt.audioUri, null);
  assert.ok(!JSON.stringify(pkg).includes("sk-"));
  assert.equal(packageSummary(pkg), "1 tasks, 1 meetings, 1 bills");
  const full = await buildPackage(v.store, v.now(), { includeTranscripts: true });
  assert.ok((full.collections.meetings as any[])[0].transcript.length > 1000);
});

test("sealed backup opens only with the right password and detects tampering", async () => {
  const v = await sample();
  const sealed = await sealPackage(await buildPackage(v.store, v.now()), "correct horse", cr);
  const file = backupFileText(sealed, v.now());
  const back = await openPackage(readBackupFile(file), "correct horse", cr);
  assert.equal(back.counts.bills, 1);
  await assert.rejects(openPackage(sealed, "wrong", cr), /Wrong password/);
  const bad = sealed.slice(); bad[bad.length - 5]! ^= 1;
  await assert.rejects(openPackage(bad, "correct horse", cr), /Wrong password or code, or the backup is damaged/);
  assert.throws(() => readBackupFile("{}"), /isn't a VEDA file/);
});

test("QR frames reassemble in any order, ignoring repeats and other sessions", async () => {
  const v = await sample();
  const sealed = await sealPackage(await buildPackage(v.store, v.now(), { includeTranscripts: true }), "K7P2-9QXD", cr);
  const frames = toFrames(sealed, "abc123", 300);
  assert.ok(frames.length > 1);
  const c = new FrameCollector();
  const shuffled = [...frames].reverse();
  assert.equal(c.add("VEDA1|other|0|9|AAAA"), true); // first session seen wins…
  const c2 = new FrameCollector();
  for (const f of [...shuffled, ...shuffled]) c2.add(f);
  assert.equal(c2.done, true);
  assert.equal(c2.missing().length, 0);
  assert.equal(c2.add("VEDA1|zzz|0|1|AA"), false, "other sessions are ignored");
  assert.deepEqual(c2.assemble(), sealed);
  assert.equal((await openPackage(c2.assemble(), normaliseMoveCode("k7p2 9qxd"), cr)).counts.tasks, 1);
  assert.equal(c.done, false);
});

test("move files open with the move code and say what they are", async () => {
  const v = await sample();
  const code = makeMoveCode((n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
  const text = backupFileText(await sealPackage(await buildPackage(v.store, v.now()), code, cr), v.now(), "move");
  const f = readVedaFile(text);
  assert.equal(f.kind, "move");
  assert.ok(JSON.parse(text).howToOpen.includes("Open a VEDA file"));
  assert.equal((await openPackage(f.sealed, normaliseMoveCode(code.toLowerCase()), cr)).counts.tasks, 1);
  assert.equal(readVedaFile(backupFileText(f.sealed, v.now())).kind, "backup");
  assert.throws(() => readVedaFile('{"app":"VEDA","kind":"other","data":"x"}'), /isn't a VEDA file/);
});

test("move codes are 8 unambiguous characters", () => {
  const code = makeMoveCode((n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
  assert.match(code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  assert.equal(normaliseMoveCode(code.toLowerCase().replace("-", " ")), code);
});

test("merge keeps local-only items and local transcripts; replace mirrors the sender", async () => {
  const phone = await sample();
  const pkg = await buildPackage(phone.store, phone.now());
  const laptop = new Veda(new MemoryStore(), clock);
  await laptop.saveSettings({ onboarded: true, provider: "gemini" });
  await laptop.addTask({ title: "Laptop-only task" });
  const r = await applyPackage(laptop.store, pkg, "merge");
  assert.ok(r.items >= 3);
  assert.deepEqual((await laptop.tasks()).map((t) => t.title).sort(), ["Laptop-only task", "Pay school fees"]);
  assert.equal((await laptop.settings()).provider, "gemini", "merge keeps this device's settings");
  // Merging back onto the phone keeps the phone's own transcript and audio.
  await applyPackage(phone.store, pkg, "merge");
  const mt = (await phone.meetings())[0]!;
  assert.ok(mt.transcript.length > 1000 && mt.audioUri === "file:///rec.m4a");
  // Replace makes the laptop an exact copy.
  await applyPackage(laptop.store, pkg, "replace");
  assert.deepEqual((await laptop.tasks()).map((t) => t.title), ["Pay school fees"]);
  assert.equal((await laptop.profile()).name, "Bhavana");
  await assert.rejects(applyPackage(laptop.store, { ...pkg, version: 2 as any }, "merge"), /newer version/);
});

test("a typical household's data fits in a quick QR transfer", async () => {
  const v = await sample();
  for (let i = 0; i < 150; i++) await v.addTask({ title: `Task number ${i} with a reasonably long title`, notes: "some notes here" });
  for (let i = 0; i < 40; i++) await v.life.addVoiceNote(`Voice note ${i}: remember to call the school about the annual day costume and fees`);
  const sealed = await sealPackage(await buildPackage(v.store, v.now()), "K7P2-9QXD", cr);
  const frames = toFrames(sealed, "s1");
  assert.ok(frames.length < 40, `expected under 40 QR codes, got ${frames.length}`);
});
