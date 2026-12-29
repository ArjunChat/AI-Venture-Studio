# VentureOS — Build Progress

_Last updated: 2026-12-22 (Stage D: opportunity intelligence and validation) · branch `claude/upbeat-heisenberg-4jsrzq`_

## Summary

Phase 1 (milestones 1–15), **Phase 1.5 (cloud infrastructure & capital efficiency)**, **Phase 2 (Venture Intelligence Engine)**, **Phase 2.1 (GTM & Revenue Intelligence Engine)** and **Phase 3 (Autonomous Venture Creation & Execution, rule-based)** are built and tested on real Postgres engines (embedded PGlite, and PostgreSQL 16 for the remote path) with row-level security.

| Item | Status |
|---|---|
| Supabase | Integration hardened and migration path tested on PostgreSQL 16; **not connected to a live project** (no credentials) |
| Vercel | Build-ready; **not deployed** (requires your approval; Hobby is non-commercial only) |
| AI agents | Registered and dry-runnable. The **Market Research Agent** and the **five GTM agents** and the **five venture execution agents** run in a **rule-based mode** ($0, no model, no web research, clearly labelled). Its live path exists in the Python runtime but is blocked by the $0 budget. **No agent performs autonomous work.** |
| Paid AI | **$0 budget** by default; pre-flight + approval + emergency stop enforced |
| Model calls | None were made to any provider |
| Purchases / upgrades / deployments | None |
| Outreach, campaigns, ads, partner contact, payments | None. GTM records plans; people execute after approval. |
| Code compiled / run / deployed by VentureOS | None. The MVP factory produces structured implementation artifacts and static checks only. |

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
| 15 | Documentation & ADRs | ✅ | `97cb727` |

### Phase 1.5

| # | Milestone | Status | Commit |
|---|---|---|---|
| 1.5.1 | Supabase hardening (Data-API threat model, grants, guards, profile back-fill, config checks, sign-up controls, safe migration runner) | ✅ | `cb4bd2a` |
| 1.5.2 | PGlite → Postgres/Supabase data transfer (export, dry-run atomic import) | ✅ | `488c45b` |
| 1.5.3 | AI spending controls ($0 default, pre-flight, approvals for paid runs, emergency stop, per-agent caps) | ✅ | `e6357a4` |
| 1.5.4 | Legal entities & Funding Intelligence (unincorporated-ready) | ✅ | `fa4b64c` |
| 1.5.5 | Deployment, cost and funding docs; Vercel readiness | ✅ | `e67c5c9` |

### Phase 2 — Venture Intelligence Engine

| # | Milestone | Status | Commit |
|---|---|---|---|
| 2.1 | Domain layer: evaluation, evidence quality, validation, discovery workflow, Market Research Agent (pure, deterministic) | ✅ | `0758103` |
| 2.2 | Migration (`opportunity_evaluations`, `validation_experiments`, guards, RLS), services, integration tests | ✅ | `54be051` |
| 2.3 | Python runtime: market research live path, pre-flight gated, offline-tested | ✅ | `4618717` |
| 2.4 | UI (Intelligence tab, agent panel, pipeline signals), API routes, E2E | ✅ | `3dc75c2` |
| 2.5 | Fix: postgres.js adapter double-encoded JSON parameters | ✅ | `458e0a8` |
| 2.6 | Documentation & ADR-010 | ✅ | `800c852` |

### Phase 2.1 — GTM & Revenue Intelligence Engine

| # | Milestone | Status | Commit |
|---|---|---|---|
| 2.1.1 | Domain layer: basis, customer intelligence, GTM strategy/playbooks, channels, commissions, revenue models, growth experiments, portfolio, GTM agents (pure, deterministic) | ✅ | `d16291e` |
| 2.1.2 | Migration `20261215000100_gtm_revenue` (5 tables, guards, RLS, 3 agents), services, Python registry, integration tests | ✅ | `ccded99` |
| 2.1.3 | Venture GTM & revenue workspace, portfolio growth view, agent panels, REST endpoints, E2E | ✅ | `570ce0c` |
| 2.1.4 | Documentation & ADR-011 | ✅ | `ac7265c` |

### Phase 3 — Autonomous Venture Creation & Execution (rule-based, gated)

| # | Milestone | Status | Commit |
|---|---|---|---|
| 3.1 | Domain layer: blueprint, product development, MVP factory (artifacts, secret scan, static checks), operations, launch readiness, orchestration, portfolio execution (pure, deterministic) | ✅ | `b4903d0` |
| 3.2 | Migration `20261216000100_venture_execution` (10 tables, guards, RLS, 5 agents), services, Python registry, integration tests | ✅ | `27c756d` |
| 3.3 | Build & launch workspace, deliverable viewer, artifact downloads, portfolio execution dashboard, REST endpoints, E2E | ✅ | `06cdcfc` |
| 3.4 | Documentation & ADR-012 | ✅ | _this commit_ |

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

### Phase 2 — Venture Intelligence Engine (verified by tests)

Status key: **Implemented** = works now, deterministic, tested. **Simulated (rule-based)** = runs now without a model and is labelled as such. **Needs live models** = code path exists, blocked until a provider, pricing and a budget above $0 are authorized. **Needs Supabase** = works locally and on PostgreSQL 16, not yet run on the live project.

| Feature | Status |
|---|---|
| Venture Evaluation Engine: 14 criteria, weights by business model, coverage, evidence quality, confidence, red flags, missing information, recommendation, caveat; versioned evaluations | Implemented |
| Evidence classification (verified fact / unverified claim / assumption / hypothesis) and grading (strong/moderate/weak/speculative); agent findings can never be "verified" | Implemented |
| Validation Experiment Engine: 8 experiment types with hypothesis, audience, method, resources, cost, success/failure criteria, learning, next decision; free experiments first | Implemented |
| Experiment lifecycle (planned → approved → running → completed/cancelled); outreach or spending needs an approved approval for the same opportunity (DB trigger); results recorded only by a signed-in person | Implemented |
| 10-step discovery workflow with progress and review prerequisites | Implemented |
| Market Research Agent: research plan (A1–D3), hypotheses, draft evaluation, validation plan, list of capabilities not run | **Simulated (rule-based)** — stored as a `dry_run` with `output.kind = "rule_based_analysis"`, 0 tokens, $0 |
| Problem discovery from the owner's own observations → inbox opportunities + "not yet validated" hypotheses | **Simulated (rule-based)** — structures what a person typed; nothing is searched |
| Market research with sources, market sizing, competitor and pricing findings | **Needs live models** and an authorized research source (Python `run_live`, pre-flight gated) |
| Agent Command Center panel, opportunity Intelligence tab, pipeline signals (evaluation, evidence, validation, next action) | Implemented (mobile + desktop) |
| REST endpoints (intelligence, evaluations, experiments, research, discovery) | Implemented |
| Migration `20261214000100_venture_intelligence` on the live project | **Needs Supabase** (applied later with `npm run db:migrate`; the phone bundle is frozen) |

### Phase 2.1 — GTM & Revenue Intelligence Engine (verified by tests)

| Feature | Status |
|---|---|
| Customer intelligence: ICP, segments (ranked), personas, buying stakeholders, pains, triggers, WTP hypotheses, objections, alternatives; required shape per business model (e.g. both marketplace sides, B2B committee); every item labelled research-backed / assumption / hypothesis, unsourced "research-backed" downgraded | Implemented |
| GTM strategy: 10 core sections + model-specific sections (liquidity, supply, sales process, capacity, activation, partner program), pricing approaches, primary channels, validation | Implemented |
| Distribution: 13 channels × 8 criteria, weights by business model, fit, flags (paid channel, negative contribution); partner records; 5 compensation types with payout maths and draft proposals | Implemented |
| Revenue & unit economics: 7 revenue models; ARPA, MRR/ARR, gross margin, CAC, LTV, LTV/CAC, payback, contribution margin, churn, retention, break-even, capital required; conservative/base/optimistic; formulas shown; missing inputs listed; projection labelled "not actual results" | Implemented |
| Growth experiments: full design fields, priority (impact, cost, speed, measurability), lifecycle, results by a signed-in person | Implemented |
| Approval gates: channel activation, partner contact, partner agreement (contract_commitment), external/spending growth experiments — approved approval for the same venture, enforced in service **and** DB trigger | Implemented |
| Venture GTM & revenue tab (8 sections), portfolio growth view (7 dimensions, rules shown, allocates nothing), funnel requirements, commercial KPIs (actuals need a date) | Implemented (mobile + desktop) |
| Customer Intelligence, GTM Strategy, Distribution Research, Revenue Modeling, Growth Experiment Planning agents | **Simulated (rule-based)** — `dry_run`, `output.kind = "rule_based_gtm"`, 0 tokens, $0; fill empty sections only; never write financial inputs |
| Source-backed customer research, partner discovery, CAC benchmarks, copywriting | **Needs live models** and/or authorized sources |
| Migration `20261215000100_gtm_revenue` on the live project | **Needs Supabase** (runner only, after the 8 parts; tested on PostgreSQL 16) |

### Phase 3 — Venture execution (verified by tests)

| Feature | Status |
|---|---|
| Eligibility: execution only after an approved opportunity/venture-creation approval | Implemented |
| Venture blueprint: 16 sections from opportunity, evaluation, competitors, experiments, GTM plan and revenue model plus human inputs; basis and source per item; missing sections listed with where to add them; versioned | Implemented |
| Product development: PRD, functional requirements, user stories, acceptance criteria, user journeys, database schema (SQL + RLS), API spec (OpenAPI 3.1), architecture, UI/UX spec, task breakdown (dependency graph), testing strategy; versioned, accepted by a person | Implemented |
| MVP factory: workspace, plan, tasks with dependencies, artifacts (README, migration, OpenAPI, Gherkin, task docs, names-only `.env.example`), path validation + secret scan, 9 static checks, build report, deployment-readiness checklist, external test runs recorded by people | Implemented — **no code is compiled, run or deployed** (no sandboxed build environment) |
| Business operations: SOPs, onboarding, support, operating checklists, sales playbook, partnership playbook, knowledge base | Implemented (drafts) |
| Launch readiness: 22 items in 11 areas; completed / incomplete / blocked / unverified / not applicable; attestations; launch-ready needs an approved `product_launch` (DB trigger) | Implemented |
| Orchestration: job queue, dependencies, 9 states, retries with backoff, failure handling, cascade cancel, approval-gated steps, event history; `live_model` refused | Implemented (synchronous, advanced on request) |
| Portfolio execution dashboard (stage, progress, blockers, approvals, budget requirements; allocates nothing) | Implemented (mobile + desktop) |
| Venture Blueprint, Product Development, MVP Factory, Business Operations, Launch Readiness agents | **Simulated (rule-based)** — `dry_run`, 0 tokens, $0 |
| Compiling and running generated code, live model execution | **Needs a sandboxed build environment / live models** (not authorized) |
| Migration `20261216000100_venture_execution` on the live project | **Needs Supabase** (runner only, after the 8 parts; tested on PostgreSQL 16) |

### Phase 1.5 (verified by tests)
- **AI execution controls** (Finance): paid budget ($0 default), approval threshold, daily run and token caps, emergency stop (admin engages, owner releases), owner-only loosening enforced by a DB trigger. Agent page shows a worst-case cost estimate and pre-flight decision. `POST /api/v1/agents/{key}/preflight`, `GET /api/v1/ai-controls`; Python `preflight()` / `require_allowed()`.
- **Funding Intelligence** (`/funding`): applicant entities, programs from official sources, assessments with four honest eligibility states, approval-gated "submitted externally"; automatic withdrawal of verified eligibility when its basis lapses. Ventures link an applicant entity; Finance breaks spend down by venture.
- **Migration path:** `db:migrate` (dry run / `--yes`, destructive-statement refusal), `db:status`, `data:export`, `data:import` — exercised end-to-end against PostgreSQL 16, including importing a real local organization and running the full E2E suite on it.

### Partially functional
- **Supabase Auth / Supabase Postgres.** Implemented following the documented `@supabase/ssr` pattern; the migrations, RLS and transfer tool run on PostgreSQL 16 with a Supabase-compatible shim, but nothing has been verified against a live Supabase project.
- **Members in Supabase mode.** Owners add *existing* Supabase users by email; invitations are sent from the Supabase dashboard (not from VentureOS).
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
| Unit (Vitest) | `npm run test:unit` | ✅ 207 passed (33 new Phase 3 tests + 5 new vocabulary-sync cases) |
| Integration (Vitest + PGlite, real RLS) | `npm run test:integration` | ✅ 122 passed, 1 skipped (17 new Phase 3 tests); the skipped one is the real-PostgreSQL probe, which runs only with `TEST_DATABASE_URL` |
| E2E (Playwright) | `npm run test:e2e` | ✅ 7 passed (PGlite) · ✅ 7 passed (PostgreSQL 16 via `E2E_DATABASE_URL`) |
| Python (pytest) | `npm run test:python` | ✅ 20 passed (registry now 16 agents) |
| Production build | `npm run build` | ✅ all user routes dynamic, 20 new API routes |

What the test suites cover:
- **Unit:**
  - the scoring engine
  - permissions
  - the rate limiter
  - formatting
  - a TS ↔ SQL CHECK vocabulary sync test
- **Phase 2 (unit):** opportunity generation, scoring and weights per business model, evidence classification, missing data, validation-plan generation, execution planning, approval requirements, cost estimation, workflow transitions, rejection of unsourced figures.
- **Phase 2 (integration):** versioned evaluations, experiment approval enforcement (DB trigger, same-opportunity approval, correct approval type), results attribution, organization isolation, no anon grants, rule-based runs recorded at $0 with no model call.
- **Phase 2.1 (unit):** segmentation and ranking, ICP/profile drafts (sourced evidence only), basis downgrade, strategy validation per model, channel scoring and weights, commissions (all 5 types, caps, tiers), pricing models, revenue projections, unit economics, missing inputs, scenarios and inheritance, growth planning and priority, approval requirements, portfolio scoring.
- **Phase 2.1 (integration):** rule-based GTM agents ($0, empty sections only, no prices), revenue models, channel/partner/growth approval enforcement in the service **and** by direct SQL (cross-venture approvals rejected, contact vs agreement types), results attribution, portfolio, organization isolation, no `anon` grants, `agent_live` guard.
- **Phase 3 (unit):** blueprint assembly and missing sections, dependency graph (cycles, missing, duplicates), artifact path validation and secret scanning, product deliverables, SQL/OpenAPI/Gherkin generation, static checks (including failures), deployment readiness, operations docs, launch assessment rules (docs ≤ unverified, blocked not overridable, approval required), job transitions, retries, cascade cancel, pre-flight refusal, portfolio stages.
- **Phase 3 (integration):** full lifecycle, eligibility gate, immutable deliverables and append-only tables, task dependency guard, external runs by the user only, attestation and launch-ready guards, pipelines (full run, approval-gated step, live refused, cancel cascade), trusted venture delete cascade, portfolio, organization isolation.
- **E2E (Phase 3):** approved opportunity → venture → blueprint → deliverable accepted → implementation package (checks, artifacts, task dependency refusal, plain-text download) → operations → launch assessment (not launch-ready) → live pipeline refused → API → portfolio execution → phone layout.
- **E2E:** GTM tab → business model → rule-based agent → revenue model with missing inputs → growth experiment approval request → portfolio growth view → API → phone layout without sideways scrolling. Also signup → opportunity → evidence (a verified fact without a URL is rejected) → scoring → approval → venture → audit, plus the unauthenticated redirect.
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
- (1.5) postgres.js double-encoded a JSON string parameter in the importer (`$1::jsonb` on a string); now `($1::text)::jsonb`. The failed import rolled back atomically.
- (1.5) `INSERT … ON CONFLICT` fired the AI-policy insert guard against the $0 defaults, so an admin could not engage the emergency stop once a budget existed; the service now updates existing rows.
- (2) **postgres.js double-encoded every JSON parameter** on the remote path, so jsonb columns written through `DATABASE_URL` stored JSON *strings* instead of objects/arrays (pre-existing since Phase 1; PGlite was unaffected). Found when the new `validation_experiments` CHECK rejected a string `method`. Fixed with a JSON serializer in `src/lib/db/postgres.ts`; a probe test fails without the fix and passes with it. The live Supabase project is still empty, so no data needs repair.
- (2) Costed experiment templates (outreach, concierge MVP) did not require a spending approval; a unit test caught it and they now require both `external_communication` and `spending`.
- (1.5) The local `auth.uid()` shim raised on empty claims in service context; fixed with an additive local-only shim matching Supabase.

## Known issues / limitations
- Rate limiting is in-memory per process.
- PGlite is single-process. Delete `.data/pglite` to reset local data.
- The first page load in `next dev` compiles routes on demand and can take several seconds.
- The CSP allows inline scripts; a nonce-based policy is a follow-up.
- The Supabase schema is not applied yet. The sign-in flow and RLS inside the live project are untested (see "Supabase connection" below).
- After a failed form submission React resets uncontrolled selects to their initial values (field errors are shown; re-select before resubmitting).
- The pre-flight check is enforced on the runtime by contract (see SECURITY.md).

## Environment notes
- This build ran in a cloud container.
  - Node 22.23, Python 3.13, PostgreSQL 16 binaries available.
  - The environment's setup script had failed. Per the owner's instructions, it was **not** modified, and no environment update was requested.
  - Dependencies were installed into the project only.
- No credentials of any kind were present. None were created, borrowed or requested.

## Your local data
`.data/pglite` was **not modified** during Phase 1.5 (only read, for a status check and a read-only export). The next `npm run dev` will apply the four new additive migrations automatically (`npm run db:status` lists them).

## Supabase connection (2026-12-13)

Project `quchgksrnrysrikldsvt` (Free plan).

**Checked live, over HTTPS with the publishable key:**
- Auth is reachable (GoTrue v2.199).
- Email sign-in on, email confirmation required, anonymous sign-ins off, sign-up open.
- ES256 signing keys.
- No VentureOS tables exist yet, so there are no naming conflicts.
- An anonymous caller gets no rows from any of the 34 tables.

**Blocked here:**
- This cloud sandbox's proxy carries HTTPS only, so it cannot open the Postgres connection on port 6543.
- So **no migration was applied and no data was imported.** Both also need the owner's approval.

**Added:**
- Key handling:
  - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is supported;
  - a secret or service-role key in a public variable is refused at startup;
  - a `DATABASE_URL` from another project is refused.
- `npm run supabase:check`, a read-only check.
- CLI scripts read `.env.local`.
- `supabase/bundle/initial_schema.sql`, a dashboard-SQL-editor path that works from a phone and is guarded.
- `/auth/callback` for email confirmation.
- Content-Security-Policy.
- `tests/integration/security-checklist.test.ts`: anonymous access, cross-org isolation, forged approvals and verifiers, funding guards, owner-only limits and emergency stop, immutable audit, no secrets in errors.

**Tests:**

| Suite | Result |
|---|---|
| tsc, eslint | clean |
| vitest | 151 passed |
| pytest | 11 passed |
| Playwright on PGlite | 4 passed |
| Playwright on the bundle-applied PostgreSQL 16 | 4 passed |
| `next build` | passes |

The second E2E run removed the `supabase_auth_admin` marker role first. With it present, the app correctly refuses local accounts.

## Exact stopping point
Supabase connection work complete up to the approval gate. Everything is committed and pushed to `claude/upbeat-heisenberg-4jsrzq`.

**Next, waiting for the owner's approval:**
1. Apply the schema: DEPLOYMENT.md §3, Option A or B.
2. Create the owner account in Supabase Auth.
3. Optionally import the Northwind Studio workspace (§5).

## Phase 2 stopping point (2026-12-14)
Phase 2 is committed and pushed to `claude/upbeat-heisenberg-4jsrzq`.

- **Your phone schema parts are unchanged.** The bundle is frozen at `20261213000300_entities_funding`; `part-1-of-8.sql` … `part-8-of-8.sql` are byte-identical to before.
- **The Phase 2 migration is not in the parts.** After the 8 parts, apply it from a laptop: `npm run db:migrate` (dry run), then `npm run db:migrate -- --yes` (needs your approval). Tested on PostgreSQL 16: the dry run lists only `20261214000100_venture_intelligence`.
- `.data/pglite` was not modified. Its next `npm run dev` applies the new migration automatically.
- No model or provider was called; the AI budget is still $0.
- **Untested:** the Phase 2 tables on the live Supabase project; any live research run (no provider is authorized).


## Phase 2.1 stopping point (2026-12-14)
Phase 2.1 is committed and pushed to `claude/upbeat-heisenberg-4jsrzq`.

- **Your phone schema parts are unchanged** (byte-identical; the bundle stays frozen at `20261213000300_entities_funding`).
- **One more runner migration:** `20261215000100_gtm_revenue`. After the 8 parts, from a computer: `npm run db:migrate` (dry run; lists the Phase 2 and 2.1 migrations), then `npm run db:migrate -- --yes` (needs your approval). Tested on PostgreSQL 16 after the 8 parts.
- `.data/pglite` was not modified. Its next `npm run dev` applies the two new migrations automatically.
- No model or provider was called; the AI budget is still $0. Nothing was sent, published, bought or paid.
- **Untested:** the GTM tables on the live Supabase project; any live GTM research (no provider or source is authorized).


## Phase 3 stopping point (2026-12-14)
Phase 3 is committed and pushed to `claude/upbeat-heisenberg-4jsrzq`.

- **Your phone schema parts are unchanged** (byte-identical; the bundle stays frozen at `20261213000300_entities_funding`).
- **One more runner migration:** `20261216000100_venture_execution`. After the 8 parts, from a computer: `npm run db:migrate` (dry run; lists the Phase 2, 2.1 and 3 migrations), then `npm run db:migrate -- --yes` (needs your approval). Tested on PostgreSQL 16 after the 8 parts.
- `.data/pglite` was not modified. Its next `npm run dev` applies the new migrations automatically.
- No model or provider was called; the AI budget is still $0. Nothing was deployed, published, sent, bought or paid. No code generated for a venture was executed.
- **Untested:** the Phase 3 tables on the live Supabase project; compiling/running generated code (no sandbox is configured); live execution agents (not authorized).


## Phase 3.5 stopping point (2026-12-14)
Execution infrastructure is committed and pushed to `claude/upbeat-heisenberg-4jsrzq` (see ADR-013).

- **Genuinely executable here:** the namespace sandbox. It passes its self-test, ran the generated scaffold's tests for real, and held 8 hostile boundary tests: no secrets, no capabilities, hidden files, PID isolation, read-only system, no network, process limit, redaction. Timeouts, memory caps and output caps were also tested. The worker (`npm run worker`) and database-locked claiming are real.
- **Simulated (tests only, labelled):** the `simulated` provider, which is used to test retries, crashes and cancellation. It stores `executed = false`, and the UI says "SIMULATED".
- **Needs infrastructure:**
  - a long-running Linux host for the worker (not Vercel), with user namespaces and root or CAP_SYS_ADMIN;
  - the Docker provider is unverified (no daemon here);
  - live model providers are not registered ($0).
- **One more runner migration:** `20261217000100_execution_infrastructure` (after the 8 parts: `npm run db:migrate`, then `-- --yes` with your approval). The phone parts are byte-identical; nothing was applied to live Supabase.
- No model was called and nothing was deployed, sent or bought. Generated code ran only inside the sandbox, in this test container.


## Phase 4 stopping point (2026-12-14)
The Intelligence engine is committed and pushed to `claude/upbeat-heisenberg-4jsrzq` (see ADR-014).

- **Genuinely functional:**
  - research runs on the background worker: collect → synthesize → assess, with retries, dead letters, cancellation, idempotency and an enforcement decision per step;
  - internal-evidence research;
  - listed-URL retrieval (robots.txt, rate, size and redirect limits, SSRF guards), tested against a local HTTP server;
  - provenance and classification enforced by DB CHECKs and guards;
  - competitor profiles with observed facts kept separate from analysis;
  - the customer problem database;
  - explained recommendations, where acceptance of consequential decisions needs an approved approval (service and DB);
  - portfolio intelligence (nulls kept);
  - scoped lessons;
  - UI under `/intelligence` and REST under `/api/v1`.
- **Simulated (labelled):** the `simulated` provider's fictional corpus. It is never evidence, never produces candidates and never feeds recommendations.
- **Needs external providers or authorization:**
  - a search API (none is called; discovery needs people to list URLs);
  - model-based analysis (blocked by the $0 budget);
  - a host for the worker;
  - web retrieval stays off until an admin enables it.
- **One more runner migration:** `20261218000100_venture_intelligence_engine`. After the 8 parts, run `npm run db:migrate`, then `-- --yes` with your approval.
  - The phone parts are byte-identical.
  - Nothing was applied to live Supabase.
- **Verified:**
  - tsc, lint and build are clean;
  - vitest: 450 passed, 2 skipped;
  - pytest: 20 passed;
  - E2E: 8/8 on PGlite and 8/8 on PostgreSQL 16;
  - migrations applied on PG16, both on a clean database and after the 8 phone parts;
  - `worker-postgres` passed on both;
  - the real worker process (`npm run worker`) completed a research run on PG16.
- No model or paid API was called and no external page was fetched. Nothing was deployed, sent or bought.

## Stage A stopping point — agent operating system (2026-12-18)
The first stage of the master transformation spec (Part 2) is committed and pushed to `claude/upbeat-heisenberg-4jsrzq` (see ADR-015; audit and stage plan in ROADMAP.md).

- **Genuinely functional:**
  - one pure runtime executing a 13-step contract for every agent;
  - tool and capability registries; four agent profiles (validation lead → evidence auditor, competitor mapper, decision analyst);
  - missions on the background worker with enforcement decisions, retries, timeouts and cancellation;
  - delegation to child missions with DB-enforced narrowing (grants, budget, depth ≤ 3, loop guard), resume when the last child finishes;
  - conflict detection and escalation to people; follow-ups as pending agent tasks;
  - append-only step trace; versioned agent configurations; per-agent health;
  - UI at `/agents/missions`, REST at `/api/v1/agent-missions` and `/api/v1/agent-os`.
- **Rule-based:** planners and synthesizers count, compare and draft from records. No model is called; the AI budget of every mission is CHECKed to $0.
- **Never done by agents:** sending, paying, deploying, advertising (registered as external tools without implementation; plans needing them escalate).
- **Next stages (not started):** B provider-independent model layer; C continuous discovery connectors; D per-business-model decision weights and research quality score.
- **One more runner migration:** `20261219000100_agent_operating_system` (after the 8 parts: `npm run db:migrate`, then `-- --yes` with your approval). The phone parts are byte-identical; nothing was applied to live Supabase.
- **Verified:**
  - tsc, lint and build are clean;
  - vitest: 474 passed, 2 skipped (new: 11 runtime unit tests, 13 integration tests);
  - E2E: 9/9 on PGlite and 9/9 on PostgreSQL 16;
  - migrations applied on PG16, both on a clean database and after the 8 phone parts; `worker-postgres` passed on both;
  - the real worker process (`npm run worker`) ran a delegated mission on PG16: 4 missions succeeded, 23 trace steps, 7 follow-up tasks.
- Windows (PowerShell) commands are in README.md.
- No model or paid API was called and no external page was fetched. Nothing was deployed, sent or bought.



## Stage B stopping point — AI intelligence and model orchestration (2026-12-18)
Committed and pushed to `claude/upbeat-heisenberg-4jsrzq` (see ADR-016).

- **Model-ready (built and tested with mocked providers; no real model was called):**
  - the AI gateway, the only path to a model;
  - OpenAI-compatible and Anthropic adapters;
  - the task router with fallbacks and circuit breaker;
  - structured-output and tool-call validation;
  - timeouts, and retries as new budget-checked invocations;
  - usage limits and the invocation ledger;
  - model planning and synthesis for missions, with grounding, nine-dimension quality and human review;
  - the AI Intelligence UI (`/ai`) and REST (`/api/v1/ai/*`).
- **Genuinely model-backed today:** nothing by default. The paid budget is $0 and the mission budget is CHECKed to $0, so a model runs only if an admin adds a model priced at $0 (for example a local OpenAI-compatible server) and enables the agent with per-run approval off.
- **Still deterministic:** every agent's default path; all Phase 2–4 analyses; research runs; the decision engine. Model mode falls back to these when refused.
- **Agents with contracts (6):**
  - validation lead;
  - evidence auditor (Market Research);
  - competitor mapper;
  - decision analyst (Opportunity Evaluation);
  - product development lead (new);
  - GTM and revenue strategist (new).
- **Stage C prepared, not operational (at Stage B; superseded below):** the connector registry (web, news, forum and registry connectors are `not_implemented`), discovery job readiness, and dedupe, entity resolution, reliability, clustering and refresh primitives.
- **One more runner migration:** `20261220000100_ai_intelligence`. Apply it after the 8 parts with `npm run db:migrate`, then `-- --yes` with your approval. The phone parts are byte-identical, and nothing was applied to live Supabase.
- **Verified:**
  - tsc, lint and build are clean;
  - vitest: 533 passed, 3 skipped (Postgres-only suites, run separately on PG16) (new: 20 AI-layer unit tests, 12 discovery/contract/runtime unit tests, 27 gateway/mission integration tests, 1 real-Postgres concurrency test);
  - E2E: 10/10 on PGlite and on PostgreSQL 16. Two existing specs had timing races that showed up on PG16 (reloading before the cancel action landed; a locator that also matched the explanatory callout). Their waits and locators are now more precise; no assertion was removed;
  - the migration applies on PG16 both clean and after the 8 phone parts;
  - `worker-postgres` and `ai-gateway-postgres` pass on PG16: 12 parallel calls under a $0.35 budget allow exactly 3.
- No model, paid API or external service was called. Nothing was deployed, purchased or sent.

## Stage C stopping point — autonomous opportunity discovery engine (2026-12-22)
See ADR-017. Discovery runs only on the background worker (`npm run worker`), never inside a web request.

- **Pipeline:** each source cycle is a `research_runs` row (mode `discovery`) with three chained worker jobs:
  - **retrieve:** robots.txt, rate limit, SSRF guard, content hash, dedupe, incremental cursor;
  - **analyze:** quarantine prompt-injection text, extract signals, record evidence;
  - **synthesize:** cluster, create or refresh candidates, queue an Opportunity Analyst mission.
  Every stage writes its stats; failures back off and pause the source; stuck runs are reconciled.
- **Connectors live-verified on 2026-12-22 from this container:** Hacker News (Algolia), GitHub public issues, Federal Register.
  - Stack Exchange is blocked by this container's egress policy (HTTP 403 from the proxy, not the publisher). The worker recorded the failure.
  - SEC EDGAR FTS, USAspending and CFPB were probed live earlier in the stage. They are covered by fixtures.
  - RSS, listed pages and seed URLs are `limited` (only URLs a person lists).
  - Census, Regulations.gov and SAM.gov need a free key and an account: `needs_configuration`.
  - BLS (robots.txt Disallow /), Reddit, review sites and job boards are `blocked`. Web search is `not_implemented`.
- **Signals kept separate:** frequency, independent origins, severity, spending, willingness to pay, market size, competition and validation. A mention count is never treated as demand.
- **Candidates:**
  - the problem, customer, evidence with provenance, independent sources, competitors, hypotheses, assumptions, risks, missing information, experiments and next action;
  - values with no evidence stay empty;
  - promotion needs an approved request.
- **Agents:** Discovery Lead, Customer Problem, Market Analysis and Opportunity Analyst profiles are new, and candidates are now mission subjects.
- **UI and API:** the Discovery Command Center (`/discovery`, candidate detail) shows the real worker, source and run state. `/api/v1/discovery/*` covers sources, runs, cancellation, candidates, research, promotion, merge and reject.
- **Migration:** `20261221000100_discovery_engine` applies on PG16 both clean and after the 8 parts. It was **not applied to live Supabase**, and the 8-part bundle is unchanged.
- **Demo:** `npm run discovery:demo` ran a real cycle on in-memory PGlite:
  - 8 logged requests and 89 items;
  - the signals "prior authorization" (23 items, 8 origins) and "invoice reconciliation" (3 items, 3 origins);
  - 2 candidates and 2 completed analyst missions;
  - 0 model calls, $0.
- **Verified:**
  - tsc, lint and build are clean. The build warning about whole-project tracing was removed by moving cycle creation out of the worker module;
  - vitest: 571 passed, 3 skipped. That includes 13 discovery integration tests (permissions, an end-to-end mocked cycle, incremental updates, robots, retries, cancellation, emergency stop, approval gating, merge, org isolation, simulated refusal and audit);
  - E2E: 11/11 on PGlite and 11/11 on PostgreSQL 16;
  - `worker-postgres` and `ai-gateway-postgres` pass on PG16.
- No paid API, key, account, deployment or outreach was used. External traffic went only to the free public endpoints above, with a declared User-Agent and no personal data.

## Stage D stopping point — opportunity intelligence and validation (2026-12-22)
See ADR-018. Each discovery candidate is assessed on the background worker after its cycle; nothing runs in a web request.

- **Pipeline:** an assessment is a `research_runs` row (mode `assessment`, trigger discovery / manual / follow_up) with two chained jobs.
  - **assessment_retrieve:** Census CBP (2022, 2021 ZIP files; only needed NAICS codes stored), NAICS titles, USAspending by NAICS, Federal Register count, SEC tickers (exact match) and XBRL revenue. Cached per organization with provenance and expiry; every request logged.
  - **assessment_compute:** a new immutable `opportunity_assessments` version, the candidate's tier and bands, then the Opportunity Analyst mission (six specialists, including the new Financial Analyst).
- **Answers the ten questions** per candidate, each with its basis, confidence and sources. Unknowns stay unknown: no price observed means no ACV, TAM, SAM or revenue scenario.
- **Engines (pure, `src/lib/market/`):** market facts with labels, bottom-up sizing (two significant figures, scenarios labelled assumptions), demand on evidence tiers (complaints apart from buying intent; capped without verification or validation), competitive landscape (low visibility is never "attractive"), a 14-dimension commercial score with seven business-type profiles, six priority tiers with reasons, validation plans that need approval, and outcome feedback.
- **Portfolio and UI:** a ranked portfolio and a learning section on `/discovery`. The candidate page adds the ten questions, the priority explanation, commercial dimensions, market, sizing, demand, competition, validation plans, sources and methodology, assumptions (analyst) and outcomes (admin).
- **API:** `/discovery/portfolio`, `/candidates/{id}/assessment`, `/reassess`, `/assumptions`, `/outcome`, `/learning`, `/calibrations`, `/calibrations/{id}`.
- **Feedback:** promote and reject record outcomes. A calibration needs ≥ 10 outcomes (≥ 4 per side), moves weights by ±0.25 at most, is stored only if its backtest improves, and changes weights only when an admin applies it; its impact is recorded.
- **Migration:** `20261222000100_opportunity_assessment` applies on PG16 both clean and after the 8 parts. It was **not applied to live Supabase**, and the 8-part bundle is unchanged. Two cyclic keys are `deferrable initially deferred`, so organization export and import still order tables.
- **Live demo** (`npm run discovery:demo -- "prior authorization" "invoice reconciliation"`, in-memory PGlite, real public endpoints): 1 candidate, "Prior authorization for clinics".
  - Census CBP 2022: 532,041 serviceable establishments (542,844 in NAICS 6211–6213).
  - No competitor price observed, so current spend, revenue and incumbents stay unknown.
  - Tier: insufficient information (8 independent sources, demand evidence weak). Mission succeeded. 0 model calls, $0.
  - Two quality fixes came from this run: regulatory boilerplate is no longer read as an underserved segment, and widely raised but unproven demand is tiered as missing information rather than weak.
  - Stack Exchange is still blocked by this container's egress (403).
- **Verified:**
  - tsc, lint and build are clean;
  - vitest: 610 passed, 3 skipped. That includes 31 market-intelligence unit tests (parsers, provenance, sizing math, missing data, competitor matching, demand, ranking, experiments, calibration) and 8 assessment integration tests (mocked Census ZIP, USAspending, Federal Register and SEC; caching, assumptions and versions, isolated failures, follow-up rate limit, emergency stop, worker-only writes, organization isolation, admin-only outcomes, calibration gates);
  - E2E: 11/11 on PGlite and 11/11 on PostgreSQL 16;
  - `worker-postgres`, `ai-gateway-postgres` and `postgres-adapter` pass on PG16.
- No paid API, key, account, deployment, outreach or financial transaction was used.

## Stage E stopping point — opportunity validation and venture selection (2026-12-29)
See ADR-019.

- **Engines (pure, `src/lib/customer-validation/`):**
  - evidence register (7 claim classes, independence, duplicates, conflicts, staleness, unsupported claims);
  - validation programme (ICP facts vs assumptions, 8 hypotheses, 19 non-leading questions, capture template, sample size);
  - willingness-to-pay ladder (interest, statements and commitments kept distinct);
  - competitive validation (7 categories, no invented prices);
  - experiment builder (10 types, $0 default, approval gates);
  - selection (17 criteria weighted by business model, 6 pilot gates, shortlist of 3, pilot recommendation or "none ready");
  - calibration safeguards.
- **Migration:** `20261229000100_validation_selection` adds 8 tables and extends experiments, approvals, outcomes and missions. It applies on PG16 both clean and after the 8 parts, and a re-run is a no-op. It was **not applied to live Supabase**, and the 8-part bundle is unchanged.
- **Export and import:** a restore flag and parents-first ordering keep the round trip working with the new guards.
- **Services and API:** `services/validation.ts` (RBAC, audit) and `/api/v1/validation/...`.
- **UI:** `/validation` (dashboard counts), `/validation/[id]` (evidence, customers, willingness to pay, competition, experiments, selection score, decisions), `/validation/compare`, `/validation/pilot` and `/validation/history`.
- **Agents:** the Opportunity analyst's validation mode delegates to seven specialists through seven read or draft `validation.*` tools on the existing runtime. Conflicts escalate. Runs are deterministic at $0.
- **Live demo:**
  - Command: `npm run validation:demo -- --simulate "prior authorization" "invoice reconciliation"`, on real public endpoints.
  - Two candidates were discovered and assessed. Stack Overflow is still blocked by this container's egress (403).
  - On real data the comparison returned **none ready**: 0 first-hand records, 1 of 6 gates met.
  - With the clearly labelled SIMULATED interviews and LOIs, "Prior authorization for clinics" met 6 of 6 gates and was recommended. That recommendation rests on simulated input only.
  - 0 model calls, $0, 0 messages sent.
  - The demo surfaced four fixes: "partially" no longer counts as confirmed, price per account is annualised rather than summed, problem text is clipped at a word boundary, and the ICP segments display was corrected.
- **Verified:**
  - tsc, lint and build are clean;
  - vitest: 652 passed, 3 skipped (PG-only suites, run separately). That includes 23 Stage E unit tests and 19 validation integration tests: RBAC, organization isolation, contact access through raw SQL, append-only rules, worker refusals, approval gates, none ready, pilot selection, outcomes, weight safeguards, audit, export and import, and the agent mission on the worker;
  - E2E: 12/12 on PGlite and 12/12 on PostgreSQL 16;
  - `worker-postgres`, `ai-gateway-postgres` and `postgres-adapter` pass on PG16.
- No paid API, key, account, deployment, outreach or financial transaction was used.

