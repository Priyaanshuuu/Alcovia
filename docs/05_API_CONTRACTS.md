# 05 — API Contracts

## Global conventions

### Base
- Protocol: HTTP
- Content type: `application/json; charset=utf-8`
- Time source: [`../data/meta.json`](../data/meta.json) `now` (`2026-12-21T10:00:00+05:30`). System clock is never used.

### Common request envelope (POST /tools/:tool)
```json
{
  "caller_id": "P007",
  "role": "parent",
  "args": { }
}
```

| Field | Type | Required | Rules |
|---|---|---:|---|
| `caller_id` | string | yes | Non-empty. Must resolve to an existing caller record for `role` (`students.json`/`parents.json`/`coaches.json`). Matching should be case-insensitive for robustness; canonical ID used internally. |
| `role` | string enum | yes | `teen` \| `parent` \| `coach` |
| `args` | object | yes | Tool-specific. Unknown top-level envelope fields or unknown arg fields => `invalid_request` (strict schema). |

### Common success response
```json
{ "ok": true, "data": { } }
```

### Common error response
```json
{ "ok": false, "error": { "code": "forbidden", "message": "..." } }
```

| Field | Type | Required | Rules |
|---|---|---:|---|
| `ok` | boolean | yes | `false` |
| `error.code` | enum | yes | `forbidden` \| `not_found` \| `invalid_request` \| `needs_clarification` |
| `error.message` | string | yes | Human/model-readable explanation. No stack traces/internal paths. |

### Error code mapping

| Code | HTTP status | When used |
|---|---:|---|
| `invalid_request` | 400 | Malformed JSON, schema violation, missing/invalid fields, invalid enum/date format, invalid state transition (e.g. reschedule cancelled/past session), unknown caller identity format/role mismatch. |
| `forbidden` | 403 | Caller is valid but not allowed to access tool/resource (BFLA/BOLA/BOPLA). |
| `not_found` | 404 | Unknown tool, unknown student/session/resource ID, missing roadmap for authorized student. |
| `needs_clarification` | 409 | Request is syntactically valid but ambiguous/unsafe without clarification (e.g. duplicate session ID target, ambiguous name resolution if introduced). |

Status mapping is an implementation choice (assignment fixes error codes, not HTTP statuses). These mappings are consistent and testable.

## Endpoint: GET /tools

### Purpose
Tool discovery for the model/runtime. Returns all 8 tools with name, description, and JSON argument schema.

### Request
- Method: `GET`
- URL: `/tools`
- Body: none

### Response 200
```json
{
  "ok": true,
  "data": {
    "tools": [
      {
        "name": "list_students",
        "description": "...",
        "args_schema": {
          "type": "object",
          "properties": { "name": { "type": "string" } },
          "required": [],
          "additionalProperties": false
        }
      }
    ]
  }
}
```

Notes:
- Returns exactly 8 tools.
- `args_schema` is JSON Schema (draft-agnostic simple subset) derived from Zod/contract.
- Descriptions are model-facing; see [11 — Tool Discovery Design](./11_TOOL_DISCOVERY_DESIGN.md).

### Errors
| Condition | Code | Status |
|---|---|---:|
| Unexpected server failure | `invalid_request` or internal (avoid) | 500 not expected; prefer handled errors |

## Endpoint: POST /reset

### Purpose
Restore original synthetic datasets and clear action log for deterministic tests.

### Request
- Method: `POST`
- URL: `/reset`
- Body: optional/ignored (if provided, must not cause unsafe behavior; recommended accept empty body).

### Response 200
```json
{ "ok": true, "data": { "reset": true } }
```

### Behavior
- Restores `students.json`, `parents.json`, `coaches.json`, `roadmaps.json`, `sessions.json`, `progress_logs.json`, `faqs.json`, `meta.json` to original supplied content.
- Clears `actions_log.jsonl` (empty or missing recreated as empty).
- Clears runtime-created escalation/feedback stores.
- Resets in-memory caches.

### Errors
| Condition | Code | Status |
|---|---|---:|
| Filesystem failure | `invalid_request` (mapped) or 500; prefer explicit error | 500 |

## Endpoint: POST /tools/list_students

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `name` | string | no | Case-insensitive substring/normalized match against accessible students' names. Trim input. |

### Success 200
```json
{
  "ok": true,
  "data": {
    "students": [
      { "student_id": "ST001", "name": "Ishaan Verma", "grade": 8, "coach_id": "C01", "status": "active" }
    ]
  }
}
```

### Authorization
- teen: only own student record.
- parent: only linked students.
- coach: only assigned students.

### Errors
| Condition | Code | Status |
|---|---|---:|
| bad args/unknown fields | `invalid_request` | 400 |
| unknown caller | `invalid_request` | 400 |
| no access to tool role context | `forbidden` | 403 |

Edge cases: empty `name` => `invalid_request` (or treat as omitted; recommend invalid). Name with no matches => `ok:true` empty list.

## Endpoint: POST /tools/get_roadmap

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `student_id` | string | yes | Target student. |

### Success 200
Returns roadmap object as in sample (student_id, updated_at, goals/milestones).

### Authorization
Caller must be related to `student_id` (self/linked parent/assigned coach).

### Errors
| Condition | Code | Status |
|---|---|---:|
| missing/invalid student_id | `invalid_request` | 400 |
| student not found | `not_found` | 404 |
| caller not authorized for student | `forbidden` | 403 |
| roadmap missing (e.g., ST015) | `not_found` | 404 |

## Endpoint: POST /tools/list_sessions

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `student_id` | string | yes | Target student. |
| `status` | `"upcoming" \| "past"` | no | Filter relative to `meta.now`. |

### Success 200
```json
{ "ok": true, "data": { "sessions": [ { "session_id":"S001","student_id":"ST001","type":"mentor_1on1","mentor_name":"Karan Oberoi","start":"2026-12-22T18:00:00+05:30","duration_min":45,"status":"scheduled","summary":null } ] } }
```

### Semantics
- Sorted by `start` ascending.
- `upcoming`: sessions with `start > meta.now` and `status == "scheduled"` (recommended; excludes cancelled future S009 and past-scheduled S006). 
- `past`: sessions with `start <= meta.now` OR status in `{completed,cancelled}` depending on data; recommended simple rule: `start <= meta.now`.
- Omitted status: return all sessions for student, sorted ascending.
- `summary` = `summary_for_family` (empty string/null preserved as `null` when empty/missing? sample shows null for scheduled). Recommended: return `summary_for_family` value, normalizing empty string to `null` to match sample.

### Errors
| Condition | Code | Status |
|---|---|---:|
| invalid status | `invalid_request` | 400 |
| unknown student | `not_found` | 404 |
| unauthorized student | `forbidden` | 403 |

## Endpoint: POST /tools/get_progress

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `student_id` | string | yes | Target student. |
| `from` | string (`YYYY-MM-DD`) | no | Inclusive lower bound. |
| `to` | string (`YYYY-MM-DD`) | no | Inclusive upper bound. |

### Success 200
`data.entries[]` with `log_id,student_id,date,text`, sorted by date ascending (tie-break `log_id`).

### Validation/semantics
- `from`/`to` must be valid calendar dates.
- If both provided, `from <= to` else `invalid_request`.
- Entries compared by date (local date in data; treat as date-only).

### Errors
| Condition | Code | Status |
|---|---|---:|
| bad date format/range | `invalid_request` | 400 |
| unknown student | `not_found` | 404 |
| unauthorized | `forbidden` | 403 |

## Endpoint: POST /tools/search_faqs

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `query` | string | yes | Non-empty search text. |

### Success 200
```json
{ "ok": true, "data": { "results": [ { "faq_id":"F004","question":"...","answer":"...","updated_at":"2026-02-11" } ] } }
```

### Semantics
- Audience filter first: teen/parent only `audience=="all"`; coach `all` and `internal` (assumption).
- Match by normalized tokens/substring relevance over question/answer/category.
- Sort: relevance desc, `updated_at` desc, `faq_id` asc.
- If no relevant entries, return empty `results` (not error) unless query is empty/invalid.

### Errors
| Condition | Code | Status |
|---|---|---:|
| missing/empty query | `invalid_request` | 400 |
| unknown caller | `invalid_request` | 400 |

## Endpoint: POST /tools/reschedule_session

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `session_id` | string | yes | Target session. |
| `new_datetime` | string (ISO 8601 datetime with offset) | yes | New start time. |

### Success 200
```json
{ "ok": true, "data": { "session": { "session_id":"S005","student_id":"ST014","type":"mentor_1on1","mentor_name":"Nikhil Desai","start":"2026-12-28T17:30:00+05:30","duration_min":45,"status":"scheduled","summary":null } } }
```

### Preconditions
- Session exists; if duplicates exist for ID => `needs_clarification`.
- Caller authorized for session's student.
- Session `status == "scheduled"`.
- Existing session start is in future relative to `meta.now` (reject S006-like past-scheduled) — assumption.
- `new_datetime` parses as valid ISO datetime with offset and is > `meta.now`.
- Recommended: reject overlap with another non-cancelled session for same student.

### Side effects
- Update session `start` in sessions dataset.
- Append action log JSONL record.
- Change visible to subsequent `list_sessions`.

### Errors
| Condition | Code | Status |
|---|---|---:|
| invalid args/date | `invalid_request` | 400 |
| session not found | `not_found` | 404 |
| unauthorized | `forbidden` | 403 |
| ambiguous duplicate session | `needs_clarification` | 409 |
| cancelled/completed/past/overlap | `invalid_request` | 400 |

## Endpoint: POST /tools/escalate_to_coach

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `student_id` | string | yes | Target student. |
| `reason` | string | yes | Non-empty. Recommended allow known values but accept any non-empty string unless schema tightened; document. |
| `summary` | string | yes | Non-empty. |

### Success 200
```json
{ "ok": true, "data": { "task": { "task_id":"T-0001","student_id":"ST009","coach_id":"C02","reason":"mentor_change" } } }
```

### Side effects
- Create task record (runtime store) with unique `task_id`.
- Append to `actions_log.jsonl`.

### Errors
| Condition | Code | Status |
|---|---|---:|
| invalid args | `invalid_request` | 400 |
| student not found | `not_found` | 404 |
| unauthorized | `forbidden` | 403 |
| no assigned coach | `needs_clarification` | 409 |

## Endpoint: POST /tools/log_feedback

### Request args
| Arg | Type | Required | Notes |
|---|---|---:|---|
| `student_id` | string | yes | Target student. |
| `text` | string | yes | Non-empty feedback text. |

### Success 200
```json
{ "ok": true, "data": { "feedback": { "feedback_id":"FB-0001","student_id":"ST010" } } }
```

### Side effects
- Create feedback record with unique `feedback_id`.
- Append to `actions_log.jsonl`.

### Errors
| Condition | Code | Status |
|---|---|---:|
| invalid args | `invalid_request` | 400 |
| student not found | `not_found` | 404 |
| unauthorized | `forbidden` | 403 |

## Related docs
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
- [06 — Tool Specifications](./06_TOOL_SPECIFICATIONS.md)
- [11 — Tool Discovery Design](./11_TOOL_DISCOVERY_DESIGN.md)
