// Encryption for backups and device-to-device moves, in pure JavaScript so it runs
// the same on phones and in browsers: AES-256-GCM (@noble/ciphers), scrypt key
// derivation (@noble/hashes) and raw deflate (pako).
import { gcm } from "@noble/ciphers/aes";
import { scryptAsync } from "@noble/hashes/scrypt";
import { sha256 } from "@noble/hashes/sha256";
import pako from "pako";
import { Platform } from "react-native";
import * as ExpoCrypto from "expo-crypto";
import type { TransferCrypto } from "@veda/core";

function random(n: number): Uint8Array {
  if (Platform.OS === "web") return globalThis.crypto.getRandomValues(new Uint8Array(n));
  return ExpoCrypto.getRandomBytes(n);
}

export const appCrypto: TransferCrypto = {
  // N = 2^15 keeps phones responsive (a second or two) while making guessing slow.
  deriveKey: (secret, salt) => scryptAsync(new TextEncoder().encode(secret.normalize("NFKC")), salt, { N: 2 ** 15, r: 8, p: 1, dkLen: 32 }),
  encrypt: async (key, nonce, data) => gcm(key, nonce).encrypt(data),
  decrypt: async (key, nonce, data) => gcm(key, nonce).decrypt(data),
  random,
  deflate: (d) => pako.deflateRaw(d, { level: 9 }),
  inflate: (d) => pako.inflateRaw(d),
};

export const randomId = (n = 6) => Array.from(random(n), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

/** Salted hash for the web app-lock PIN (the PIN itself is never stored). */
export function hashPin(pin: string, salt: string): string {
  return Array.from(sha256(new TextEncoder().encode(`${salt}:${pin}`)), (b) => b.toString(16).padStart(2, "0")).join("");
}
