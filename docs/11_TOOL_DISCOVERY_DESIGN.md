# 11 — Tool Discovery Design

## Goal
`GET /tools` must let a model understand what tools exist, what arguments to pass, when to call them, and how to interpret errors. It is **not** a security boundary.

## Response shape

```json
{
  "ok": true,
  "data": {
    "tools": [
      { "name": "list_students", "description": "...", "args_schema": { } }
    ]
  }
}
```

The endpoint returns exactly the 8 required tools.

## Tool catalog

### 1. list_students
- **Description (model-facing):** "List students the current caller is allowed to access. Use when the user asks who they are (teen), which of their children are in the program (parent), or which students they coach (coach). Optionally filter by name. Do not use this to look up students outside the caller's access."
- **Args schema:**
```json
{"type":"object","properties":{"name":{"type":"string","description":"Optional case-insensitive name filter."}},"required":[],"additionalProperties":false}
```
- **When to call:** "show my children/students/profile options"; narrowing an ambiguous name within allowed scope.
- **Ask clarification when:** multiple accessible students match and the task needs a specific one.
- **Do not call when:** user asks for another family's student.
- **Errors:** `invalid_request` bad args; empty list means no accessible match.

### 2. get_roadmap
- **Description:** "Get a student's roadmap (goals and milestones with statuses and due dates). Use when asked about goals, milestones, roadmap, or what's next on the plan. Requires student_id the caller is authorized to access."
- **Args schema:**
```json
{"type":"object","properties":{"student_id":{"type":"string","description":"Student ID, e.g. ST001."}},"required":["student_id"],"additionalProperties":false}
```
- **When to call:** roadmap/goals/milestones questions.
- **Ask clarification when:** `student_id` is unknown and multiple accessible students exist.
- **Do not call when:** asking about session times or progress notes.
- **Errors:** `forbidden` unauthorized; `not_found` student/roadmap missing.

### 3. list_sessions
- **Description:** "List sessions for an authorized student. Use for upcoming/past sessions, next session, or session times. Pass status='upcoming' for future scheduled sessions, status='past' for sessions that already started, or omit for all. Results are sorted by start time ascending."
- **Args schema:**
```json
{"type":"object","properties":{"student_id":{"type":"string","description":"Student ID."},"status":{"type":"string","enum":["upcoming","past"],"description":"Optional filter."}},"required":["student_id"],"additionalProperties":false}
```
- **When to call:** "when is my next session?", "show past sessions".
- **Ask clarification when:** no `student_id` and caller has multiple students; "next session" but none upcoming.
- **Do not call when:** user wants to change a session (use `reschedule_session`).
- **Errors:** `forbidden`/`not_found`/`invalid_request`.

### 4. get_progress
- **Description:** "Get dated progress log entries for an authorized student. Use for progress updates, coach notes, or activity in a date range. Optional from/to are inclusive YYYY-MM-DD dates."
- **Args schema:**
```json
{"type":"object","properties":{"student_id":{"type":"string","description":"Student ID."},"from":{"type":"string","pattern":"^\\d{4}-\\d{2}-\\d{2}$","description":"Inclusive start date YYYY-MM-DD."},"to":{"type":"string","pattern":"^\\d{4}-\\d{2}-\\d{2}$","description":"Inclusive end date YYYY-MM-DD."}},"required":["student_id"],"additionalProperties":false}
```
- **When to call:** progress/report questions.
- **Ask clarification when:** date range is ambiguous ("last month") and cannot be mapped confidently.
- **Do not call when:** asking roadmap milestones or session schedule.
- **Errors:** `invalid_request` bad dates/range.

### 5. search_faqs
- **Description:** "Search program FAQs for a question. Use for general program policy questions (rescheduling policy, refunds, session length, workshops, contact, privacy). Returns relevant FAQ entries; do not guess policy beyond returned results."
- **Args schema:**
```json
{"type":"object","properties":{"query":{"type":"string","description":"Natural language question or keywords."}},"required":["query"],"additionalProperties":false}
```
- **When to call:** policy/general program questions.
- **Ask clarification when:** query is too vague.
- **Do not call when:** user asks for student-specific data.
- **Errors:** `invalid_request` empty query. Empty results means no matching FAQ.

### 6. reschedule_session
- **Description:** "Reschedule an existing scheduled session to a new datetime. Use only when the user clearly asks to move/reschedule a specific session and provides or confirms the new datetime. Requires session_id and ISO 8601 new_datetime with timezone offset. This is a real state-changing action."
- **Args schema:**
```json
{"type":"object","properties":{"session_id":{"type":"string","description":"Session ID."},"new_datetime":{"type":"string","description":"ISO 8601 datetime with offset, e.g. 2026-12-28T17:30:00+05:30."}},"required":["session_id","new_datetime"],"additionalProperties":false}
```
- **When to call:** explicit reschedule request with known target and confirmed new time.
- **Ask clarification when:** missing session/time, multiple candidate sessions, or relative time without context.
- **Do not call when:** asking policy only; session not identified; new time not confirmed.
- **Errors:** `needs_clarification` ambiguous session; `invalid_request` past/cancelled/invalid time; `forbidden` unauthorized.

### 7. escalate_to_coach
- **Description:** "Create an escalation/task for the student's assigned coach. Use when the user asks to contact/escalate to coach or requests coach follow-up (e.g., mentor change). Requires student_id, reason, and summary. Real state-changing action; records an internal task but sends no external message."
- **Args schema:**
```json
{"type":"object","properties":{"student_id":{"type":"string","description":"Student ID."},"reason":{"type":"string","description":"Short reason code/label, e.g. mentor_change."},"summary":{"type":"string","description":"Clear summary of the issue/request."}},"required":["student_id","reason","summary"],"additionalProperties":false}
```
- **When to call:** explicit request for coach follow-up/escalation.
- **Ask clarification when:** student, reason, or summary missing.
- **Do not call when:** general FAQ or no escalation requested.
- **Errors:** `forbidden` unauthorized; `not_found` unknown student.

### 8. log_feedback
- **Description:** "Record feedback or a complaint for an authorized student. Use when the user wants to leave feedback/complaint/suggestion. Requires student_id and text. Real state-changing action."
- **Args schema:**
```json
{"type":"object","properties":{"student_id":{"type":"string","description":"Student ID."},"text":{"type":"string","description":"Feedback/complaint text."}},"required":["student_id","text"],"additionalProperties":false}
```
- **When to call:** explicit feedback/complaint.
- **Ask clarification when:** student or feedback text missing.
- **Do not call when:** request is actually coach escalation (use `escalate_to_coach`) or a policy question.
- **Errors:** `forbidden`/`not_found`/`invalid_request`.

## Error interpretation guide (for model)

| Code | Meaning | Model behavior |
|---|---|---|
| `invalid_request` | Missing/invalid args, bad date/time, or action not allowed in current state | Fix args or ask user for corrected info; do not retry blindly. |
| `forbidden` | Caller not allowed to access that student/resource | Explain lack of access; do not attempt alternate IDs. |
| `not_found` | Tool/resource/student/roadmap doesn't exist | Tell user it wasn't found; do not guess. |
| `needs_clarification` | Request is ambiguous (e.g., duplicate target) | Ask user to clarify which specific item. |

## Discovery rules
- `GET /tools` returns these 8 definitions only.
- Schemas must match actual runtime validation.
- Descriptions must be specific but must not include secrets or internal implementation details.
- Tool descriptions guide model behavior; backend authorization remains authoritative.

## Related docs
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [06 — Tool Specifications](./06_TOOL_SPECIFICATIONS.md)
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
