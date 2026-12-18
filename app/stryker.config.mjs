import path from "node:path";
import { fileURLToPath } from "node:url";

// Stryker copies app/ into a sandbox; point fixture loading at the real data/.
process.env.ALCOVIA_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
process.env.ALCOVIA_RUNTIME_DIR = path.resolve(".runtime-data");

/** Focus mutation testing on security- and correctness-critical runtime logic. */
const config = {
  testRunner: "vitest",
  vitest: {
    configFile: "vitest.config.mts",
    related: true,
  },
  coverageAnalysis: "perTest",
  mutate: [
    "src/auth/**/*.ts",
    "src/schemas/**/*.ts",
    "src/services/**/*.ts",
    "src/data/**/*.ts",
    "src/tools/handlers/**/*.ts",
    "src/http/**/*.ts",
  ],
  ignorePatterns: [
    ".next",
    ".runtime-data",
    "actions_log.jsonl",
    "reports",
    "stryker.log",
    "stryker-debug.log",
    "README.md",
    "AGENTS.md",
  ],
  reporters: ["clear-text", "progress", "html"],
  thresholds: { high: 90, low: 60, break: 70 },
  timeoutMS: 10_000,
};

export default config;
