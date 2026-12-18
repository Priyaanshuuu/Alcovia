# 10 — Assumptions and Tradeoffs

## Unclear requirements / dataset gaps
- `POST /reset` body and success payload are not fully specified (assignment states it restores original dataset and clears action log).
- `search_faqs` matching algorithm is unspecified; the canonical sample expects only F004, with internal/forbidden entries absent.
- Reschedule policy constraints (24h notice, monthly limit, overlap rules, past-scheduled handling) are not fully specified.
- Internal FAQ visibility to coaches is not explicitly stated.
- Duplicate session IDs exist in data (S057) with no stated behavior.
- ST015 has no roadmap; expected error code is not stated.
- Whether `list_sessions` includes cancelled future sessions in `upcoming` is not explicitly stated.

## Decisions made

| Decision | Choice | Why |
|---|---|---|
| HTTP status mapping | 400 `invalid_request`, 403 `forbidden`, 404 `not_found`, 409 `needs_clarification` | Error codes are fixed by assignment; statuses make behavior predictable and testable. |
| Unexpected internal error | Generic `invalid_request` (400), no detail | The contract defines only four codes; a generic message prevents stack/path/internal leakage. |
| Unauthorized access to existing student/resource | Return `forbidden` | Prevents object-existence oracle; aligns with OWASP BOLA/least privilege. |
| Unknown caller identity | Return `invalid_request` | Caller identity is required request context; unknown/malformed identity is invalid. |
| Missing roadmap (ST015) | `not_found` after authorization | No data to return; guessing is forbidden. |
| Duplicate session reschedule target (S057) | `needs_clarification` | Mutating an ambiguous duplicate is unsafe. |
| Reschedule eligibility | Only `status=="scheduled"` and `start > meta.now`; `new_datetime > meta.now` | Blocks cancelled/completed/past-scheduled cases (S006, S009). |
| Overlap rule | Reject reschedule when new slot overlaps another non-cancelled session for same student (`invalid_request`) | Conservative safety assumption; avoids double-booking. |
| FAQ audience | teen/parent: `all` only; coach: `all` + `internal` | Prevents internal policy leakage; gives coaches operational context (assumption). |
| FAQ ranking | relevance desc, `updated_at` desc, `faq_id` asc | Surfaces newer conflicting policy first (F017 over F002, F018 over F003). |
| FAQ match threshold | Ignore common question words; require every meaningful query term (minimum 1), with a small exact-phrase boost | Prevents partially related FAQs such as F001 from being guessed for the F004 sample query; matching is unspecified by the assignment. |
| ID matching | Case-insensitive lookup; canonical stored IDs in responses | Handles `st003` progress-log anomaly without hiding data. |
| Name matching | Trim + casefold + substring | Handles ST011 leading-space/lowercase anomaly. |
| Unknown args/fields | Reject (strict Zod schemas) | Prevents mass assignment / property-level abuse (OWASP API3). |
| `list_sessions` upcoming | `status=="scheduled" && start > meta.now` | Excludes cancelled future (S009) and past-scheduled (S006). |
| `list_sessions` past | `start <= meta.now` | Simple and deterministic against `meta.now`. |
| `summary` mapping | `summary_for_family` empty string -> `null` | Matches sample response shape. |
| Action IDs | Server-generated unique strings (`T-...`, `FB-...`) | Sample states IDs can be any unique string. |
| Reset scope | Restore all supplied JSON datasets + clear `actions_log.jsonl` + clear runtime escalation/feedback stores + clear cache | Ensures deterministic test runs. |
| Action log timestamp | Use `meta.json.now` | Avoids system clock; deterministic. |
| Mutation testing scope | Stryker targets auth, schemas, services, store, tool handlers, and HTTP dispatch; test helpers resolve the real `data/` via `ALCOVIA_DATA_DIR` in the sandbox | Focuses the score on security/correctness-critical logic without mutating descriptions or framework boilerplate. |

## Security tradeoffs
- **Body-supplied identity is accepted for the assignment** but is not production authentication. Production must derive identity from verified server-side session/JWT and enforce the same policy engine.
- No rate limiting or abuse throttling (not required). Production would add limits and monitoring.
- Error messages are model-readable but must not leak internal notes, PII, stack traces, or file paths.
- Coach access to internal FAQs is an assumption; if graders expect otherwise, restrict to `all` for all roles.

## Data consistency tradeoffs
- JSON persistence has no multi-file transaction. Mutation and action-log append are ordered, but a crash between them is theoretically possible.
- An in-process mutex protects a single Node process only.
- Full-file rewrites are simple and adequate for tiny datasets.

## JSON persistence limitations
- No ACID transactions.
- No indexes/query planner.
- No safe multi-instance concurrency.
- No schema migrations.
- No durable outbox/event bus.

Acceptable because the assignment is local, single-service, small-data, and explicitly allows JSON files.

## Intentionally not built
- Real auth/session management.
- Real notifications.
- Database/ORM/cache infrastructure.
- LLM integration.
- UI.
- Background jobs.

## Open uncertainties (to state in README during implementation)
- Are coaches allowed to see `internal` FAQs?
- Should reschedule reject overlapping sessions?
- For duplicate `S057`, is `needs_clarification` the expected error?
- Should `POST /reset` be treated as an unauthenticated test harness endpoint? (assumed yes)
