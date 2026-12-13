# VentureOS — Build Progress

_Last updated: 2026-12-13 · branch `claude/upbeat-heisenberg-4jsrzq`_

## Summary

All of Phase 1 milestones 1–12 is built and tested on a real Postgres engine (embedded PGlite) with row-level security.

| Item | Status |
|---|---|
| Supabase | Not connected: no credentials were available |
| AI agents | Registered and dry-runnable. **No agent performs autonomous work.** |
| Model calls | None were made to any provider |
| LLM fallback | None configured or used |

## Milestones

| # | Milestone | Status | Commit |
|---|---|---|---|
| 1 | Environment inspection & scaffold | ✅ | `14073a0` |
| 2 | Architecture, DB schema, RLS, dual-mode data layer, auth | ✅ | `8a04c1c` |
| 3 | Domain services (all modules) | ✅ | `8d249dd` |
| 4 | Design system, auth pages, app shell, Command Center overview | ✅ | `bc6811f` |
| 5 | Opportunity management (pipeline board/table, workspace, notes, assumptions, competitors, score editor) | ✅ | `747b459` |
| 6 | Evidence library & research workspace | ✅ | `80f93d1` |
| 7 | Scoring matrix & configurable framework | ✅ | `9dd7f23` |
| 8 | Human approvals (request, decide, changes requested → resubmit, withdraw, history) | ✅ | `132b386` |
| 9 | Venture portfolio | ✅ | `2deb135` |
| 10 | Agent command center, dry runs, task queue, execution history | ✅ | `07d8bc9` |
| 11 | Finance & budget alerts, audit log viewer, settings / members / roles / integrations | ✅ | `27ba0f1` |
| 12 | REST API v1 | ✅ | `f3bcc76` |
| 13 | Python agent-runtime scaffold | ✅ | `10ce3a6` |
| 14 | Testing, lint and production-build fixes | ✅ | `f820ddc` |
| 15 | Documentation & ADRs | ✅ | this commit |

## Functional status

### Fully functional (verified in browser and/or tests)
- **Sign-up, login and logout.** Org creation with seeding, an org switcher cookie, and four roles enforced in the UI, the services and the DB.
- **Opportunities:**
  - create, edit, archive and restore
  - categories and tags
  - full-text search and filters
  - board and table views
  - notes, assumptions/hypotheses with validation status, competitors
  - stage changes
  - an activity timeline per opportunity
- **Evidence:**
  - four epistemic statuses
  - a verified fact requires a URL and records the verifier
  - filters and per-opportunity views
- **Research:** documents with templates, linked to opportunities.
- **Scoring:**
  - a 12-dimension weighted framework, editable by admins
  - per-dimension score, confidence, rationale and evidence links
  - a live weighted preview, a comparison matrix and evidence-gap analysis
  - a "not proof of validation" caveat everywhere
- **Approvals:**
  - request with evidence; decide (admin+)
  - changes requested → resubmit; withdraw; comments
  - append-only history; a self-approval setting
  - **DB-enforced gate** on the `approved` and `venture_creation` stages
- **Ventures:** created only from approved opportunities; metrics nullable ("Not reported"); document links.
- **Agents:**
  - a registry of 8 agents, with configuration (admin) and a task queue
  - dry runs with an event log
  - live runs refused with explicit blockers
  - history with filters
- **Finance:**
  - a $1,000/month configurable budget
  - threshold alerts, logged to audit
  - cost events with breakdowns
  - model pricing
- **Audit:** append-only and filterable, with field diffs and pagination.
- **Settings:** organization, members (local mode), roles, profile, integration status.
- **Overview:** built strictly from stored data; zeros and "—" when empty.
- **REST API v1:**
  - token exchange and bearer auth
  - CSRF origin check
  - rate limits
  - 11 endpoints

### Partially functional
- **Supabase Auth / Supabase Postgres.** Implemented following the documented `@supabase/ssr` pattern, and the migrations are Supabase-compatible, but neither has been verified against a live project.
- **Members in Supabase mode.** Adding members creates local-auth users only. Supabase invitations are not implemented.
- **Python agent runtime.** The provider interface, registry, run planner, CLI, API client and tests all work. LangGraph is optional and import-guarded. No agent logic exists.

### Not implemented (by design or deferred)
- Agent intelligence and model API calls. Blocked until keys and a budget are authorized; see [ADR-005](docs/decisions/005-agents-dry-run-only.md).
- n8n, LangGraph service and Langfuse integrations. They are listed as "Not connected".
- File uploads (documents are stored as links).
- Password reset, email verification, MFA (local mode cannot send email).
- Payments, contracts, company formation, outbound email: out of scope.

## Tests

| Suite | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` | ✅ clean |
| ESLint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit (Vitest) | `npm run test:unit` | ✅ 43 passed |
| Integration (Vitest + PGlite, real RLS) | `npm run test:integration` | ✅ 26 passed |
| E2E (Playwright) | `npm run test:e2e` | ✅ 2 passed |
| Python (pytest) | `npm run test:python` | ✅ 9 passed |
| Production build | `npm run build` | ✅ all user routes dynamic |

What the test suites cover:
- **Unit:**
  - the scoring engine
  - permissions
  - the rate limiter
  - formatting
  - a TS ↔ SQL CHECK vocabulary sync test
- **E2E:** signup → opportunity → evidence (a verified fact without a URL is rejected) → scoring → approval → venture → audit, plus the unauthenticated redirect.
- **Manual browser smoke tests, run during development:**
  - an analyst-role session: no cost form, no weight editing, no decision form
  - a budget alert at 85%
  - CSRF: a cookie POST from an evil origin or with no origin returns 403, and a same-origin POST returns 201
  - API errors: 401 for a bad bearer token, 415 for a non-JSON body

## Bugs found and fixed during testing
- Compact currency rendered as `$25.0K`; it now renders `$25K`.
- Agent run events could appear out of order because they shared the transaction's timestamp. They now use `clock_timestamp()`.
- Production build tried to prerender authenticated pages. Cookies are now read first, and the auth layout uses `connection()`.
- The sidebar drawer reset via setState-in-effect, flagged by React lint. It now closes based on the path.

## Known issues / limitations
- Rate limiting is in-memory per process.
- PGlite is single-process. Delete `.data/pglite` to reset local data.
- The first page load in `next dev` compiles routes on demand and can take several seconds.
- No Content-Security-Policy header yet.
- Supabase mode is unverified.

## Environment notes
- This build ran in a cloud container.
  - Node 22.23, Python 3.13, PostgreSQL 16 binaries available.
  - The environment's setup script had failed. Per the owner's instructions, it was **not** modified, and no environment update was requested.
  - Dependencies were installed into the project only.
- No credentials of any kind were present. None were created, borrowed or requested.

## Exact stopping point
Phase 1 complete. Everything is committed and pushed to `claude/upbeat-heisenberg-4jsrzq`. The next work item is ROADMAP task 1: connect and verify a Supabase project.
