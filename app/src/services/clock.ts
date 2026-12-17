import type { DataStore } from "@/data/store";

/**
 * Single source of "current time" for the whole application.
 * The system clock is deliberately never consulted.
 */

export async function currentTime(store: DataStore): Promise<string> {
  return store.getNow();
}

export async function currentTimeMs(store: DataStore): Promise<number> {
  return Date.parse(await currentTime(store));
}
