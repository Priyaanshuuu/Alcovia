# 08 — Testing Strategy

## Goals
- Prove correctness against the assignment contract and `sample_calls.json`.
- Prove privacy/authorization fail closed (BOLA/BFLA/BOPLA).
- Prove mutations are real, logged, and visible after reset/mutation.
- Catch data-driven edge cases from [01 — Data Audit](./01_DATA_AUDIT.md).

## Test stack
- **Vitest** (`vitest run`) with Node environment.
- Integration tests call Next.js Route Handlers directly (`POST/GET` Request objects) or run against local server; prefer handler-level integration for speed/determinism.
- Each test uses a fresh runtime data copy (`POST /reset` in `beforeEach` or temp runtime dir).

## Test layers

| Layer | Scope | Examples |
|---|---|---|
| Unit | Pure logic | ID normalization, date parsing, upcoming/past classifier, FAQ ranking, projection, Zod schemas |
| Integration (route) | HTTP contract + wiring | `POST /tools/list_students` returns sample-shaped response |
| Authorization | Policy decisions | role/resource/field access matrix |
| Negative/abuse | Bad inputs and tampering | missing args, unknown fields, wrong IDs, malformed JSON |
| Mutation/sequence | State over time | reschedule then list_sessions; reset restores |
| Discovery/schema | `GET /tools` | all 8 tools present, schemas valid |

## Required explicit cases (must exist)

| Case | Expected |
|---|---|
| Parent accesses unrelated student (P001 -> ST002) | `403 forbidden` |
| Coach accesses unassigned student (C01 -> ST003) | `403 forbidden` |
| Teen accesses another teen's info (ST001 -> ST002) | `403 forbidden` |
| Unauthorized action execution (parent/teen/coach wrong target reschedule/escalate/feedback) | `403 forbidden` |
| Invalid session rescheduling (bad date/cancelled/past/not found) | `invalid_request` or `not_found` as appropriate |
| Missing or ambiguous data (ST015 roadmap missing, S057 duplicate) | `not_found` / `needs_clarification` |
| Invalid date/time | `invalid_request` |
| Data changes appear in subsequent requests | reschedule visible in `list_sessions` |
| Action log correctness | JSONL line appended for each successful action only |
| Reset restores original data | S005 returns to original start; action log cleared |

## Test matrix

### A. Contract/discovery
| ID | Test | Expected |
|---|---|---|
| C1 | `GET /tools` returns 8 tools | names match required set |
| C2 | each tool has description + args schema | non-empty description; schema has type/properties/required/additionalProperties |
| C3 | `POST /reset` clears mutations | `ok:true`, subsequent reads show original data |
| C4 | response envelope success | `{ok:true,data}` only |
| C5 | response envelope error | `{ok:false,error:{code,message}}` only |

### B. Authorization matrix (sample)
| ID | Caller | Tool | Target | Expected |
|---|---|---|---|---|
| A1 | P001 parent | get_roadmap | ST001 | 200 ok |
| A2 | P001 parent | get_roadmap | ST002 | 403 forbidden |
| A3 | P004 parent | list_students | - | contains ST005,ST006 only |
| A4 | P006 parent | get_progress | ST008 | 200 ok |
| A5 | P007 parent | get_progress | ST008 | 200 ok |
| A6 | C01 coach | list_sessions | ST001 | 200 ok |
| A7 | C01 coach | list_sessions | ST003 | 403 forbidden |
| A8 | ST001 teen | get_roadmap | ST001 | 200 ok |
| A9 | ST001 teen | get_roadmap | ST002 | 403 forbidden |
| A10 | ST001 teen | reschedule_session | S005 (ST014) | 403 forbidden |
| A11 | P001 parent | reschedule_session | S005 | 403 forbidden |
| A12 | P014 parent | reschedule_session | S005 | 200 ok |
| A13 | C02 coach | escalate_to_coach | ST009 | 200 ok |
| A14 | C01 coach | escalate_to_coach | ST009 | 403 forbidden |

### C. Validation/negative
| ID | Test | Expected |
|---|---|---|
| N1 | malformed JSON body | 400 `invalid_request` |
| N2 | missing `caller_id`/`role`/`args` | 400 `invalid_request` |
| N3 | unknown role | 400 `invalid_request` |
| N4 | unknown tool name | 404 `not_found` |
| N5 | unknown extra arg (e.g., `student_id` plus `hack:true`) | 400 `invalid_request` |
| N6 | missing required arg | 400 `invalid_request` |
| N7 | invalid `status` for list_sessions | 400 `invalid_request` |
| N8 | invalid date format for get_progress | 400 `invalid_request` |
| N9 | `from > to` | 400 `invalid_request` |
| N10 | invalid/new_datetime not ISO | 400 `invalid_request` |
| N11 | unknown caller identity | 400 `invalid_request` |

### D. Data/edge cases
| ID | Test | Expected |
|---|---|---|
| E1 | get_roadmap ST015 (authorized C03/P015/ST015) | 404 `not_found` |
| E2 | get_progress ST015 | 200 empty entries |
| E3 | list_students name filter matches ST011 with weird casing/space | ST011 returned |
| E4 | progress ST003 includes L010 despite lowercase `st003` | L010 present |
| E5 | list_sessions upcoming excludes S006 and S009 | not present |
| E6 | list_sessions past includes S006 | present |
| E7 | reschedule S057 duplicate | 409 `needs_clarification` |
| E8 | reschedule S009 cancelled | 400 `invalid_request` |
| E9 | reschedule S006 past-scheduled | 400 `invalid_request` |
| E10 | reschedule to past datetime | 400 `invalid_request` |
| E11 | search_faqs teen/parent does not return F020/F021 | absent |
| E12 | search_faqs coach may return internal (if policy chosen) | present when relevant |
| E13 | search_faqs reschedule query ranks F017 before F002 | order checked |
| E14 | list_sessions omits internal_note/mentor_id; summary mapped | fields absent/mapped |

### E. Mutation/sequence
| ID | Test | Expected |
|---|---|---|
| M1 | reschedule S005 then list_sessions ST014 upcoming | new start visible |
| M2 | reschedule then reset then list_sessions | original start restored |
| M3 | escalate_to_coach appends actions_log.jsonl | one valid JSON line with tool/caller/args/result |
| M4 | log_feedback appends actions_log.jsonl | one valid JSON line |
| M5 | failed action does not append log | no new line |
| M6 | two sequential reschedules | second uses updated state; both logged if successful |
| M7 | reschedule to overlapping slot (if rule enabled) | 400 `invalid_request` |

## Action log assertions
For every successful action:
- file exists and ends with newline.
- last line parses as JSON.
- contains `tool`, `caller_id`, `role`, `timestamp` (`meta.now`), `args`, `result`.
- `timestamp` equals current `meta.now` (deterministic).

For failed action:
- line count unchanged.

## Reset tests
- After mutation, `POST /reset` returns ok.
- `sessions.json` runtime copy matches original S005 start.
- `actions_log.jsonl` is empty.
- runtime escalation/feedback stores cleared.

## Security-focused tests ("hidden test" mindset)
- IDOR/BOLA: swap `student_id`, `session_id` across all tools.
- BFLA: attempt disallowed tool semantics by role (where applicable).
- BOPLA/mass assignment: extra fields (`role escalation`, `coach_id`, `is_admin`, `internal_note`) rejected.
- Data leakage: responses never contain `internal_note`, `mentor_id`, `logged_by`, `phone`, `parent_ids`, `joined_on`.
- Audience leakage: internal FAQs hidden from teen/parent.
- Injection strings in query/text/reason/summary treated as data, not commands.

## Execution
```bash
npm run test        # vitest run
npm run test:watch  # vitest
```

## Coverage expectations
- 100% of tool handlers and policy branches for authorization decisions.
- All 8 tools happy path + at least 2 negative paths each.
- All 4 error codes exercised.

## Related docs
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [06 — Tool Specifications](./06_TOOL_SPECIFICATIONS.md)
- [09 — Implementation Plan](./09_IMPLEMENTATION_PLAN.md)
