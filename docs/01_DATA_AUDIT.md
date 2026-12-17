# 01 — Data Audit

## Scope
Audit based on direct inspection of [`../data/`](../data/) (2026-12-17). Findings come from file inspection and scripted JSON consistency checks (`node`).

Files audited: `meta.json`, `students.json`, `parents.json`, `coaches.json`, `roadmaps.json`, `sessions.json`, `progress_logs.json`, `faqs.json`, `sample_calls.json`.

## 1. Per-file structure (observed)

| File | Shape | Count | Observed fields |
|---|---|---:|---|
| `meta.json` | object | 3 | `now` (ISO 8601, +05:30), `timezone` (`Asia/Kolkata`), `note` |
| `students.json` | array | 15 | `student_id`, `name`, `grade`, `coach_id`, `parent_ids[]`, `status`, `joined_on`, `phone` |
| `parents.json` | array | 15 | `parent_id`, `name`, `student_ids[]`, `phone`, `email` |
| `coaches.json` | array | 3 | `coach_id`, `name`, `email`, `student_ids[]` |
| `roadmaps.json` | array | 14 | `student_id`, `updated_at` (YYYY-MM-DD), `goals[]` |
| `roadmaps[].goals[]` | object | 2/roadmap | `goal_id`, `title`, `milestones[]` |
| `milestones[]` | object | 3–4 | `milestone_id`, `title`, `status` (`done`/`in_progress`/`not_started`), `due_date` |
| `sessions.json` | array | 69 | `session_id`, `student_id`, `mentor_id`, `mentor_name`, `type`, `start` (ISO+05:30), `duration_min`, `status`, `internal_note`, `summary_for_family` |
| `progress_logs.json` | array | 57 | `log_id`, `student_id`, `date` (YYYY-MM-DD), `text`, `logged_by` |
| `faqs.json` | array | 24 | `faq_id`, `question`, `answer`, `category`, `updated_at`, `audience` |
| `sample_calls.json` | array | 8 | `tool`, `request`, `response`, optional `note` |

## 2. Relationships (actual)

```mermaid
erDiagram
    PARENT ||--o{ STUDENT : "linked"
    COACH ||--o{ STUDENT : "assigned"
    STUDENT ||--o| ROADMAP : "roadmap"
    STUDENT ||--o{ SESSION : "sessions"
    STUDENT ||--o{ PROGRESS_LOG : "progress logs"
```

Integrity checks (observed):
- Parent↔student links are bidirectionally consistent for all records.
- Coach↔student assignments are consistent (`students.coach_id` matches `coaches.student_ids`).
- All session/roadmap student IDs exist in `students.json`.
- Progress log IDs all exist in `students.json` **but** one record uses a different case (`st003`).

Notable real cases:
- Multi-child parent: `P004 Manish Sethi` -> `ST005, ST006`.
- Two parents for one student: `ST008 Tara Nair` -> `P006 Anil Nair`, `P007 Divya Nair`.
- Coaches: `C01 Ritu Saxena` (ST001,2,5,8,12), `C02 Dev Arora` (ST003,6,9,11,14), `C03 Pallavi Joshi` (ST004,7,10,13,15).

## 3. Anomalies / inconsistencies (evidence)

| ID | Evidence (observed) | Risk | Required handling |
|---|---|---|---|
| A1 | `ST015` (Neil Banerjee, active, C03) exists but no roadmap in `roadmaps.json`. | Wrong empty answer or fabricated roadmap. | After auth, return `not_found` ("roadmap not found for student"). Never invent. |
| A2 | `ST015` has no progress logs. | Treating empty as error. | Return `ok` with empty `entries` after auth. |
| A3 | `ST011` name is `" aarav khanna"` (leading space, lowercase). | Name filter misses match. | Normalize for comparison (trim + casefold); do not mutate stored data. |
| A4 | `ST013 Arjun Malhotra` status is `paused`. | Unclear action eligibility. | Allow reads/actions unless a specific rule blocks (e.g., cancelled/past session). Document assumption. |
| A5 | Duplicate session ID: `S057` appears twice (identical rows, ST012, 2026-12-14T18:30:00+05:30, completed). | Reschedule target ambiguous; duplicate list entries. | `reschedule_session`: refuse with `needs_clarification` (ambiguous session target). Read listing: return records as stored (document). |
| A6 | Past-but-scheduled: `S006` (ST002, 2026-12-15T17:00:00+05:30, `scheduled`) is before `meta.now` (2026-12-21T10:00:00+05:30); note says "Session happened; status not updated in sheet." | Misclassified upcoming; unsafe reschedule. | `upcoming` = `status==scheduled && start > now`. `past` = `start <= now` or non-scheduled past; be explicit. Refuse rescheduling S006 as `invalid_request` (session not in reschedulable future state). |
| A7 | Future-but-cancelled: `S009` (ST004, 2026-12-23T18:00:00+05:30, `cancelled`). | Reschedule/cancel confusion. | Only `scheduled` sessions may be rescheduled; cancelled -> `invalid_request`. |
| A8 | Progress log case mismatch: `L010` has `student_id: "st003"` (others `ST003`). | Missed records / inconsistent auth. | Compare IDs case-insensitively; return canonical stored IDs in output where possible. |
| A9 | Conflicting duplicate FAQs: `F002`/`F017` ("How do I reschedule a session?", F017 newer 2026-09-01) and `F003`/`F018` ("What is the refund policy?", F018 newer 2026-07-15). | Wrong/stale answer presented as right. | Rank by relevance then `updated_at` desc. Return best match first; include other relevant matches after (per sample note). |
| A10 | FAQ `audience`: 22 `all`, 2 `internal` (`F020` retention discount, `F021` escalation SLA). | Internal policy leakage. | Never return `internal` FAQs to teen/parent. Return to coach only (assumption; document). |
| A11 | Sessions contain internal/sensitive fields (`mentor_id`, `internal_note`) and `summary_for_family`; sample exposes `summary` (mapped) and omits internal fields. | PII/internal-note leakage; contract mismatch. | Project to contract shape: map `summary_for_family -> summary`; drop `mentor_id`, `internal_note`. |
| A12 | Progress logs contain `logged_by`; sample omits it. | Unnecessary internal exposure. | Omit `logged_by` from response. |
| A13 | Students contain `parent_ids`, `joined_on`, `phone`; sample list omits them. | PII leakage. | Return only sample fields: `student_id,name,grade,coach_id,status`. |
| A14 | `sample_calls.json` has `note` on some entries. | Confused with API response. | `note` is evaluator guidance, not part of endpoint response. |

## 4. `sample_calls.json` contract observations

| Tool | Request args (sample) | Response data shape (sample) | Notes |
|---|---|---|---|
| `list_students` | `{}` | `students[]: {student_id,name,grade,coach_id,status}` | Parent P001 gets only ST001. |
| `get_roadmap` | `{student_id}` | `{student_id,updated_at,goals:[{goal_id,title,milestones:[{milestone_id,title,status,due_date}]}]}` | Full roadmap. |
| `list_sessions` | `{student_id,status:"upcoming"}` | `sessions[]: {session_id,student_id,type,mentor_name,start,duration_min,status,summary}` | Sorted earliest first; `summary` null for scheduled. |
| `get_progress` | `{student_id,from,to}` | `entries[]: {log_id,student_id,date,text}` | Sorted earliest first; from/to inclusive. |
| `search_faqs` | `{query}` | `results[]: {faq_id,question,answer,updated_at}` | Best match first; other relevant after are fine. |
| `reschedule_session` | `{session_id,new_datetime}` | `session:{...list_sessions shape...}` | S005 moved 2026-12-29T16:30 -> 2026-12-28T17:30. |
| `escalate_to_coach` | `{student_id,reason,summary}` | `task:{task_id,student_id,coach_id,reason}` | `task_id` any unique string. |
| `log_feedback` | `{student_id,text}` | `feedback:{feedback_id,student_id}` | `feedback_id` any unique string. |

Contract constraints to preserve:
- Envelope: `{ok:true,data:{...}}` or `{ok:false,error:{code,message}}`.
- Error codes only: `forbidden`, `not_found`, `invalid_request`, `needs_clarification`.
- No extra transport wrapper; tool payload goes in `data`.

## 5. Edge cases to design for

- Student exists but no roadmap (ST015) / no logs (ST015).
- Paused student (ST013) still has roadmap/logs/sessions.
- Parent with multiple children (P004) and student with multiple parents (ST008).
- Name filter with whitespace/case anomalies (ST011).
- Duplicate session ID (S057) and overlapping same-start sessions.
- Past scheduled session (S006) and cancelled future session (S009).
- Lowercase student_id in progress log (L010).
- Conflicting FAQ duplicates with different `updated_at`.
- Internal FAQs must be role-filtered.
- Internal session note/mentor_id must never leak.
- Unknown/extra args, malformed JSON, missing required args.
- ID tampering: valid IDs belonging to another student.

## 6. Decisions required before implementation

| Decision | Recommended default | Rationale |
|---|---|---|
| ID matching | Case-insensitive match, canonical stored ID in responses | Handles `st003`; avoids silent misses. |
| Unauthorized existing student | Return `forbidden` | Prevents existence oracle; aligns with BOLA prevention. |
| Missing roadmap | `not_found` after auth | Data absent; no guess. |
| Duplicate session reschedule | `needs_clarification` | Target ambiguous. |
| Reschedule eligibility | status must be `scheduled` and `start > meta.now`; new time > `meta.now` | Prevents unsafe mutation of past/cancelled/completed rows. |
| Overlap on reschedule | Reject overlap with other non-cancelled sessions for same student (`invalid_request`) | Defensible safety assumption; document. |
| FAQ audience | teen/parent=`all` only; coach=`all`+`internal` | Prevents leakage; coach may need ops info (assumption). |
| FAQ ranking | relevance score desc, then `updated_at` desc, then `faq_id` asc | Surfaces newest policy first (F017/F018). |
| Extra/unknown args | Reject (`invalid_request`) via strict schema | Prevents mass-assignment/confused deputy. |
| Reset scope | Restore all original JSON datasets + clear `actions_log.jsonl` + clear runtime-created action stores | Deterministic clean state. |

## Related docs
- [00 — Project Overview](./00_PROJECT_OVERVIEW.md)
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [10 — Assumptions & Tradeoffs](./10_ASSUMPTIONS_AND_TRADEOFFS.md)
