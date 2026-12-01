// Web build: browser storage (no SQLite/WebAssembly needed).
import type { Store } from "@veda/core";
import { WebStore } from "./webStore";

export type AppStore = Store & { exportAll(): Promise<Record<string, unknown>> };
export async function openStore(): Promise<AppStore> { return new WebStore(); }
