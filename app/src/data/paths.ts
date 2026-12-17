import path from "node:path";

/**
 * All paths are resolved from the Next.js project root (`app/`), which is the
 * working directory for `npm run dev`, `npm test`, and `npm run build`.
 * Environment overrides exist so tests can use isolated temporary directories.
 */

export const ORIGINAL_DATA_DIR = process.env.ALCOVIA_DATA_DIR
  ? path.resolve(process.env.ALCOVIA_DATA_DIR)
  : path.resolve(process.cwd(), "../data");

export const RUNTIME_DATA_DIR = process.env.ALCOVIA_RUNTIME_DIR
  ? path.resolve(process.env.ALCOVIA_RUNTIME_DIR)
  : path.resolve(process.cwd(), ".runtime-data");

export const ACTION_LOG_PATH = process.env.ALCOVIA_ACTION_LOG
  ? path.resolve(process.env.ALCOVIA_ACTION_LOG)
  : path.resolve(process.cwd(), "actions_log.jsonl");

/** Supplied fixtures copied verbatim from `data/` into the runtime directory. */
export const DATASET_FILES = [
  "students.json",
  "parents.json",
  "coaches.json",
  "roadmaps.json",
  "sessions.json",
  "progress_logs.json",
  "faqs.json",
  "meta.json",
  "sample_calls.json",
] as const;

export type DatasetFile = (typeof DATASET_FILES)[number];

/** Runtime-created stores, initialized to empty arrays. */
export const RUNTIME_STORE_FILES = ["escalations.json", "feedback.json"] as const;

export type RuntimeStoreFile = (typeof RUNTIME_STORE_FILES)[number];
