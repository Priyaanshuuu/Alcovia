import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ORIGINAL_DATA_DIR } from "@/data/paths";
import { createDataStore, type DataStore } from "@/data/store";

export interface TempStoreFixture {
  store: DataStore;
  directory: string;
  cleanup(): Promise<void>;
}

/** Isolated store that only reads the supplied `data/` fixtures. */
export async function createTempStore(): Promise<TempStoreFixture> {
  const directory = await mkdtemp(path.join(tmpdir(), "alcovia-store-"));
  const store = createDataStore({
    originalDir: ORIGINAL_DATA_DIR,
    runtimeDir: path.join(directory, ".runtime-data"),
    actionLogPath: path.join(directory, "actions_log.jsonl"),
  });

  return {
    store,
    directory,
    cleanup: async () => {
      await rm(directory, { recursive: true, force: true });
    },
  };
}
