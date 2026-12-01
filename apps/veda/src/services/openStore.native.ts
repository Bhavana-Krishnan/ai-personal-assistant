// Phone build: SQLite on the device.
import type { Store } from "@veda/core";
import { SqliteStore } from "./db";

export type AppStore = Store & { exportAll(): Promise<Record<string, unknown>> };
export async function openStore(): Promise<AppStore> { return SqliteStore.open(); }
