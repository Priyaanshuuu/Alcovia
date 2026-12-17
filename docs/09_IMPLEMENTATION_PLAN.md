# 09 — Implementation Plan

Small, sequential tasks for a 6–8 hour implementation. Stack is fixed: Next.js (App Router) + TypeScript + Zod + Vitest + JSON files + Node fs.

## Task order summary

| # | Task | Depends on | Est. |
|---:|---|---|---:|
| 1 | Project bootstrap | none | 30m |
| 2 | Domain types + error model | 1 | 20m |
| 3 | Runtime data store + reset | 1-2 | 45m |
| 4 | Schemas (envelope + tool args) | 2 | 30m |
| 5 | Auth context + centralized policy | 2-3 | 45m |
| 6 | Tool registry + response helpers + GET /tools | 4-5 | 30m |
| 7 | Read tools (list_students/get_roadmap/list_sessions/get_progress) | 3-6 | 60m |
| 8 | search_faqs | 3-6 | 30m |
| 9 | Action tools + action log | 3-7 | 60m |
| 10 | Route handlers wiring + POST /reset | 6-9 | 25m |
| 11 | Integration tests + hardening | all | 60m |
| 12 | README + final verification | all | 20m |

Total: ~7.5 hours.

---

## Task 1 — Project bootstrap
**What to build**
- Initialize Next.js App Router TS app in repo (or minimal Next.js structure) with `npm run dev` / `npm run build` / `npm start`.
- Configure TypeScript strict mode, Vitest, path alias (`@/*`).
- Add scripts: `dev`, `build`, `start`, `test`, `test:watch`.

**Files**
- Create/modify: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `.gitignore` (add `.runtime-data/`, `actions_log.jsonl`, `.next/`).
- Keep existing `data/` untouched.

**Dependencies:** none.

**Acceptance criteria**
- `npm test` runs (even with placeholder test).
- `npm run dev` starts Next.js.

**Tests**
- Placeholder test passes.

## Task 2 — Domain types + error model
**What to build**
- TS types for Student, Parent, Coach, Roadmap, Session, ProgressLog, Faq, Meta, EscalationTask, FeedbackItem.
- `AppError` class/factory with `code`, `message`, `httpStatus`.
- Error code union: `forbidden|not_found|invalid_request|needs_clarification`.

**Files**
- `src/domain/types.ts`
- `src/domain/errors.ts`
- `src/http/response.ts` (`ok`, `fail`, status mapping)

**Dependencies:** Task 1.

**Acceptance criteria**
- Types compile and match observed data shapes.
- `fail()` returns contract envelope.

**Tests**
- Unit: response helpers produce exact envelope.

## Task 3 — Runtime data store + reset
**What to build**
- Store that copies `data/*.json` to `.runtime-data/` on init/reset.
- Atomic JSON read/write (`temp+rename`), async mutex per file.
- `reset()` restores originals, clears `actions_log.jsonl`, clears escalation/feedback stores, clears caches.
- `getNow()` reads `meta.json.now`.

**Files**
- `src/data/store.ts`
- `src/data/paths.ts`
- `src/services/clock.ts`

**Dependencies:** 1-2.

**Acceptance criteria**
- Reset restores original S005 start and clears action log.
- Concurrent writes are serialized (mutex).

**Tests**
- Unit: atomic write creates valid JSON.
- Integration: mutate then reset restores.

## Task 4 — Schemas (envelope + tool args)
**What to build**
- Zod envelope schema: `caller_id`, `role`, `args` (`.strict()`).
- Per-tool arg schemas (strict), matching [05](./05_API_CONTRACTS.md).
- Parse helper returning `AppError(invalid_request)` on failure.

**Files**
- `src/schemas/envelope.ts`
- `src/schemas/tools/*.ts`
- `src/schemas/parse.ts`

**Dependencies:** 2.

**Acceptance criteria**
- Unknown fields rejected.
- Missing required fields rejected.
- Valid sample args pass.

**Tests**
- Unit: each schema accepts sample call args; rejects bad/missing/extra fields.

## Task 5 — Auth context + centralized policy
**What to build**
- Caller resolution by role + ID.
- Policy functions: `canUseTool`, `canAccessStudent`, `canAccessSession`, `filterFaqsForCaller`.
- Field projection helpers.

**Files**
- `src/auth/context.ts`
- `src/auth/policy.ts`
- `src/services/projection.ts`

**Dependencies:** 2-3.

**Acceptance criteria**
- P001 cannot access ST002 (forbidden).
- C01 cannot access ST003.
- ST001 cannot access ST002.
- Internal FAQ filtering works.

**Tests**
- Unit: permission matrix cases.

## Task 6 — Tool registry + GET /tools
**What to build**
- Registry mapping tool name -> metadata, arg schema, handler.
- `GET /tools` route returns 8 tool definitions (name, description, args_schema).

**Files**
- `src/tools/registry.ts`
- `src/tools/definitions.ts`
- `app/api/tools/route.ts`

**Dependencies:** 4-5.

**Acceptance criteria**
- `GET /tools` returns exactly 8 tools with required fields.
- Descriptions/schemas match [11](./11_TOOL_DISCOVERY_DESIGN.md).

**Tests**
- Integration: GET /tools count/names/schema presence.

## Task 7 — Read tools
**What to build**
- `list_students`, `get_roadmap`, `list_sessions`, `get_progress` handlers.
- Shared student resolution/authorization.

**Files**
- `src/tools/list-students.ts`
- `src/tools/get-roadmap.ts`
- `src/tools/list-sessions.ts`
- `src/tools/get-progress.ts`
- `src/tools/shared.ts`

**Dependencies:** 3-6.

**Acceptance criteria**
- Sample calls for all 4 read tools pass.
- ST015 roadmap => not_found; ST015 progress => empty list.
- Upcoming/past uses `meta.now`.

**Tests**
- Integration: sample-call fixtures.
- Unit: date/status filtering, projection.

## Task 8 — search_faqs
**What to build**
- FAQ search with audience filtering, normalization, relevance+recency ranking.

**Files**
- `src/tools/search-faqs.ts`
- `src/services/search.ts`

**Dependencies:** 3-6.

**Acceptance criteria**
- Sample FAQ query returns F004 first.
- Internal FAQs hidden from teen/parent.
- F017 ranks above F002 for reschedule query.

**Tests**
- Unit: ranking/audience.
- Integration: sample call.

## Task 9 — Action tools + action log
**What to build**
- `reschedule_session`, `escalate_to_coach`, `log_feedback`.
- Action log JSONL append.
- Runtime stores for escalations/feedback.

**Files**
- `src/tools/reschedule-session.ts`
- `src/tools/escalate-to-coach.ts`
- `src/tools/log-feedback.ts`
- `src/services/action-log.ts`
- `src/data/repositories/*.ts` (as needed)

**Dependencies:** 3-7.

**Acceptance criteria**
- Sample action calls pass.
- Reschedule mutates session and is visible in later `list_sessions`.
- Each success appends JSONL line; failures do not.
- Duplicate/cancelled/past session reschedules refused.

**Tests**
- Integration: mutation+readback+log+reset.
- Negative: S006/S009/S057, unauthorized reschedule.

## Task 10 — Route handlers wiring + POST /reset
**What to build**
- `POST /tools/[tool]` dispatcher: parse JSON, validate envelope, lookup tool, validate args, execute, map errors.
- `POST /reset` endpoint.

**Files**
- `app/api/tools/[tool]/route.ts`
- `app/api/reset/route.ts`

**Dependencies:** 6-9.

**Acceptance criteria**
- All endpoints reachable.
- Unknown tool => 404 not_found.
- Malformed JSON => 400 invalid_request.
- Reset works.

**Tests**
- Integration: end-to-end HTTP contract.

## Task 11 — Integration tests + hardening
**What to build**
- Full test suite per [08](./08_TESTING_STRATEGY.md).
- Fix edge cases found (ID case normalization, summary mapping, duplicate session handling).

**Files**
- `tests/unit/*.test.ts`
- `tests/integration/*.test.ts`
- `tests/fixtures/sample-calls.ts`

**Dependencies:** all.

**Acceptance criteria**
- All required explicit cases pass.
- No data leakage fields in any response.
- `npm test` green.

**Tests**
- The suite itself.

## Task 12 — README + final verification
**What to build**
- One-page README: run command, data findings, assumptions/decisions.
- Verify request/response format and reset behavior.

**Files**
- `README.md` (update)

**Dependencies:** all.

**Acceptance criteria**
- One-command run documented.
- Key anomalies and decisions listed.
- No contradictions with docs.

**Tests**
- Manual smoke run.

## Dependency graph

```mermaid
flowchart TD
    T1[1 Bootstrap] --> T2[2 Types/Errors]
    T2 --> T3[3 Store/Reset]
    T2 --> T4[4 Schemas]
    T3 --> T5[5 Auth/Policy]
    T4 --> T5
    T4 --> T6[6 Registry + GET /tools]
    T5 --> T6
    T3 --> T7[7 Read tools]
    T6 --> T7
    T3 --> T8[8 search_faqs]
    T6 --> T8
    T7 --> T9[9 Action tools + log]
    T8 --> T10[10 Route wiring + reset]
    T9 --> T10
    T10 --> T11[11 Tests/hardening]
    T11 --> T12[12 README/verify]
```

## Recommended implementation cut lines
If time is tight:
- Must ship: Tasks 1-7, 9-10, core tests from 11.
- Ship second: Task 8 ranking polish, full edge-case tests.
- Never cut: authz, reset, action log, contract shape.
