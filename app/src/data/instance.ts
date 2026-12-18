import { createDataStore, type DataStore } from "./store";

/**
 * One store per Node process so route handlers and /reset share runtime state
 * and the same cache. Tests replace it with an isolated temporary store.
 */
let current: DataStore | null = null;

export function getRuntimeStore(): DataStore {
  if (!current) {
    current = createDataStore();
  }
  return current;
}

export function setRuntimeStore(store: DataStore | null): void {
  current = store;
}
