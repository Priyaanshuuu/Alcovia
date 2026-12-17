# 03 — System Architecture

## High-level architecture

```mermaid
flowchart TD
    A[Client / Grader / Model caller] --> B[Next.js Route Handler]
    B --> C[Request envelope validation\nZod]
    C --> D[Auth context builder]
    D --> E[Tool registry lookup]
    E --> F[Tool arg validation\nZod strict schema]
    F --> G[Central authorization\nrole + relationship + resource + field policy]
    G --> H[Tool handler / business logic]
    H --> I[Data store / repository\nJSON files]
    I --> J[(data/*.json)]
    H --> K[Action log writer\nJSONL append]
    K --> L[(actions_log.jsonl)]
    H --> M[Response projector\ncontract-shaped data]
    M --> N[JSON success/error response]
    G --> N
    C --> N
```

## Design principles
- **Deny by default**: no access unless an explicit policy allows it.
- **Centralized authorization**: one policy module used by all tools; no ad-hoc checks in handlers.
- **Separation of concerns**: route parsing != validation != auth != business logic != persistence.
- **Least data**: return only fields required by contract.
- **No silent failure**: invalid/ambiguous/unsafe states return explicit errors.

## Proposed module layout (implementation plan)

```text
app/
  api/
    tools/
      route.ts                 # GET /tools
      [tool]/route.ts          # POST /tools/:tool
    reset/route.ts             # POST /reset
src/
  domain/
    types.ts                   # Student/Parent/Coach/Session/etc.
    errors.ts                  # AppError + error codes
  schemas/
    envelope.ts                # caller_id/role/args envelope
    tools/*.ts                 # per-tool arg schemas
  auth/
    context.ts                 # resolve caller identity from data
    policy.ts                  # centralized authorization decisions
  data/
    store.ts                   # JSON load/save/reset/mutex
    repositories/*.ts          # entity-specific queries/mutations
  tools/
    registry.ts                # tool metadata + schema + handler
    list-students.ts
    get-roadmap.ts
    list-sessions.ts
    get-progress.ts
    search-faqs.ts
    reschedule-session.ts
    escalate-to-coach.ts
    log-feedback.ts
  services/
    clock.ts                   # reads meta.now
    action-log.ts              # append JSONL
    projection.ts              # map internal records to contract shapes
  http/
    response.ts                # ok()/fail() helpers, status mapping
tests/
  unit/
  integration/
data/                          # supplied datasets (read-only originals)
```

## Request lifecycle (POST /tools/:tool)

```mermaid
sequenceDiagram
    participant C as Caller/Grader
    participant R as Route Handler
    participant V as Zod Validation
    participant A as Auth/Policy
    participant T as Tool Handler
    participant S as Data Store
    participant L as Action Log

    C->>R: POST /tools/{tool} {caller_id,role,args}
    R->>R: Parse JSON body (invalid JSON => invalid_request)
    R->>V: Validate envelope (strict)
    alt envelope invalid
        V-->>R: Zod issues
        R-->>C: 400 {ok:false,error:{code:"invalid_request",...}}
    else envelope valid
        R->>R: Resolve tool from registry
        alt unknown tool
            R-->>C: 404 {ok:false,error:{code:"not_found",...}}
        else known tool
            R->>V: Validate tool args (strict)
            alt args invalid
                V-->>R: issues
                R-->>C: 400 invalid_request
            else args valid
                R->>A: Build caller context + authorize tool/action/resource
                alt forbidden / not found / ambiguous
                    A-->>R: AppError
                    R-->>C: mapped error response
                else authorized
                    R->>T: Execute
                    T->>S: Read/write JSON data
                    opt action tool success
                        T->>L: Append actions_log.jsonl
                    end
                    T-->>R: contract-shaped data
                    R-->>C: 200 {ok:true,data:...}
                end
            end
        end
    end
```

## Tool execution flow
1. **Route** receives POST and parses JSON safely.
2. **Envelope validation**: `caller_id` non-empty string, `role` in enum, `args` object.
3. **Tool lookup**: unknown tool => `not_found`.
4. **Args validation**: per-tool strict Zod schema.
5. **Caller resolution**: role-specific caller record must exist in dataset; else `invalid_request` (or `forbidden` per policy choice; see contracts) — recommended `invalid_request` for unknown caller identity because identity is asserted input.
6. **Authorization**: check function-level permission, then resource-level/student relationship.
7. **Business logic**: load required data, apply domain rules, compute result.
8. **Projection**: return only contract fields.
9. **Action log** (action tools only): append JSONL after successful mutation.
10. **Response**: `{ok:true,data}`.

## Authorization flow (centralized)

```mermaid
flowchart TD
    A[Auth context] --> B{Role valid?}
    B -- no --> X[invalid_request]
    B -- yes --> C{Caller exists in role dataset?}
    C -- no --> X
    C -- yes --> D{Tool allowed for role?}
    D -- no --> F[forbidden]
    D -- yes --> E{Resource requires student?}
    E -- no --> G[allow]
    E -- yes --> H{Student exists?}
    H -- no --> N[not_found]
    H -- yes --> I{Relationship allows access?}
    I -- no --> F
    I -- yes --> J{Field/action constraints ok?}
    J -- no --> K[forbidden/invalid_request/needs_clarification]
    J -- yes --> G
```

Policy order matters: validate/identify first, then function-level auth, then object-level auth, then action preconditions.

## Data access flow
- `DataStore` loads JSON files from runtime data directory (initially copied from `data/` originals or read-through with reset source).
- Repositories provide typed queries (`getStudentById`, `listSessionsByStudent`, etc.).
- Mutations happen through store mutation helpers that:
  1. acquire per-store mutex
  2. read current state
  3. apply pure mutation
  4. atomically write file
  5. release mutex
- `meta.json` is read for `now`; business logic never calls `Date.now()`.

## Action execution flow

```mermaid
sequenceDiagram
    participant T as Action Tool
    participant P as Policy
    participant S as Store
    participant L as ActionLog

    T->>P: authorize caller + target resource
    P-->>T: allowed / error
    T->>S: load target + related records
    T->>T: validate preconditions (status/time/ambiguity)
    T->>S: atomic mutation
    T->>L: append JSONL entry (action, caller, target, before/after, meta.now)
    T-->>T: return projected contract data
```

Action log failure policy: if mutation committed but log append fails, return an explicit error and/or use a compensating strategy; preferred implementation is append log as part of same logical operation with rollback-safe temp files where possible (documented in [07](./07_DATA_AND_PERSISTENCE.md)).

## Error propagation
- Domain errors use `AppError { code, message, status, details? }`.
- Zod issues map to `invalid_request` (400).
- Unknown tool/resource => `not_found` (404).
- Authz failures => `forbidden` (403).
- Ambiguity requiring caller/model clarification => `needs_clarification` (409 or 422; see [05](./05_API_CONTRACTS.md), recommended 409).
- Unexpected errors => sanitized `invalid_request`/internal fallback not exposed; prefer explicit mapped errors. (No stack traces in responses.)

## Reset behavior
`POST /reset`:
- Replaces runtime JSON datasets with original pristine copies from `data/`.
- Clears `actions_log.jsonl` (truncate/create empty).
- Clears runtime-created stores for escalations/feedback/tasks if stored separately.
- Resets in-memory caches.
- Returns `ok:true`.

Reset must make the next call observe original data (e.g., S005 back to original start).

## Observability (minimal)
- Structured server logs (server-side only) with request id, tool, role, caller_id, outcome, error code.
- Never log full sensitive payloads unnecessarily; never expose internal notes.
- Action log is the functional audit trail required by assignment.

## Related docs
- [04 — Authorization & Security](./04_AUTHORIZATION_AND_SECURITY.md)
- [05 — API Contracts](./05_API_CONTRACTS.md)
- [07 — Data & Persistence](./07_DATA_AND_PERSISTENCE.md)
