# 07 — Data and Persistence

## Goals
- Use supplied JSON files as source of truth.
- Make mutations visible to subsequent calls.
- Preserve originals for deterministic reset.
- Keep persistence simple, auditable, and safe enough for a single-process take-home.

## Storage layout

```text
data/                          # supplied originals (treat as read-only)
  students.json
  parents.json
  coaches.json
  roadmaps.json
  sessions.json
  progress_logs.json
  faqs.json
  meta.json
  sample_calls.json

.runtime-data/                 # mutable runtime copies (gitignored)
  students.json
  ...
  meta.json
  escalations.json             # runtime-created (empty array on reset)
  feedback.json                # runtime-created (empty array on reset)

actions_log.jsonl              # required action log (cleared on reset)
```

**Why runtime copies:** assignment says "Do not modify the supplied synthetic datasets" and "POST /reset restores the original dataset...". Copying originals to `.runtime-data/` on first boot/reset preserves `data/` intact.

## Data access abstraction

```ts
interface DataStore {
  getMeta(): Promise<Meta>;
  getStudents(): Promise<Student[]>;
  getParents(): Promise<Parent[]>;
  getCoaches(): Promise<Coach[]>;
  getRoadmaps(): Promise<Roadmap[]>;
  getSessions(): Promise<Session[]>;
  getProgressLogs(): Promise<ProgressLog[]>;
  getFaqs(): Promise<Faq[]>;
  saveSessions(sessions: Session[]): Promise<void>;
  saveEscalations(tasks: EscalationTask[]): Promise<void>;
  saveFeedback(items: FeedbackItem[]): Promise<void>;
  reset(): Promise<void>;
}
```

Rules:
- Repositories/tools do not read files directly; they use store/repository methods.
- Store returns deep-cloned data (or immutable-by-convention) to prevent accidental cross-request mutation.
- Store validates JSON parse; malformed JSON => controlled error (`invalid_request`/internal) with no file-path leak.

## Read strategy
- Read JSON via `fs.readFile(path, 'utf8')` then `JSON.parse`.
- For this small dataset (<100 records/file), reading per request is acceptable and simple.
- Optional in-memory cache with invalidation on write/reset. If used, cache must be cleared by `POST /reset`.
- `meta.json` is read for every time-sensitive operation (or cached but reset clears it).

## Mutation strategy

### Mutable resources
| Resource | Mutating tool | Mutation |
|---|---|---|
| `sessions.json` | `reschedule_session` | Update `start` for matching session |
| `escalations.json` (runtime) | `escalate_to_coach` | Append task record |
| `feedback.json` (runtime) | `log_feedback` | Append feedback record |
| `actions_log.jsonl` | all 3 action tools | Append JSON line |
| all runtime datasets | `POST /reset` | Restore originals / clear |

### Atomic write pattern
For JSON array/object files:
1. Serialize with `JSON.stringify(data, null, 2) + '\n'`.
2. Write to temp file in same directory: `sessions.json.tmp-<uuid>`.
3. `fs.rename(temp, target)` (atomic on same filesystem).
4. On failure, attempt temp cleanup.

This prevents partial/corrupt JSON on crash mid-write.

### JSONL append pattern
For `actions_log.jsonl`:
- `fs.appendFile(path, JSON.stringify(entry) + '\n', 'utf8')`.
- Each line is one complete JSON object.
- Appends are small; for single-process Node this is sufficient.

## Action log format

Required by assignment: "Each successful call is appended to `actions_log.jsonl`."

Proposed line shape (one JSON object per line):
```json
{"timestamp":"2026-12-21T10:00:00+05:30","tool":"reschedule_session","caller_id":"P014","role":"parent","args":{"session_id":"S005","new_datetime":"2026-12-28T17:30:00+05:30"},"result":{"session_id":"S005","student_id":"ST014","start":"2026-12-28T17:30:00+05:30"}}
```

Fields:
| Field | Purpose |
|---|---|
| `timestamp` | `meta.now` value at action time (deterministic) |
| `tool` | tool name |
| `caller_id`, `role` | actor |
| `args` | input args (safe; no secrets) |
| `result` | minimal identifiers of created/updated resource |

Rules:
- Append only on successful action.
- Do not log internal notes or unrelated PII.
- Keep format stable for grader inspection.

## Concurrency considerations
- Node.js request handlers are async; two requests can interleave between read and write.
- Risk: lost update (two reschedules/read-modify-write).
- Mitigation: per-store async mutex (simple in-process queue/lock).
  - `withLock('sessions', async () => { read; mutate; write; })`
- Lock scope is per file/resource, not global, to avoid unnecessary blocking.
- Limitation: only safe within one Node process. Multi-process/serverless would need DB transactions or file locking.

## Reset implementation

```mermaid
flowchart TD
    A[POST /reset] --> B[Acquire global reset lock]
    B --> C[Copy data/*.json -> .runtime-data/*.json]
    C --> D[Write empty escalations.json / feedback.json]
    D --> E[Truncate actions_log.jsonl to empty]
    E --> F[Clear in-memory caches]
    F --> G[Release lock]
    G --> H[Return ok:true]
```

Behavior:
- Restores original dataset exactly as supplied.
- Clears action log.
- Clears runtime-created stores.
- After reset, `S005` start returns to `2026-12-29T16:30:00+05:30` (sample original).

## Data consistency rules
- A successful mutation response means the JSON file was written.
- Action log append happens after successful mutation; if append fails, return error and log server-side. (Preferred: write action log to temp and append before final response; document tradeoff.)
- Reads always observe latest written runtime file.
- `meta.json` remains constant unless reset rewrites it from original.

## Handling malformed data
- If JSON parse fails: return `invalid_request` with "Data store is unavailable/corrupted" style message (safe) and log details server-side.
- If expected shape is missing: fail closed for that operation.
- Do not attempt auto-repair.

## Limitations of JSON-file persistence
- No transactions across multiple files (session file + action log).
- No multi-process concurrency safety.
- Full-file rewrites are O(file size) per mutation.
- No indexing/query optimizer.
- Risk of partial state if process crashes between data write and action-log append.

## Why acceptable for this take-home
- Dataset is tiny (69 sessions max).
- Single local service, single command.
- Grader needs deterministic reset and visible mutations.
- Requirements explicitly allow JSON files.

## Production improvements (excluded)
- Use transactional DB (Postgres) with row locks.
- Outbox pattern for action log/events.
- Idempotency keys for action tools.
- Optimistic concurrency/version fields.
- Audit table with immutable append-only storage.

## Related docs
- [03 — System Architecture](./03_SYSTEM_ARCHITECTURE.md)
- [06 — Tool Specifications](./06_TOOL_SPECIFICATIONS.md)
- [10 — Assumptions & Tradeoffs](./10_ASSUMPTIONS_AND_TRADEOFFS.md)
