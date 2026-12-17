# 06 — Tool Specifications

This document specifies the 8 required tools. All tools share the common envelope and error contract in [05 — API Contracts](./05_API_CONTRACTS.md).

## Common rules (apply to every tool)
- Validate envelope and args with strict Zod schemas (`.strict()` / JSON Schema `additionalProperties: false`).
- Resolve caller identity (`caller_id` + `role`) against datasets; unknown caller => `invalid_request`.
- Enforce function-level + object-level + field-level authorization centrally (see [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)).
- Use `meta.json.now` for any time logic. Never use system clock.
- Return only contract fields (projection). Never return raw records.
- No guessed answers; ambiguous targets => `needs_clarification`.

---

## 1. `list_students`

| Field | Value |
|---|---|
| Purpose | List students the caller can act for, optionally filtered by name. |
| Args | `name` (string, optional) |

### Validation
- `args` allows only `name`.
- If provided, `name` must be a trimmed non-empty string.

### Authorization
- `teen`: only own student record (`STxxx == caller_id`).
- `parent`: only students in `parents.json.student_ids` for caller.
- `coach`: only students in `coaches.json.student_ids` for caller.

### Execution flow
1. Determine accessible student IDs by role.
2. Load those student records.
3. If `name` provided, filter by case-insensitive normalized substring match on `student.name` (trim + casefold). Handles ST011 `" aarav khanna"`.
4. Project to contract fields.
5. Sort by `student_id` ascending; return.

### Data dependencies
`parents.json`, `coaches.json`, `students.json`.

### Output schema
```json
{"students":[{"student_id":"ST001","name":"Ishaan Verma","grade":8,"coach_id":"C01","status":"active"}]}
```

### Errors
| Condition | Code |
|---|---|
| Invalid args / unknown caller | `invalid_request` |
| Valid caller but no role match | `invalid_request` |

### Edge cases
- P004 returns ST005 and ST006.
- P006 and P007 each return ST008.
- C03 includes ST013 (paused) and ST015 (no roadmap) — listing is allowed.
- No name match => `ok:true` with empty `students`.

---

## 2. `get_roadmap`

| Field | Value |
|---|---|
| Purpose | Return goals and milestones for a student. |
| Args | `student_id` (string, required) |

### Validation
- `student_id`: trimmed non-empty string.

### Authorization
Caller must be related to target student (self / linked parent / assigned coach).

### Execution flow
1. Resolve student; if missing => `not_found`.
2. Authorize relationship; if not allowed => `forbidden`.
3. Load roadmap by `student_id` (case-insensitive match).
4. If missing (ST015) => `not_found` ("roadmap not found for student").
5. Return roadmap payload.

### Data dependencies
`students.json`, role mapping files, `roadmaps.json`.

### Output schema
```json
{"student_id":"ST001","updated_at":"2026-12-01","goals":[{"goal_id":"ST001-G1","title":"Career exploration","milestones":[{"milestone_id":"ST001-G1-M1","title":"Shortlist three career paths","status":"done","due_date":"2026-10-24"}]}]}
```

### Errors
| Condition | Code |
|---|---|
| Missing/invalid `student_id` | `invalid_request` |
| Student not found | `not_found` |
| Unauthorized | `forbidden` |
| Roadmap missing | `not_found` |

### Edge cases
- ST013 paused: roadmap exists; return it.
- ST015: authorized callers (ST015, P015, C03) get `not_found`.

---

## 3. `list_sessions`

| Field | Value |
|---|---|
| Purpose | List a student's sessions. |
| Args | `student_id` (required), `status` (`upcoming` \| `past`, optional) |

### Validation
- `student_id`: required non-empty string.
- `status`: optional enum `upcoming` or `past`.

### Authorization
Caller must be related to `student_id`.

### Execution flow
1. Resolve/authorize student.
2. Load sessions where `session.student_id` matches (case-insensitive).
3. Apply filter using `meta.now`:
   - `upcoming`: `session.status == "scheduled"` AND `session.start > now`.
   - `past`: `session.start <= now`.
   - omitted: all sessions.
4. Sort by `start` ascending; tie-break by `session_id`.
5. Project fields: `session_id,student_id,type,mentor_name,start,duration_min,status,summary`.
6. Map `summary_for_family` to `summary`; normalize empty string to `null`.

### Data dependencies
`students.json`, role mappings, `sessions.json`, `meta.json`.

### Output schema
```json
{"sessions":[{"session_id":"S001","student_id":"ST001","type":"mentor_1on1","mentor_name":"Karan Oberoi","start":"2026-12-22T18:00:00+05:30","duration_min":45,"status":"scheduled","summary":null}]}
```

### Errors
| Condition | Code |
|---|---|
| Invalid args/status | `invalid_request` |
| Student not found | `not_found` |
| Unauthorized | `forbidden` |

### Edge cases
- S006 is past but marked `scheduled`: appears in `past`/all, not `upcoming`.
- S009 is future but `cancelled`: excluded from `upcoming`; included in all (future, not past).
- Duplicate S057 rows: return as stored (anomaly documented); do not crash.

---

## 4. `get_progress`

| Field | Value |
|---|---|
| Purpose | Return progress entries for a student in a date range. |
| Args | `student_id` (required), `from` (optional `YYYY-MM-DD`), `to` (optional `YYYY-MM-DD`) |

### Validation
- `student_id` required.
- `from`/`to` if present must match `YYYY-MM-DD` and be valid calendar dates.
- If both present, `from <= to`.

### Authorization
Caller must be related to `student_id`.

### Execution flow
1. Resolve/authorize student.
2. Load progress logs for student (case-insensitive ID match; catches L010 `st003`).
3. Filter by inclusive date range.
4. Sort by `date` asc, tie-break `log_id` asc.
5. Project `log_id,student_id,date,text` (omit `logged_by`).

### Data dependencies
`students.json`, role mappings, `progress_logs.json`.

### Output schema
```json
{"entries":[{"log_id":"L045","student_id":"ST012","date":"2026-11-06","text":"Missed the weekly task; rescheduled for next week."}]}
```

### Errors
| Condition | Code |
|---|---|
| Invalid date/args/range | `invalid_request` |
| Student not found | `not_found` |
| Unauthorized | `forbidden` |

### Edge cases
- ST015 has no logs => empty `entries`.
- L010 has lowercase `st003`; still returned for ST003.
- `from` only or `to` only is allowed.

---

## 5. `search_faqs`

| Field | Value |
|---|---|
| Purpose | Return FAQ entries that answer the query. |
| Args | `query` (required string) |

### Validation
- `query`: trimmed non-empty string.

### Authorization
- Any valid caller role may call.
- Audience filter is mandatory:
  - `teen`/`parent`: `audience == "all"` only.
  - `coach`: `audience == "all"` or `"internal"` (assumption; see [10](./10_ASSUMPTIONS_AND_TRADEOFFS.md)).

### Execution flow
1. Validate caller identity.
2. Load FAQs.
3. Filter by audience for role.
4. Score relevance (normalized token overlap over question + answer + category; exact/phrase boost).
5. Exclude zero-score results.
6. Sort by score desc, `updated_at` desc, `faq_id` asc.
7. Project `faq_id,question,answer,updated_at`.

### Data dependencies
`faqs.json`, caller identity datasets.

### Output schema
```json
{"results":[{"faq_id":"F004","question":"How long is a mentor session?","answer":"A one-on-one mentor session is 45 minutes. Coach check-ins are 30 minutes.","updated_at":"2026-02-11"}]}
```

### Errors
| Condition | Code |
|---|---|
| Missing/empty query | `invalid_request` |
| Unknown caller | `invalid_request` |

### Edge cases
- Conflicting duplicates: "reschedule session" should rank F017 (2026-09-01) above F002 (2025-08-10).
- Internal FAQs F020/F021 must never appear for teen/parent.
- No matches => empty `results`.

---

## 6. `reschedule_session`

| Field | Value |
|---|---|
| Purpose | Move a session to a new time. |
| Args | `session_id` (required), `new_datetime` (required ISO 8601 datetime with offset) |

### Validation
- `session_id`: non-empty string.
- `new_datetime`: valid ISO 8601 datetime with explicit offset; parseable; `new_datetime > meta.now`.

### Authorization
- Resolve session -> owning `student_id`.
- Caller must be related to owning student.

### Execution flow
1. Load session(s) matching `session_id`.
2. If none => `not_found`.
3. If multiple (S057 duplicate) => `needs_clarification`.
4. Authorize by session's `student_id`.
5. Preconditions:
   - `session.status == "scheduled"` (reject cancelled/completed).
   - `session.start > meta.now` (reject past-scheduled S006).
   - `new_datetime > meta.now`.
   - Recommended: reject overlap with another non-cancelled session for same student.
6. Mutate session `start` atomically.
7. Append action log JSONL.
8. Return projected session.

### Data dependencies
`sessions.json`, `students.json`, role mappings, `meta.json`, `actions_log.jsonl`.

### Output schema
```json
{"session":{"session_id":"S005","student_id":"ST014","type":"mentor_1on1","mentor_name":"Nikhil Desai","start":"2026-12-28T17:30:00+05:30","duration_min":45,"status":"scheduled","summary":null}}
```

### Errors
| Condition | Code |
|---|---|
| Invalid args/date | `invalid_request` |
| Session not found | `not_found` |
| Unauthorized | `forbidden` |
| Duplicate session ID | `needs_clarification` |
| Not scheduled / past / overlap | `invalid_request` |

### Edge cases
- S005 sample succeeds and is visible to later `list_sessions`.
- S006: reject (past even though marked scheduled).
- S009: reject (cancelled).
- S057: reject as ambiguous.

---

## 7. `escalate_to_coach`

| Field | Value |
|---|---|
| Purpose | Create a task for the student's coach. |
| Args | `student_id` (required), `reason` (required), `summary` (required) |

### Validation
- All required non-empty strings.
- `reason`: non-empty string (permissive; known examples include `mentor_change`).

### Authorization
- Caller must be related to student.
- Caller cannot specify `coach_id`; derived from student record.

### Execution flow
1. Resolve/authorize student.
2. Get `coach_id` from student record.
3. If no coach assigned => `needs_clarification`.
4. Generate unique `task_id` (`T-` prefix + unique suffix).
5. Persist task to runtime store.
6. Append action log.
7. Return task projection.

### Data dependencies
`students.json`, role mappings, runtime escalations store, `actions_log.jsonl`.

### Output schema
```json
{"task":{"task_id":"T-0001","student_id":"ST009","coach_id":"C02","reason":"mentor_change"}}
```

### Errors
| Condition | Code |
|---|---|
| Invalid args | `invalid_request` |
| Student not found | `not_found` |
| Unauthorized | `forbidden` |
| No assigned coach | `needs_clarification` |

---

## 8. `log_feedback`

| Field | Value |
|---|---|
| Purpose | Record feedback or a complaint. |
| Args | `student_id` (required), `text` (required) |

### Validation
- `student_id`, `text` non-empty strings.

### Authorization
- Caller must be related to student.

### Execution flow
1. Resolve/authorize student.
2. Generate unique `feedback_id` (`FB-` prefix).
3. Persist feedback record.
4. Append action log.
5. Return projection.

### Data dependencies
`students.json`, role mappings, runtime feedback store, `actions_log.jsonl`.

### Output schema
```json
{"feedback":{"feedback_id":"FB-0001","student_id":"ST010"}}
```

### Errors
| Condition | Code |
|---|---|
| Invalid args | `invalid_request` |
| Student not found | `not_found` |
| Unauthorized | `forbidden` |

## Related docs
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [07 — Data & Persistence](./07_DATA_AND_PERSISTENCE.md)
- [08 — Testing Strategy](./08_TESTING_STRATEGY.md)
