# 02 — Tech Stack

## Mandatory stack (fixed by assignment/user)
- **Next.js (App Router)** + **TypeScript**
- **Next.js Route Handlers** for HTTP endpoints
- **Zod** for request validation
- **Vitest** for tests
- **JSON files** for persistence
- **Node.js filesystem APIs** (`node:fs/promises`) for data access and action logs

No Express/Fastify, no DB/ORM/Redis, no real LLM integration.

## Why this stack fits this assignment

| Technology | Why it is appropriate here | How we will use it | Alternatives rejected |
|---|---|---|---|
| Next.js App Router | Gives a small HTTP service with file-based routing and one-command dev/start workflow; fits “service, no UI”. | `app/api/tools/[tool]/route.ts` for `POST /tools/:tool`; `app/api/tools/route.ts` for `GET /tools`; `app/api/reset/route.ts` for `POST /reset`. | Express/Fastify (extra boilerplate, not requested), standalone Node HTTP (more manual wiring). |
| Route Handlers | Official App Router way to expose request handlers using Web Request/Response APIs; supports JSON responses and proper status codes. | Parse JSON body, run validation/auth/tool, return `Response.json(...)` / `NextResponse.json(...)`. No caching for POST; GET /tools can be static-ish but simple dynamic is fine. | Pages Router API routes (older pattern), Server Actions (not an HTTP tool contract). |
| TypeScript | Makes data shapes, tool contracts, and policy signatures explicit; reduces hidden bugs in auth/data mapping. | Types for domain entities, tool args/results, auth context, errors. `strict: true`. | JavaScript (weaker safety for security-critical branching). |
| Zod | Runtime validation at trust boundary; prevents malformed/missing/extra fields from reaching business logic. Supports strict object schemas. | One schema per tool args + request envelope schema (`caller_id`, `role`, `args`). Use `safeParse`; map issues to `invalid_request`. | Manual validation (error-prone), JSON Schema-only runtime (more plumbing), Yup (fine but Zod requested). |
| Vitest | Fast unit/integration tests, good TypeScript support, easy mocking for fs/time boundaries. | Unit tests for validators/policies/tools; integration tests calling route handlers or local server. | Jest (heavier config), node:test (less ergonomic for this setup). |
| JSON files | Assignment-provided source of truth; no DB setup; easy reset. | Read from `data/` (or runtime copy) via fs; write mutated state atomically; append JSONL action log. | SQLite/Postgres (overkill), in-memory only (won't survive process model/reset expectations as cleanly). |
| Node.js fs APIs | Deterministic local persistence and reset control. | `readFile`, `writeFile`, `rename`, `mkdir`, `appendFile` for JSON/JSONL; atomic replace via temp+rename. | DB client, external queue/log service. |

## Next.js Route Handler rules to follow (official docs)
Source: [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers).

- Route handlers are defined in `route.ts` inside `app/` and use Web `Request`/`Response` APIs.
- Supported methods include `GET`, `POST`, etc.; unsupported methods return 405.
- `route.ts` cannot coexist with `page.tsx` at same segment.
- Handlers are not cached by default; we will not rely on caching for mutable tool endpoints.
- For dynamic route context (`/tools/[tool]`), use typed context/params (Next.js 16 passes params as Promise in route context; code should `await` params).

## Validation strategy (Zod)
Source: [Zod](https://zod.dev/), [Zod API](https://zod.dev/api).

Rules:
- Parse untrusted input at the edge (route handler) before business logic.
- Use `z.object(...).strict()` for request envelopes and args to reject unknown keys (mass-assignment/field-smuggling defense; aligns with OWASP API3).
- Use `z.enum` for `role` and constrained fields (`status`, `reason` if constrained by schema choice).
- Use `z.string().trim().min(1)` for IDs/text where appropriate; normalize IDs for lookup separately.
- Use `safeParse` and return structured `invalid_request` errors (no stack traces).
- Keep schemas close to tool contracts; export JSON-schema-compatible descriptions for `GET /tools`.

## Testing strategy (Vitest + Next.js guidance)
Sources: [Vitest Guide](https://vitest.dev/guide/), [Next.js Vitest guide](https://nextjs.org/docs/app/guides/testing/vitest).

Rules:
- Use Vitest for unit and integration tests (`vitest run` in CI-style; `vitest` watch locally).
- Prefer Node environment for tool/authorization/data tests; no DOM needed.
- Integration tests should exercise route handlers with real request/response objects (or `NextRequest`) and real temp data dirs.
- Reset state between tests via `POST /reset` or direct store reset helper.
- Do not rely on system clock; mock/inject "now" from `meta.json` only.

## Data/persistence constraints
- JSON files are the source of truth; treat them as untrusted-at-runtime input (may be malformed).
- Use synchronous boot only where safe; prefer async fs.
- Writes must be atomic (temp file + rename) to avoid partial JSON corruption.
- Action log is append-only JSONL (`actions_log.jsonl`); append failures must not silently claim success.
- For a take-home single-process server, a per-store async mutex is sufficient for concurrency; document limitation.

## Runtime/time rules
- `meta.json.now` is the only “current time”.
- Parse ISO 8601 datetimes with offset; compare instants using epoch milliseconds.
- `list_sessions` upcoming/past classification uses `meta.now`.
- `reschedule_session.new_datetime` must be a valid ISO datetime and future relative to `meta.now` (assumption documented).

## Security references used
- OWASP API Security Top 10 2023: API1 BOLA, API3 BOPLA, API5 BFLA — https://owasp.org/API-Security/editions/2023/en/0x11-t10/
- OWASP Authorization Cheat Sheet — https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- Next.js Authentication guide (server-side authorization/DAL patterns, Route Handler auth) — https://nextjs.org/docs/app/guides/authentication

## Related docs
- [03 — System Architecture](./03_SYSTEM_ARCHITECTURE.md)
- [07 — Data & Persistence](./07_DATA_AND_PERSISTENCE.md)
- [08 — Testing Strategy](./08_TESTING_STRATEGY.md)
