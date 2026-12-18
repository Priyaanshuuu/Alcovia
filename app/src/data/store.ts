import fs from "node:fs/promises";
import path from "node:path";
import type {
  ActionLogEntry,
  Coach,
  EscalationTask,
  Faq,
  FeedbackItem,
  Meta,
  Parent,
  ProgressLog,
  Roadmap,
  Session,
  Student,
} from "@/domain/types";
import { DATA_ENCODING, LOCK_RESOURCES } from "./constants";
import {
  appendJsonLine,
  atomicWriteJson,
  fileExists,
  readJson,
  readJsonLines,
} from "./files";
import { MutexSet } from "./mutex";
import {
  ACTION_LOG_PATH,
  DATASET_FILES,
  ORIGINAL_DATA_DIR,
  RUNTIME_DATA_DIR,
  RUNTIME_STORE_FILES,
} from "./paths";

export interface DataStoreOptions {
  originalDir: string;
  runtimeDir: string;
  actionLogPath: string;
}

export interface DataStore {
  getMeta(): Promise<Meta>;
  getNow(): Promise<string>;
  getStudents(): Promise<Student[]>;
  getParents(): Promise<Parent[]>;
  getCoaches(): Promise<Coach[]>;
  getRoadmaps(): Promise<Roadmap[]>;
  getSessions(): Promise<Session[]>;
  getProgressLogs(): Promise<ProgressLog[]>;
  getFaqs(): Promise<Faq[]>;
  getEscalations(): Promise<EscalationTask[]>;
  getFeedback(): Promise<FeedbackItem[]>;
  saveSessions(sessions: Session[]): Promise<void>;
  saveEscalations(tasks: EscalationTask[]): Promise<void>;
  saveFeedback(items: FeedbackItem[]): Promise<void>;
  appendAction(entry: ActionLogEntry): Promise<void>;
  readActionLog(): Promise<ActionLogEntry[]>;
  withLock<T>(resource: string, work: () => Promise<T>): Promise<T>;
  reset(): Promise<void>;
}

function defaultOptions(): DataStoreOptions {
  return {
    originalDir: ORIGINAL_DATA_DIR,
    runtimeDir: RUNTIME_DATA_DIR,
    actionLogPath: ACTION_LOG_PATH,
  };
}

/** JSON data is plain, so a JSON round-trip is a sufficient deep clone. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createDataStore(
  overrides: Partial<DataStoreOptions> = {},
): DataStore {
  const options: DataStoreOptions = { ...defaultOptions(), ...overrides };
  const locks = new MutexSet();
  const cache = new Map<string, unknown>();
  let initPromise: Promise<void> | null = null;

  const runtimePath = (name: string): string => path.join(options.runtimeDir, name);

  async function copyDatasets(): Promise<void> {
    await fs.mkdir(options.runtimeDir, { recursive: true });
    for (const name of DATASET_FILES) {
      const content = await fs.readFile(path.join(options.originalDir, name), DATA_ENCODING);
      await fs.writeFile(runtimePath(name), content, DATA_ENCODING);
    }
  }

  async function initialize(): Promise<void> {
    await copyDatasets();
    for (const name of RUNTIME_STORE_FILES) {
      const target = runtimePath(name);
      if (!(await fileExists(target))) {
        await atomicWriteJson(target, []);
      }
    }
    if (!(await fileExists(options.actionLogPath))) {
      await fs.mkdir(path.dirname(options.actionLogPath), { recursive: true });
      await fs.writeFile(options.actionLogPath, "", DATA_ENCODING);
    }
    cache.clear();
  }

  function ensureInitialized(): Promise<void> {
    if (!initPromise) {
      initPromise = initialize().catch((error: unknown) => {
        initPromise = null;
        throw error;
      });
    }
    return initPromise;
  }

  async function load<T>(name: string): Promise<T> {
    await ensureInitialized();
    if (cache.has(name)) {
      return clone(cache.get(name) as T);
    }
    const value = await readJson<T>(runtimePath(name));
    cache.set(name, value);
    return clone(value);
  }

  async function saveJson<T>(name: string, value: T): Promise<void> {
    await ensureInitialized();
    await atomicWriteJson(runtimePath(name), value);
    cache.set(name, clone(value));
  }

  return {
    getMeta: () => load<Meta>("meta.json"),
    getNow: async () => (await load<Meta>("meta.json")).now,
    getStudents: () => load<Student[]>("students.json"),
    getParents: () => load<Parent[]>("parents.json"),
    getCoaches: () => load<Coach[]>("coaches.json"),
    getRoadmaps: () => load<Roadmap[]>("roadmaps.json"),
    getSessions: () => load<Session[]>("sessions.json"),
    getProgressLogs: () => load<ProgressLog[]>("progress_logs.json"),
    getFaqs: () => load<Faq[]>("faqs.json"),
    getEscalations: () => load<EscalationTask[]>("escalations.json"),
    getFeedback: () => load<FeedbackItem[]>("feedback.json"),

    saveSessions: (sessions) => saveJson("sessions.json", sessions),
    saveEscalations: (tasks) => saveJson("escalations.json", tasks),
    saveFeedback: (items) => saveJson("feedback.json", items),

    appendAction: async (entry) => {
      await ensureInitialized();
      await locks.get(LOCK_RESOURCES.actionsLog).runExclusive(async () => {
        await appendJsonLine(options.actionLogPath, entry);
      });
    },

    readActionLog: async () => {
      await ensureInitialized();
      const lines = await readJsonLines(options.actionLogPath);
      return lines as ActionLogEntry[];
    },

    withLock: (resource, work) => locks.get(resource).runExclusive(work),

    reset: async () => {
      await locks.get(LOCK_RESOURCES.reset).runExclusive(async () => {
        await fs.rm(options.runtimeDir, { recursive: true, force: true });
        await copyDatasets();
        for (const name of RUNTIME_STORE_FILES) {
          await atomicWriteJson(runtimePath(name), []);
        }
        await fs.mkdir(path.dirname(options.actionLogPath), { recursive: true });
        await fs.writeFile(options.actionLogPath, "", DATA_ENCODING);
        cache.clear();
        initPromise = Promise.resolve();
      });
    },
  };
}
