# Alcovia SDE Intern Take-Home

I built this as a reliability-first tool service for the Alcovia assistant. It exposes tool discovery, eight callable tools, and a deterministic reset endpoint using Next.js App Router + TypeScript.

## Prerequisites

- **Node.js 24.15+** recommended (Next.js 16 needs 20.9+, but Vitest 5 needs the newer Node 24 line).
- **npm**.
- No database, API key, LLM key, or `.env` file is required.

## Fresh-clone verification

I used this command sequence to verify a clean clone:

```bash
git clone <repo-url>
cd <repo-folder>
cd app
npm ci                 # install exactly from package-lock.json

npm test               # Vitest: 24 files / 328 tests
npx tsc --noEmit       # strict TypeScript check
npm run lint           # ESLint
npm run build          # production build
npm run test:mutation  # Stryker (about 4 minutes)
```

The mutation result I recorded was **99.55% overall, 100% covered, 0 survived mutants**.

## Run

```bash
cd app
npm run dev
```

The service listens on `http://localhost:3000`. For a production smoke test, run `npm run build` then `npx next start -p 3100`.

Useful commands from `app/`:

```bash
npm test              # Vitest suite (unit + integration + abuse/sequence cases)
npm run test:coverage # V8 coverage
npm run test:mutation # Stryker mutation testing (Vitest runner)
npm run build         # production build
npx tsc --noEmit      # strict type check
npm run lint          # ESLint
```

I used Stryker to mutate **source files only**. I kept the test suite unchanged as the oracle because mutating tests would weaken the score. I wrote the full explanation, sandbox/fixture details, thresholds, and troubleshooting in [`docs/12_REPRODUCIBILITY_AND_MUTATION.md`](docs/12_REPRODUCIBILITY_AND_MUTATION.md).

## HTTP contract

- `GET /tools` — returns `{ ok: true, data: { tools: [...] } }` with all 8 tools.
- `POST /tools/<tool_name>` — validates the strict envelope, authorizes the caller, then executes the tool.
- `POST /reset` — restores the supplied dataset, clears runtime action records, and returns `{ ok: true, data: { reset: true } }`.

Success envelope: `{ "ok": true, "data": ... }`  
Error envelope: `{ "ok": false, "error": { "code": "...", "message": "..." } }`

Allowed codes: `forbidden`, `not_found`, `invalid_request`, `needs_clarification`.

Example:

```bash
curl -s http://localhost:3000/tools
curl -s -X POST http://localhost:3000/tools/list_students \
  -H 'content-type: application/json' \
  -d '{"caller_id":"P001","role":"parent","args":{}}'
curl -s -X POST http://localhost:3000/reset
```

## Key data findings and decisions

- All time-sensitive rules use `data/meta.json`'s `now`, never the system clock.
- `data/` is immutable input. Mutable state lives in `app/.runtime-data/`, and successful actions append to `app/actions_log.jsonl`.
- Authorization is deny-by-default and enforced before reads/mutations: function, object/relationship, and field-level projection. Body-supplied identity is accepted only for this assignment; production must derive it from verified server identity.
- Tool arguments and envelopes are strict: unknown fields, malformed IDs, role mismatches, and impossible dates map to `invalid_request` without leaking values or paths.
- `upcoming` sessions are `scheduled` with `start > meta.now`; `past` sessions have `start <= meta.now`.
- Missing roadmaps return `not_found`; duplicate session targets return `needs_clarification`; unauthorized existing resources return `forbidden`.
- FAQ search filters by audience before ranking and excludes `internal` FAQs for teen/parent callers. Coaches seeing `internal` FAQs is an explicit assumption.
- Reschedules are accepted only for scheduled future sessions, require a future `new_datetime`, and reject overlaps for the same student (documented assumption).
- `S005` is the reschedule sample; `S006`/`S009` exercise past/cancelled rules; `S057` has duplicate IDs; `ST015` has no roadmap; `L010` uses lowercase `st003`; `ST011` has a padded name.

Full assumptions, tradeoffs, and open uncertainties are in [`docs/10_ASSUMPTIONS_AND_TRADEOFFS.md`](docs/10_ASSUMPTIONS_AND_TRADEOFFS.md). Phase-by-phase status is in [`docs/STEPS.md`](docs/STEPS.md).
