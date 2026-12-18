# 12 — Reproducibility and Stryker Acceptance Note

This file is the handoff note for anyone cloning the repository. It explains how to run the service, reproduce every check, and what Stryker actually does in this project.

## 1. Prerequisites

- **Node.js 24.15+** is the recommended runtime. Next.js 16 itself needs Node 20.9+, but Vitest 5 requires the newer Node 24 line (see the installed Next.js Vitest guide). The final verification here ran on Node v24.19.0.
- **npm** (ships with Node).
- No database, Redis, LLM key, API key, or `.env` file is required.
- The supplied `data/` directory is the immutable source of truth. Do not edit it.

Check your runtime:

```bash
node --version
npm --version
```

## 2. Fresh-clone verification

From the repository root:

```bash
git clone <your-repo-url>
cd <repo-folder>
cd app
npm ci
```

`npm ci` installs exactly from `app/package-lock.json`. Then run the full verification gate:

```bash
npm test               # Vitest: 24 files / 328 tests
npx tsc --noEmit       # strict TypeScript check
npm run lint           # ESLint, generated dirs ignored
npm run build          # production Next.js build
npm run test:mutation  # Stryker + Vitest runner (~4 minutes)
```

Expected final state:

| Check | Expected result |
|---|---|
| `npm test` | 24 files, 328 tests passed |
| `npx tsc --noEmit` | no errors |
| `npm run lint` | no errors |
| `npm run build` | compiles; `/tools`, `/reset`, `/tools/[tool]` present |
| `npm run test:mutation` | **99.55% overall, 100% covered, 0 survived mutants** |

Mutation takes several minutes because Stryker runs many generated variants. It is normal to see progress output and a final HTML report path.

## 3. Running the service locally

Development:

```bash
cd app
npm run dev
# http://localhost:3000
```

Production smoke:

```bash
cd app
npm run build
npx next start -p 3100
# http://localhost:3100
```

In another terminal:

```bash
curl -s http://localhost:3100/tools

curl -s -X POST http://localhost:3100/tools/list_students \
  -H 'content-type: application/json' \
  -d '{"caller_id":"P001","role":"parent","args":{}}'

curl -s -X POST http://localhost:3100/tools/reschedule_session \
  -H 'content-type: application/json' \
  -d '{"caller_id":"P014","role":"parent","args":{"session_id":"S005","new_datetime":"2026-12-28T17:30:00+05:30"}}'

curl -s -X POST http://localhost:3100/reset
```

The runtime copy of the dataset lives in `app/.runtime-data/`. Successful action records append to `app/actions_log.jsonl`. Both are generated and gitignored. `POST /reset` restores all original JSON files and clears the action log and runtime escalation/feedback stores.

## 4. What Stryker does here

`npm run test:mutation` runs `stryker run` using `app/stryker.config.mjs` and the Vitest runner.

### 4.1 Source files are mutated — test files are not

This is the important acceptance detail:

- Stryker **copies** the project into a temporary sandbox (`app/.stryker-tmp/sandbox-*`).
- It **mutates runtime source files** matched by the `mutate` globs:
  - `src/auth/**/*.ts`
  - `src/schemas/**/*.ts`
  - `src/services/**/*.ts`
  - `src/data/**/*.ts`
  - `src/tools/handlers/**/*.ts`
  - `src/http/**/*.ts`
- It **does not mutate the test files**. Tests are the fixed oracle that decides whether a mutant is detected. Mutating tests would invalidate the score because broken assertions could "pass" a broken implementation.
- Stryker may add its own runner setup file inside the sandbox; that is framework plumbing, not a change to your test suite.
- `data/`, `README.md`, `AGENTS.md`, `.next/`, `.runtime-data/`, `actions_log.jsonl`, and generated reports are excluded via `ignorePatterns`.

Examples of mutations applied to source: changing `===` to `!==`, `>` to `>=`, `true` to `false`, removing a guard, emptying a literal, or replacing a method call. Each mutant is a deliberate tiny bug. If the unchanged test suite still passes, the mutant **survives** and the test suite is considered too weak for that behavior.

### 4.2 How each mutant is judged

For one mutant at a time, Stryker runs Vitest and classifies the result:

| Status | Meaning |
|---|---|
| **Killed** | At least one test failed; the test suite caught the bug. |
| **Timeout** | The mutant caused tests to hang; treated as detected. |
| **Survived** | All tests passed; the bug was not detected. These are the mutants we add tests to kill. |
| **No coverage** | No test exercised that line; not counted in the covered score. |

`coverageAnalysis: "perTest"` plus `vitest.related: true` lets Stryker run only tests related to the changed source file for each mutant, which keeps the run practical.

### 4.3 Fixture isolation inside the sandbox

Stryker copies `app/`, not the repository root, so the config sets:

```js
process.env.ALCOVIA_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
process.env.ALCOVIA_RUNTIME_DIR = path.resolve(".runtime-data");
```

`ALCOVIA_DATA_DIR` points back to the real, unchanged `data/` directory. Tests create isolated temporary stores through `app/tests/helpers/temp-store.ts`, so mutation runs never modify supplied fixtures.

### 4.4 Thresholds and reports

```js
thresholds: { high: 90, low: 60, break: 70 }
```

- Below **70%**, the command exits nonzero and the verification gate fails.
- 90%+ is the "high" target achieved here.
- Reporters: `clear-text`, `progress`, and `html`.
- HTML report: `app/reports/mutation/mutation.html` (gitignored).

Final run on this repository:

- **Overall: 99.55%** — includes 3 no-coverage mutants.
- **Covered: 100.00%** — every mutant that was exercised was killed or timed out.
- **637 killed, 21 timeout, 0 survived, 3 no-coverage**.
- The 3 no-coverage mutants are fallback/error-path lines in `src/data/paths.ts` and one initialization catch in `src/data/store.ts`; no critical auth, validation, reschedule, FAQ, dispatch, or store behavior is uncovered.

## 5. Test suite map

| Area | Files |
|---|---|
| Tool behavior and auth | `app/tests/tools/*.test.ts` |
| HTTP/dispatch/reliability | `app/tests/http/*.test.ts` |
| Schemas and validation | `app/tests/schemas/*.test.ts` |
| Store, files, mutex, runtime instance, constants | `app/tests/data/*.test.ts` |
| Policy and caller resolution | `app/tests/auth/*.test.ts` |
| Projection, IDs, clock | `app/tests/services/*.test.ts` |
| Fixture/sample-call loading | `app/tests/fixtures/sample-calls.ts` |
| Isolated runtime store helper | `app/tests/helpers/temp-store.ts` |

The reliability suite (`app/tests/http/reliability.test.ts`) checks every canonical sample response exactly, all four error codes with exact envelopes, role tampering, unknown fields, sensitive-field absence, and the reschedule → list → log → reset sequence.

## 6. Troubleshooting

- **`vitest` or `next` fails on Node version**: use Node 24.15+; reinstall with `npm ci`.
- **Mutation is slow**: expected; allow 4+ minutes and avoid running it alongside another heavy build.
- **Stale generated state**: delete `app/.runtime-data/` and `app/actions_log.jsonl`, or call `POST /reset`. These are generated files and safe to remove.
- **Stale Stryker sandbox**: remove `app/.stryker-tmp/` and rerun.
- **Need the full checklist**: see [`docs/STEPS.md`](./STEPS.md). Assumptions are in [`docs/10_ASSUMPTIONS_AND_TRADEOFFS.md`](./10_ASSUMPTIONS_AND_TRADEOFFS.md).
