# Implementation Steps (Reliability-First)

Use this checklist to implement the project one step at a time.  
**Rule:** do not move to the next step until the current step’s acceptance checks pass.

## Guiding rules
- [x] Keep scope tight: implement only what the assignment requires.
- [x] Reliability > features: every behavior must be tested.
- [x] No system clock for business logic; use `meta.json.now`.
- [x] No data leakage; authorization runs before returning/mutating protected resources.
- [x] Do not hand-edit files in `data/` (treat as original fixtures).
- [x] Keep tradeoffs/assumptions in [`10_ASSUMPTIONS_AND_TRADEOFFS.md`](./10_ASSUMPTIONS_AND_TRADEOFFS.md), not in code paths.

## Phase 0 — Baseline & scope lock
- [x] Read assignment + `data/sample_calls.json` + `data/*.json` (done during docs; re-check before coding).
- [x] Confirm required endpoints: `GET /tools`, `POST /reset`, `POST /tools/<tool_name>` (8 tools).
- [x] Confirm response/error contract: `{ok:true,data}` / `{ok:false,error:{code,message}}`, codes `forbidden|not_found|invalid_request|needs_clarification`.
- [x] Create `.gitignore` entries for `.runtime-data/`, `actions_log.jsonl`, `.next/`, `node_modules/`, coverage/mutation reports. *(Added to `app/.gitignore`.)*

**Done when:** scope is locked; no extra infrastructure planned.

## Phase 1 — Project bootstrap (minimal)
- [x] Initialize Next.js App Router + TypeScript (strict). *(Found in `app/`: Next.js 16.5.3 App Router scaffold, `tsconfig.json` has `"strict": true`, `next.config.ts` present.)*
- [x] Add scripts: `dev`, `build`, `start`, `test`, `test:watch`. *(I added `test`, `test:watch`, `test:coverage`, and `test:mutation` in `app/package.json`.)*
- [x] Add Vitest config (Node environment for API/tool tests). *(Added `app/vitest.config.mts` with Node environment and `@` -> `src` alias; installed `vitest` + `@types/node@22`.)*
- [x] Add a placeholder test and confirm `npm test` passes. *(Added `app/tests/placeholder.test.ts`; `npm test` passes.)*
- [x] Confirm `npm run dev` starts the service. *(Verified via background run + HTTP smoke check.)*

**Status:** **Complete**.

**Done when:** one command runs tests, one command starts app.

## Phase 2 — Core domain & error handling
- [x] Add domain types (`Student`, `Parent`, `Coach`, `Roadmap`, `Session`, `ProgressLog`, `FAQ`, `Meta`, action records). *(Added `app/src/domain/types.ts`, matching observed data shapes exactly.)*
- [x] Add `AppError` + error-code union + HTTP status mapping. *(Added `app/src/domain/errors.ts` with `ERROR_CODES`, `httpStatusFor`, `isErrorCode`, `AppError`, and factories.)*
- [x] Add response helpers: `ok(data)` and `fail(code, message)`. *(Added `app/src/http/response.ts` with `ok`, `fail`, `failFromError`.)*
- [x] Add unit tests for response envelope and error mapping. *(Added `app/tests/domain/errors.test.ts` and `app/tests/http/response.test.ts`; 37 tests pass, `tsc --noEmit` clean.)*

**Status:** **Complete**.

**Done when:** all errors map to the 4 allowed codes with consistent envelopes.

## Phase 3 — Runtime data store + reset (foundation)
- [x] Implement runtime data copy: `data/` (originals) -> `.runtime-data/` (mutable). *(Added `app/src/data/paths.ts` and `app/src/data/store.ts`; originals are copied verbatim, including `sample_calls.json`.)*
- [x] Implement JSON read/write helpers (safe parse, clear errors). *(Added `app/src/data/files.ts` with `readJson`/`fileExists`; parse/read failures map to `invalid_request` AppError without file-path leaks.)*
- [x] Implement atomic writes (temp file + rename) for JSON mutations. *(Implemented in `atomicWriteJson`; temp file cleaned up in `finally`.)*
- [x] Implement per-resource async mutex/lock for read-modify-write. *(Added `app/src/data/mutex.ts`; exposed via `store.withLock(resource, work)`.)*
- [x] Implement `reset()`:
  - [x] restore original JSON datasets
  - [x] clear/recreate `actions_log.jsonl`
  - [x] clear runtime escalation/feedback stores
  - [x] clear in-memory cache
- [x] Add tests: reset restores original S005; reset clears action log. *(Added `app/tests/data/store.test.ts`, `files.test.ts`, `mutex.test.ts`, and a `clock.ts` test via `store.test.ts`.)*

**Status:** **Complete**. All state is deterministic and resettable; system clock is never used (`app/src/services/clock.ts`).

**Done when:** state is deterministic and resettable.

## Phase 4 — Validation schemas (trust boundary)
- [x] Add strict envelope schema (`caller_id`, `role`, `args`; no unknown keys). *(Added `app/src/schemas/envelope.ts` with `envelopeSchema` and `envelopeWithArgs`.)*
- [x] Add strict per-tool arg schemas for all 8 tools. *(Added `app/src/schemas/tools.ts` with a `toolArgSchemas` registry keyed by canonical tool names.)*
- [x] Add date/time validators (`YYYY-MM-DD`, ISO datetime with offset). *(Added `app/src/schemas/common.ts`; Zod 4 `z.iso.date()` and `z.iso.datetime({offset:true})`.)*
- [x] Map Zod/schema failures to `invalid_request` (no stack traces). *(Added `app/src/schemas/parse.ts` with `describeZodError`, `parseWithSchema`, `parseEnvelope`, `parseArgs`, `parseRequest`; messages contain field/key names only.)*
- [x] Add unit tests: valid sample args pass; missing/extra/invalid args fail. *(Added `tests/schemas/{common,envelope,tools,parse}.test.ts` and a `sample_calls.json` fixture loader; all sample calls validate.)*

**Status:** **Complete**. `zod@4.6.7` is now a declared dependency.

**Done when:** malformed/unknown input is rejected before business logic.

## Phase 5 — Central authorization (security gate)
- [x] Implement caller resolution (teen/parent/coach) from runtime data. *(Added `app/src/auth/context.ts`; unknown caller/role => `invalid_request`, case-insensitive ID resolution with canonical ID returned.)*
- [x] Implement centralized policy checks:
  - [x] function-level (tool allowed) *(enforced via per-tool handler dispatch + policy checks; registry wiring in Phase 6/10)*
  - [x] relationship/object-level (student/session ownership) *(Added `app/src/auth/policy.ts`: `canAccessStudent`, `assertCanAccessStudent`, `requireAuthorizedStudent`, `assertCanAccessSession`.)*
  - [x] field-level projection rules *(Added `app/src/services/projection.ts` for student/session/progress/faq/action/roadmap projections; internal/PII fields omitted.)*
- [x] Enforce deny-by-default. *(No access without explicit relationship; unknown/missing handled as `invalid_request`/`not_found`/`forbidden` as specified.)*
- [x] Add unit tests for permission matrix:
  - [x] P001 cannot access ST002
  - [x] C01 cannot access ST003
  - [x] ST001 cannot access ST002
  - [x] P001 cannot reschedule S005 (belongs to ST014) *(session ownership check)*
  - [x] P004 can access ST005/ST006
  - [x] P006/P007 can access ST008

**Status:** **Complete**. Added `tests/auth/context.test.ts`, `tests/auth/policy.test.ts`, `tests/services/projection.test.ts`, `tests/services/ids.test.ts`.

**Done when:** ID tampering is blocked consistently across tools.

## Phase 6 — Tool registry + GET /tools
- [x] Create tool registry (name, description, args schema, handler). *(Added `app/src/tools/{types,definitions,registry,discovery}.ts`; one entry per canonical tool with the Zod args schema used at runtime. Handlers fail closed until wired in Phases 7-9.)*
- [x] Implement `GET /tools` returning exactly 8 tools. *(Added `app/app/tools/route.ts`; returns `ok({ tools })`; live smoke check returned HTTP 200 with all 8 names.)*
- [x] Ensure descriptions are model-facing and schemas match runtime validation. *(Descriptions copied verbatim from `11_TOOL_DISCOVERY_DESIGN.md`; `args_schema` is generated from the same Zod schemas used for validation, with `$schema` removed and `required: []` normalized.)*
- [x] Add integration test: 8 tools present, required fields present, no extra/missing names. *(Added `tests/tools/discovery.test.ts` and `tests/http/tools-route.test.ts`.)*

**Status:** **Complete**. `npm test`: 16 files / 212 tests pass; `npx tsc --noEmit` clean.

**Done when:** tool discovery is contract-correct.

## Phase 7 — Read tools (safe first)
- [x] Implement shared student-resolution + auth helper. *(Added `app/src/tools/shared.ts`: `studentsForCaller` and `resolveAuthorizedStudent`, both built on the central policy gate.)*
- [x] `list_students` (name filter, trimmed/case-insensitive; projection only). *(Added `app/src/tools/handlers/reads.ts`; normalized substring filter, `student_id` asc, projected fields only.)*
- [x] `get_roadmap` (missing roadmap => `not_found` after auth; ST015 case). *(Authorize student first, then case-insensitive roadmap lookup; missing => `not_found`.)*
- [x] `list_sessions` (`meta.now` filter, sort asc, summary mapping, hide internal fields). *(Upcoming = `scheduled` and `start > now`; past = `start <= now`; projected via `projectSession`.)*
- [x] `get_progress` (inclusive date range, sort asc, case-insensitive ID match, hide `logged_by`). *(Inclusive bounds, `date`/`log_id` sort, catches lowercase `st003`.)*
- [x] Add integration tests for all sample read calls. *(All 4 read samples compared exactly to `data/sample_calls.json` expected data.)*
- [x] Add edge-case tests: ST015 no roadmap, ST015 empty progress, ST011 name match, L010 `st003`, S006/S009 classification. *(Plus P004/P006/P007 relationships, C03 paused ST013, duplicate S057, auth failures, and internal-field leakage guards.)*

**Status:** **Complete**. Handlers wired into the registry in `app/src/tools/definitions.ts`. `npm test`: 17 files / 240 tests pass; `npx tsc --noEmit` clean.

**Done when:** all read tools pass contract + auth + edge tests.

## Phase 8 — FAQ search (safe, no leakage)
- [x] Implement `search_faqs` with audience filter first. *(Added `app/src/tools/handlers/faqs.ts`; `filterFaqsForCaller` runs before any scoring or projection.)*
- [x] Enforce audience rule: teen/parent see `all` only; coach sees `all`+`internal` (document assumption). *(Already in `app/src/auth/policy.ts`; test covers teen, parent, and coach.)*
- [x] Implement deterministic ranking (relevance, then `updated_at` desc, then `faq_id`). *(Token coverage over question/answer/category, stop-word filtering, all-meaningful-terms threshold, exact-phrase boost; documented in `10_ASSUMPTIONS_AND_TRADEOFFS.md`.)*
- [x] Add tests: F004 sample query, internal FAQ hidden from teen/parent, F017 ranks above F002. *(Added `tests/tools/faqs.test.ts`; also F018 > F003, projection guards, no-match/stopword-only cases.)*

**Status:** **Complete**. Wired into the registry. `npm test`: 18 files / 253 tests pass; `npx tsc --noEmit` clean.

**Done when:** FAQ answers are relevant and never leak internal entries.

## Phase 9 — Action tools + action log (real mutations)
- [x] Implement action log appender (`actions_log.jsonl`, one JSON object per line). *(Added `app/src/services/action-log.ts`; `meta.now` timestamp, minimal result identifiers, delegated to the store's JSONL appender.)*
- [x] `reschedule_session`:
  - [x] resolve session by ID *(case-insensitive)*
  - [x] duplicate ID => `needs_clarification` (S057)
  - [x] authorize owning student
  - [x] allow only scheduled future session
  - [x] validate new datetime (ISO + future vs `meta.now`)
  - [x] reject overlap (documented assumption) / invalid state
  - [x] atomic update + append action log *(per-resource mutex, atomic JSON rewrite, log appended only after success)*
- [x] `escalate_to_coach`:
  - [x] authorize student
  - [x] derive coach from student record (never from caller input) *(caller-supplied `coach_id` rejected by strict schema)*
  - [x] create unique task ID *(`T-0001`, `T-0002`, … via `nextSequentialId`)*
  - [x] persist + append action log
- [x] `log_feedback`:
  - [x] authorize student
  - [x] create unique feedback ID *(`FB-0001`, `FB-0002`, …)*
  - [x] persist + append action log
- [x] Add tests: sample action calls, mutation visible in subsequent read, action log line appended, failed action does not append. *(Added `tests/tools/actions.test.ts` with all 3 samples, reschedule→list visibility, log shape, every rejection path, unique IDs, and reset restoration; plus `nextSequentialId` tests.)*

**Status:** **Complete**. All 8 tools now have real handlers. `npm test`: 19 files / 270 tests pass; `npx tsc --noEmit` clean.

**Done when:** actions are safe, persisted, logged, and observable.

## Phase 10 — Route wiring
- [x] Implement `POST /tools/[tool]/route.ts` dispatcher. *(Added `app/app/tools/[tool]/route.ts` with awaited dynamic `params` and `app/src/http/dispatch.ts`; `app/src/data/instance.ts` holds one shared store per process.)*
- [x] Handle malformed JSON as `invalid_request`. *(Request body parse failure mapped to the contract error with a generic message.)*
- [x] Validate envelope -> resolve tool -> validate args -> authorize/execute -> map errors. *(Central pipeline; all AppErrors mapped through `errorResponse`, unexpected failures collapsed to a safe `invalid_request`.)*
- [x] Implement `POST /reset` route. *(Added `app/app/reset/route.ts`; body ignored; returns `ok({ reset: true })`.)*
- [x] Add integration tests for unknown tool, bad method/body, reset endpoint. *(Added `tests/http/dispatch.test.ts` and `tests/http/routes.test.ts`; live HTTP smoke confirmed 200/404/400/405 and reset restoration.)*

**Status:** **Complete**. All endpoints work through real HTTP. `npm test`: 21 files / 287 tests pass; `npx tsc --noEmit` clean. Live smoke: GET /tools 200 (8 tools), sample tool 200, unknown tool 404, malformed JSON 400, GET on tool route 405, reschedule visible in later read, POST /reset restores S005.

**Done when:** all endpoints work through the real HTTP contract.

## Phase 11 — Reliability & mutation testing (top priority)
- [x] Add/complete test suites:
  - [x] unit: schema, policy, date logic, ranking, projection, store/reset
  - [x] integration: all 8 tools + GET /tools + POST /reset
  - [x] negative/abuse: unknown fields, bad IDs, role tampering, malformed JSON
  - [x] sequences: reschedule->list, action->log, reset->original
- [x] Ensure all 4 error codes are exercised.
- [x] Ensure no response leaks `internal_note`, `mentor_id`, `logged_by`, `phone`, `parent_ids`, `joined_on`.
- [x] Install and configure **Stryker** for mutation testing (Vitest runner).
- [x] Add scripts: `test:mutation` (and optionally `test:coverage`).
- [x] Run mutation tests on critical modules first:
  - [x] authorization/policy
  - [x] schema validation
  - [x] session reschedule rules
  - [x] FAQ filtering/ranking
  - [x] store/reset/action-log
- [x] Fix surviving mutants (add/strengthen assertions) until mutation score is acceptable.

**Status:** **Complete**. I added `tests/http/reliability.test.ts` plus targeted regression tests (parse/policy/context/store/files/instance/faq/actions). I installed Stryker + Vitest runner + V8 coverage and scoped mutation to `src/auth`, `src/schemas`, `src/services`, `src/data`, `src/tools/handlers`, and `src/http`. My final mutation run was **99.55% overall (637 killed, 21 timeout, 0 survived, 3 no-coverage)**, above the 70 break threshold.

**Done when:** tests pass and mutation testing shows critical logic is actually asserted (not just executed).

## Phase 12 — Final verification & handoff
- [x] Run full test suite: `npm test`.
- [x] Run mutation suite: `npm run test:mutation`.
- [x] Manual smoke checks:
  - [x] `GET /tools` returns 8 tools
  - [x] sample calls behave as expected
  - [x] unauthorized ID tampering returns `forbidden`
  - [x] reschedule persists and is visible
  - [x] `actions_log.jsonl` appended for successful actions only
  - [x] `POST /reset` restores original state
- [x] Update `README.md` (run command, key data findings, assumptions).
- [x] Confirm no changes inside `data/`.

**Status:** **Complete**. I ran `npm test`: 24 files / 328 tests pass. `npx tsc --noEmit`, `npm run lint`, and `npm run build` pass. `npm run test:mutation` passes (99.55%, 0 survivors). I confirmed the required endpoints/flows and reset restoration with a live smoke test against `next start`. `git diff -- data` is empty.

**Done when:** a grader can run one command, tests are green, and behavior is explainable.

## Quick reference (do not forget)
- [x] Error codes only: `forbidden`, `not_found`, `invalid_request`, `needs_clarification`
- [x] Time source only: `data/meta.json` / runtime copy `now`
- [x] Action success only => append `actions_log.jsonl`
- [x] `POST /reset` => restore originals + clear action log
- [x] Reliability gate: unit/integration + mutation tests before final submission
