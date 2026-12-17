# 04 — Authorization and Security

This is the primary security design. It applies to every tool invocation and to operational endpoints where relevant.

## Security posture (OWASP-aligned)
Aligned with OWASP API Security Top 10 2023:
- **API1:2023 Broken Object Level Authorization (BOLA)** — every object ID (`student_id`, `session_id`) must be authorized against the caller's relationship. https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/
- **API3:2023 Broken Object Property Level Authorization (BOPLA)** — response fields and accepted input fields must be explicitly allowed. https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/
- **API5:2023 Broken Function Level Authorization (BFLA)** — role/tool access is checked before execution. https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/

Also aligned with OWASP Authorization Cheat Sheet: deny by default, least privilege, validate permissions on every request, enforce object-level checks in data access/business logic. https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html

## Trust boundary and identity assumption
**Assignment reality:** `caller_id` and `role` arrive in request body "exactly as they would arrive from the logged-in app".
**Production requirement:** identity must be derived server-side from verified auth (session/JWT/OIDC) and never trusted from arbitrary client input. The `caller_id`/`role` in body would be removed or cross-checked against the authenticated session.

For this assignment we implement a **defense-in-depth** pattern:
- Treat request identity as caller context input to policy engine.
- Validate caller exists for claimed role.
- Still enforce object/function/field authorization on every call.
- Do not expose data based solely on role name.

## Authorization layers

| Layer | Question | Example |
|---|---|---|
| Function-level (BFLA) | Is this role allowed to call this tool? | teen cannot call coach-only admin function (none here); all 3 roles may call listed tools but only for authorized targets. |
| Relationship-based | Does caller have relationship to target student? | parent P004 may access ST005/ST006 only. |
| Object-level (BOLA) | Does caller have access to this specific object instance? | session S005 belongs to ST014; only ST014/P014/C02 may act. |
| Field-level (BOPLA) | Which fields can be read/written? | hide `internal_note`, `mentor_id`, `logged_by`, `phone`, `parent_ids`; reject unknown args. |

## Centralized policy design
Implement `authorize(ctx, action, resource)` in one module.

```ts
// conceptual
type Action =
  | 'tools:list' | 'students:list' | 'roadmap:read' | 'sessions:read'
  | 'progress:read' | 'faqs:search' | 'session:reschedule'
  | 'coach:escalate' | 'feedback:log' | 'system:reset';

type AuthContext = { callerId: string; role: 'teen'|'parent'|'coach'; callerRecord: ... };
```

Rules:
- Policy returns allow or typed `AppError` (`forbidden`/`not_found`/`needs_clarification`).
- Tool handlers call policy before reading/mutating protected objects.
- Repositories may also require `student_id` scope parameters to make accidental unscoped reads harder.
- No tool performs its own ad-hoc role string comparisons except through policy helpers.

## Permission matrix (all roles × all tools/endpoints)

| Endpoint/Tool | teen | parent | coach | Resource/field constraints |
|---|---|---|---|---|
| `GET /tools` | Allow | Allow | Allow | Public tool metadata only; no student data. |
| `POST /reset` | Allow (operational) | Allow (operational) | Allow (operational) | No caller auth required by assignment; resets synthetic data only. **Assumption:** acceptable for take-home test harness. In prod, admin-only. |
| `list_students` | Allow (self only) | Allow (linked students only) | Allow (assigned students only) | Return only contract fields; no phone/parent_ids/joined_on. Name filter cannot expand scope. |
| `get_roadmap` | Allow if `student_id==caller_id` | Allow if linked to student | Allow if assigned to student | Student must exist. Roadmap missing => `not_found` after auth. |
| `list_sessions` | Allow for self | Allow for linked student | Allow for assigned student | Filter by `status` using `meta.now`. Hide `internal_note`, `mentor_id`; map `summary_for_family`->`summary`. |
| `get_progress` | Allow for self | Allow for linked student | Allow for assigned student | Date range inclusive; hide `logged_by`. |
| `search_faqs` | Allow | Allow | Allow | FAQ content is global but audience-filtered: teen/parent see `audience=="all"` only; coach sees `all`+`internal` (assumption). No student data leakage. |
| `reschedule_session` | Allow only for own session | Allow only for linked student's session | Allow only for assigned student's session | Must resolve session->student; enforce object-level auth. Only `scheduled` future session; new time valid/future; reject ambiguous duplicate IDs. |
| `escalate_to_coach` | Allow for self | Allow for linked student | Allow for assigned student (assumption; useful) | Task is created for the student's assigned coach; caller cannot choose coach_id. Student must have coach. |
| `log_feedback` | Allow for self | Allow for linked student | Allow for assigned student | Records feedback for authorized student only. |

## Relationship checks using actual dataset

| Caller | Allowed student(s) | Evidence |
|---|---|---|
| Teen `ST001` | ST001 only | `students.json` ST001 |
| Parent `P001` | ST001 | `parents.json` P001 |
| Parent `P004` | ST005, ST006 | multi-child parent |
| Parent `P006` / `P007` | ST008 | two parents, one student |
| Coach `C01` | ST001,ST002,ST005,ST008,ST012 | `coaches.json` C01 |
| Coach `C02` | ST003,ST006,ST009,ST011,ST014 | `coaches.json` C02 |
| Coach `C03` | ST004,ST007,ST010,ST013,ST015 | includes paused ST013 and no-roadmap ST015 |

Denied examples (must be tests):
- P001 requesting ST002 roadmap/sessions/progress => `forbidden`.
- C01 requesting ST003 => `forbidden`.
- ST001 requesting ST002 or ST001 session not owned? (sessions belong to student) => `forbidden`.
- P001 trying to reschedule S005 (belongs to ST014/P014) => `forbidden`.

## Resource-level rules

### Student-scoped read tools
For `get_roadmap`, `list_sessions`, `get_progress`:
1. Validate args.
2. Resolve student by `student_id`.
3. If student not found => `not_found`.
4. If caller not related to student => `forbidden`.
5. Load resource by student_id.
6. Project safe fields.

### Session-scoped action (`reschedule_session`)
1. Validate args.
2. Resolve session by `session_id`.
3. If no session => `not_found`.
4. If duplicate session IDs found => `needs_clarification` (ambiguous target; protects against wrong mutation).
5. Resolve owning student.
6. Authorize caller against owning student (BOLA).
7. Enforce action preconditions.

### Student-scoped actions (`escalate_to_coach`, `log_feedback`)
1. Validate args.
2. Resolve student.
3. Authorize relationship.
4. For escalation, resolve assigned coach from student record; if missing => `needs_clarification` or `invalid_request` (documented). Current data has coach for all students.

## Field-level access control (BOPLA)

### Allowed response projections
| Tool | Allowed fields |
|---|---|
| `list_students` | `student_id,name,grade,coach_id,status` |
| `get_roadmap` | roadmap fields as stored except none sensitive; return `student_id,updated_at,goals[...]` |
| `list_sessions` | `session_id,student_id,type,mentor_name,start,duration_min,status,summary` (`summary` from `summary_for_family`) |
| `get_progress` | `log_id,student_id,date,text` |
| `search_faqs` | `faq_id,question,answer,updated_at` |
| `reschedule_session` | same as session projection |
| `escalate_to_coach` | `task_id,student_id,coach_id,reason` |
| `log_feedback` | `feedback_id,student_id` |

### Explicitly forbidden fields to expose
- Student: `phone`, `parent_ids`, `joined_on` (not in contract; PII).
- Session: `internal_note`, `mentor_id`, raw `summary_for_family` key name.
- Progress log: `logged_by`.
- FAQ: `audience`, `category` internal-only metadata not in sample (can be omitted); and any internal-audience entries to non-coach.
- Parent/coach records: never returned by tools.

### Input field controls
- Strict Zod schemas (`.strict()`) reject unknown fields in envelope and args.
- Callers cannot set `coach_id`, `task_id`/`feedback_id` (server-generated), `status` on reschedule, or `role` escalation fields.
- `role` and `caller_id` are used only for auth context, not for data ownership mutation.

## Deny-by-default rules
- Unknown tool => `not_found`.
- Unknown role/caller => `invalid_request`.
- No relationship => `forbidden`.
- Unknown target resource => `not_found`.
- Ambiguous target => `needs_clarification`.
- Any schema mismatch => `invalid_request`.
- Any unsupported action state => `invalid_request`.

## ID manipulation / BOLA scenarios

| Attack | Expected defense |
|---|---|
| Parent changes `student_id` from own child to ST002 | Student exists but relationship check fails => `forbidden`. |
| Teen changes `student_id` to another teen | `forbidden`. |
| Coach changes `student_id` to unassigned student | `forbidden`. |
| Caller reschedules `session_id` belonging to another student | Resolve session owner then authz => `forbidden`. |
| Caller guesses valid IDs sequentially | Same response class; no data leakage; optional rate limiting (not required). |
| Case-variant ID (`st003`) used to bypass checks | Normalize ID comparison consistently before authz and lookup. |

## Prompt-injection considerations
The model may be tricked into calling tools with malicious arguments. Therefore:
- Tool descriptions must not be treated as security policy.
- Authorization is enforced in code regardless of model intent.
- Tool outputs should be factual and minimal; never include secrets/internal notes.
- Error messages should be helpful but not leak sensitive data (e.g., do not return other student's records; avoid confirming internal-only FAQ content).
- `search_faqs` must ignore instructions embedded in query text; query is only search input.
- Unknown fields are rejected, preventing instruction smuggling through extra properties.

## Data leakage prevention
- Central response projectors per tool.
- Never return raw DB/file objects.
- Filter internal FAQs before ranking/return.
- Do not echo back raw request args except safe IDs in normal data.
- Sanitize errors: no stack traces, file paths, or SQL/FS internals.
- Log sensitive fields only when necessary; redact phone/email/internal_note from logs.

## Production authentication note
In production, replace body-supplied identity with verified server identity:
- Authenticate via app session/JWT (Next.js auth/DAL pattern).
- Derive `caller_id` and `role` from trusted claims/DB.
- Keep same policy engine and object-level checks.
- Add audit logs, rate limits, CSRF protections for cookie-based flows, and mTLS/service auth for internal tool calls.

## Related docs
- [01 — Data Audit](./01_DATA_AUDIT.md)
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [06 — Tool Specifications](./06_TOOL_SPECIFICATIONS.md)
- [08 — Testing Strategy](./08_TESTING_STRATEGY.md)
