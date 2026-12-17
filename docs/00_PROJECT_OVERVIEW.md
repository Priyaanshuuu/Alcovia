# 00 — Project Overview

## Problem statement
Alcovia is building an AI assistant inside its app for teenagers (11–18), parents, and coaches. Before connecting an LLM, we need a safe backend tool layer that the assistant can call. The tool layer must return correct, role-appropriate data, refuse unauthorized or unsafe actions, and make state changes visible to later calls.

This document is the implementation-facing overview for the take-home assignment **"The Tools Behind the Assistant (SDE Intern – AI Agents & Internal Systems)"**.

## What Alcovia is asking us to build
Build an HTTP service (no UI) that exposes eight assistant-callable tools plus two operational endpoints, backed by the synthetic JSON datasets in [`../data/`](../data/).

### Required tool endpoints
`POST /tools/<tool_name>` for:

| Tool | Purpose |
|---|---|
| `list_students` | List students the caller can act for, optionally filtered by name |
| `get_roadmap` | Return goals/milestones for a student |
| `list_sessions` | Return a student's sessions, optionally filtered by `upcoming`/`past` |
| `get_progress` | Return progress-log entries for a student in an optional date range |
| `search_faqs` | Return FAQ entries relevant to a query |
| `reschedule_session` | Move a scheduled session to a new datetime |
| `escalate_to_coach` | Create a coach task/escalation record |
| `log_feedback` | Record feedback/complaint |

### Required operational endpoints
| Endpoint | Purpose |
|---|---|
| `GET /tools` | Tool discovery: name, model-facing description, JSON argument schema per tool |
| `POST /reset` | Restore original datasets and clear action log so tests can start clean |

## Confirmed request/response contract (from assignment + `sample_calls.json`)
Request:
```json
{
  "caller_id": "P007",
  "role": "parent",
  "args": { "student_id": "ST012", "status": "upcoming" }
}
```

Success response:
```json
{ "ok": true, "data": { } }
```

Error response:
```json
{ "ok": false, "error": { "code": "forbidden", "message": "..." } }
```

Rules confirmed by assignment:
- `caller_id` and `role` are the authenticated identity of the person the assistant is acting for, as they would arrive from the logged-in app.
- `role` is `teen`, `parent`, or `coach`.
- `error.code` is one of `forbidden`, `not_found`, `invalid_request`, `needs_clarification`.
- `message` is free text for the model to read.
- `data` shape is shown by [`../data/sample_calls.json`](../data/sample_calls.json).
- Do not use system clock; use [`../data/meta.json`](../data/meta.json) `now` as current date/time.

## Functional requirements
1. **Tool discovery**: `GET /tools` returns all 8 tools with descriptions and JSON argument schemas.
2. **Tool execution**: `POST /tools/<tool_name>` validates input, authorizes caller, executes tool, returns contract-compliant response.
3. **Role-aware visibility**: teen/parent/coach only see data they would be allowed to see in the real app.
4. **Student scoping**:
   - teen: only self (`caller_id` maps to `student_id`).
   - parent: only linked students (`parents.json.student_ids` / `students.json.parent_ids`).
   - coach: only assigned students (`coaches.json.student_ids` / `students.json.coach_id`).
5. **Read tools**:
   - `list_students`: returns accessible students; optional name filter.
   - `get_roadmap`: returns goals/milestones for authorized student.
   - `list_sessions`: returns sessions for authorized student; `status` = `upcoming`|`past`|omitted.
   - `get_progress`: returns entries in optional inclusive `from`/`to` range.
   - `search_faqs`: returns relevant FAQ entries; must not leak internal-only entries.
6. **Action tools**:
   - `reschedule_session`: moves a session to a new time; persists change; visible in later `list_sessions`.
   - `escalate_to_coach`: creates coach task; appends action log.
   - `log_feedback`: records feedback; appends action log.
   - No external emails/notifications/messages.
7. **Action log**: every successful action appends a JSON line to `actions_log.jsonl`.
8. **Reset**: `POST /reset` restores original dataset and clears action log.
9. **Error behavior**: unsupported/ambiguous/missing/unauthorized cases return the correct error code; no guessed answers.

## Non-functional requirements
- **Security/privacy first**: deny by default; enforce object-level authorization on every student/session resource access.
- **Correctness over convenience**: no fabricated fields, no nearest-guess answers.
- **Deterministic time**: all “now/upcoming/past/future” logic uses `meta.json.now`.
- **Auditability**: action log records who did what, when (meta now), and outcome-relevant IDs.
- **Testability**: behavior can be validated by automated HTTP tests, including resettable state.
- **Maintainability**: small TypeScript codebase, centralized policies, no duplicated auth logic.
- **Local simplicity**: runs with one command; no external DB/services.

## Scope
### In scope
- Next.js App Router Route Handlers for the required endpoints.
- TypeScript types and Zod schemas.
- JSON-file data access with safe read/write and reset.
- Authorization, validation, error mapping, action logging.
- Vitest unit/integration tests.

### Out of scope (explicit exclusions)
- No UI.
- No real LLM/model integration.
- No real authentication provider/session cookies/OAuth (identity is accepted as assignment input, but production assumption is documented).
- No external notifications (email/SMS/Slack/etc.).
- No DB (Postgres/Mongo/Redis/Prisma).
- No extra frameworks (Express/Fastify).
- No deployment infrastructure beyond local run.

## Acceptance criteria
The implementation is acceptable when:
- Service starts with one documented command.
- Request/response formats exactly match the assignment.
- `GET /tools` lists all 8 tools with accurate schemas/descriptions.
- All 8 tools behave per `sample_calls.json` and assignment rules.
- Unauthorized cross-student access is refused (`forbidden`) even with valid IDs.
- Invalid inputs return `invalid_request`; ambiguous cases return `needs_clarification` where appropriate.
- Action tools mutate state and append `actions_log.jsonl`.
- Mutations are visible to subsequent reads.
- `POST /reset` restores original JSON datasets and clears action log.
- Tests cover normal, negative, authorization, edge, mutation, and reset cases.

## Success looks like
- A grader can run the service, hit endpoints, and get contract-correct responses.
- Hidden tests for ID tampering/data leakage fail closed.
- The code is easy to explain in an interview because authorization, validation, and data access are clearly separated.
- The README explains real data anomalies and the decisions made for them.

## Related docs
- [01 — Data Audit](./01_DATA_AUDIT.md)
- [03 — System Architecture](./03_SYSTEM_ARCHITECTURE.md)
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [09 — Implementation Plan](./09_IMPLEMENTATION_PLAN.md)
