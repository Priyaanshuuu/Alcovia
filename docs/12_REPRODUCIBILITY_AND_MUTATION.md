# 12 — Reproducibility and Stryker Notes

I added this note so anyone cloning the repository can reproduce the checks I ran and understand why I set up Stryker this way. I kept the commands below in the same order I used them during the final verification.

## 1. Prerequisites

I used the following setup:

- **Node.js 24.15+**. Next.js 16 needs Node 20.9+, but I used the newer Node 24 line because Vitest 5 expects it. My final verification ran on Node v24.19.0.
- **npm**, which ships with Node.
- No database, Redis, LLM key, API key, or `.env` file. I did not need any external service to run or test this project.
- The supplied `data/` directory stayed unchanged. I treated it as the immutable source of truth.

These are the commands I used to check the runtime:

```bash
node --version
npm --version
```

## 2. Fresh-clone verification

From the repository root, I used:

```bash
git clone <repo-url>
cd <repo-folder>
cd app
npm ci
```

`npm ci` installs exactly from `app/package-lock.json`. After that, I ran the full verification gate:

```bash
npm test               # Vitest: 24 files / 328 tests
npx tsc --noEmit       # strict TypeScript check
npm run lint           # ESLint, generated dirs ignored
npm run build          # production Next.js build
npm run test:mutation  # Stryker + Vitest runner (~4 minutes)
```

These are the results I expected and recorded:

| Check | Result I recorded |
|---|---|
| `npm test` | 24 files, 328 tests passed |
| `npx tsc --noEmit` | no errors |
| `npm run lint` | no errors |
| `npm run build` | compiled; `/tools`, `/reset`, and `/tools/[tool]` were present |
| `npm run test:mutation` | **99.55% overall, 100% covered, 0 survived mutants** |

Mutation takes several minutes because Stryker runs many generated source variants. I saw progress output during the run and a final HTML report path at the end.

## 3. Running the service locally

For development, I used:

```bash
cd app
npm run dev
# http://localhost:3000
```

For a production smoke check, I used:

```bash
cd app
npm run build
npx next start -p 3100
# http://localhost:3100
```

While the server was running, I used these requests in another terminal:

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

## 4. Why I used Stryker this way

`npm run test:mutation` runs `stryker run` using `app/stryker.config.mjs` and the Vitest runner.

### 4.1 Source files are mutated — test files are not

This is the acceptance detail I wanted to make clear. I thought this was the better approach because the tests should stay fixed while the implementation is changed. If I mutated the tests too, a broken assertion could hide a broken implementation and make the mutation score meaningless.

- I let Stryker copy the project into a temporary sandbox (`app/.stryker-tmp/sandbox-*`).
- I mutated only the runtime source files matched by the `mutate` globs:
  - `src/auth/**/*.ts`
  - `src/schemas/**/*.ts`
  - `src/services/**/*.ts`
  - `src/data/**/*.ts`
  - `src/tools/handlers/**/*.ts`
  - `src/http/**/*.ts`
- I kept the test files unchanged. They are the fixed oracle that decides whether a mutant is detected.
- Stryker may add its own runner setup file inside the sandbox. I treated that as framework plumbing, not a change to my test suite.
- I excluded `data/`, `README.md`, `AGENTS.md`, `.next/`, `.runtime-data/`, `actions_log.jsonl`, and generated reports through `ignorePatterns`.

I used source mutations such as changing `===` to `!==`, `>` to `>=`, `true` to `false`, removing a guard, emptying a literal, or replacing a method call. Each mutant is a deliberate small bug. If my unchanged test suite still passed, I counted that mutant as survived and treated it as a gap in the tests.

### 4.2 How I judged each mutant

For one mutant at a time, Stryker runs Vitest. I read the results like this:

| Status | How I treated it |
|---|---|
| **Killed** | At least one test failed, so my suite caught the bug. |
| **Timeout** | The mutant caused tests to hang, so I treated it as detected. |
| **Survived** | All tests passed, so the bug was not detected. I added or strengthened tests for these. |
| **No coverage** | No test exercised that line, so it was not counted in the covered score. |

I used `coverageAnalysis: "perTest"` with `vitest.related: true` so Stryker could run only the tests related to the changed source file. That kept the mutation run practical.

### 4.3 Fixture isolation inside the sandbox

Stryker copies `app/`, not the repository root, so I set:

```js
process.env.ALCOVIA_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
process.env.ALCOVIA_RUNTIME_DIR = path.resolve(".runtime-data");
```

`ALCOVIA_DATA_DIR` points back to the real, unchanged `data/` directory. I also used isolated temporary stores through `app/tests/helpers/temp-store.ts`, so mutation runs never modify the supplied fixtures.

### 4.4 Thresholds and reports

I chose these thresholds:

```js
thresholds: { high: 90, low: 60, break: 70 }
```

- I treated anything below **70%** as a failed verification gate.
- I treated **90%+** as the high target, and this project reached it.
- I kept the `clear-text`, `progress`, and `html` reporters.
- The HTML report is written to `app/reports/mutation/mutation.html`, which is gitignored.

The final run I recorded was:

- **Overall: 99.55%** — this includes 3 no-coverage mutants.
- **Covered: 100.00%** — every mutant that was exercised was killed or timed out.
- **637 killed, 21 timeout, 0 survived, 3 no-coverage**.
- The 3 no-coverage mutants are fallback/error-path lines in `src/data/paths.ts` and one initialization catch in `src/data/store.ts`. No critical auth, validation, reschedule, FAQ, dispatch, or store behavior was uncovered.

## 5. Test suite map

I organized the tests this way:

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

I used these checks when something went wrong:

- **Node version error**: I switched to Node 24.15+ and reinstalled with `npm ci`.
- **Slow mutation run**: I allowed 4+ minutes and avoided running another heavy build at the same time.
- **Stale generated state**: I deleted `app/.runtime-data/` and `app/actions_log.jsonl`, or called `POST /reset`. These are generated files and safe to remove.
- **Stale Stryker sandbox**: I removed `app/.stryker-tmp/` and reran the mutation command.
- **Full checklist**: I kept the phase checklist in [`docs/STEPS.md`](./STEPS.md). Assumptions are in [`docs/10_ASSUMPTIONS_AND_TRADEOFFS.md`](./10_ASSUMPTIONS_AND_TRADEOFFS.md).
