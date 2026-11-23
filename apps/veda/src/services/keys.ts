// API keys live in the OS secure store (iOS Keychain / Android Keystore).
// Browsers have no keychain, so on web the key is kept in this browser's
// storage and Settings says so plainly.
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import type { ProviderId } from "@veda/core";

const name = (p: ProviderId) => `veda_key_${p}`;
export const keyStorageIsSecure = Platform.OS !== "web";

export async function saveKey(p: ProviderId, key: string) {
  if (Platform.OS === "web") { try { globalThis.localStorage?.setItem(name(p), key); } catch { /* private mode */ } return; }
  await SecureStore.setItemAsync(name(p), key, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function loadKey(p: ProviderId): Promise<string> {
  if (Platform.OS === "web") { try { return globalThis.localStorage?.getItem(name(p)) ?? ""; } catch { return ""; } }
  return (await SecureStore.getItemAsync(name(p))) ?? "";
}

export async function deleteAllKeys() {
  for (const p of ["anthropic", "openai", "gemini"] as ProviderId[]) {
    if (Platform.OS === "web") { try { globalThis.localStorage?.removeItem(name(p)); } catch { /* ignore */ } }
    else await SecureStore.deleteItemAsync(name(p));
  }
}
