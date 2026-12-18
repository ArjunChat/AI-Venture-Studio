# VentureOS — Architecture

## Goals that shaped the design

1. **Runs locally with zero configuration, but deploys onto Supabase unchanged.** The same SQL migrations and RLS policies run on both.
2. **Security lives in the database, not only in the UI.** Tenancy, roles, the approval gate and append-only logs are enforced by Postgres, so a bug in application code cannot bypass them.
3. **Honesty by construction.** Nothing in the data model or UI can present unverified data as validated, invent a metric, or pretend an agent or integration works.
4. **Provider independence.** Agents depend on a model interface, not on a vendor SDK.

## System overview

```
Browser ──► Next.js 16 (App Router, React 19)
             │  proxy.ts ............ cookie presence → redirect to /login
             │  Server Components ... read via services (RLS-scoped)
             │  Server Actions ...... mutate via services (RLS-scoped, audited)
             │  /api/v1 route handlers  (bearer token or same-origin cookie)
             ▼
         src/lib/services/*  ─── authorize() (role check) ──► zod parse()
             │
             ▼
         Database interface (src/lib/db)
             ├─ PGlite (embedded Postgres 17, WASM)   — default, .data/pglite
             └─ postgres.js                           — DATABASE_URL (Supabase)
                 every request: BEGIN; set_config('request.jwt.claims'); SET LOCAL ROLE authenticated; …; COMMIT
             ▼
         Postgres: tables + CHECK constraints + RLS policies + guard triggers

services/agent-runtime (Python, future LangGraph) ──► /api/v1 (bearer token)
             POST /agents/{key}/preflight before EVERY model call; POST /agent-runs to report usage
```

**Deployment targets.** Local (PGlite, $0) is the default. A hosted copy uses Supabase Postgres through the transaction pooler (port 6543, `prepare: false`, one connection per serverless instance) and Vercel. PGlite cannot run on Vercel, so `getEnv()` refuses to start there without `DATABASE_URL`. See [DEPLOYMENT.md](DEPLOYMENT.md).

## Request lifecycle (a server action)

1. `proxy.ts` redirects to `/login` if there is no session cookie (a cheap pre-check, not the security boundary).
2. `requireAuth()` verifies the HS256 session JWT (audience `ventureos-web`) or the Supabase session. It loads the user, their memberships and the active organization from the `vos_org` cookie, and returns an `AuthContext` with the user's role.
3. The service calls `authorize(ctx, "<permission>")` (fast failure with a friendly message) and validates input with zod.
4. `asUser(ctx, tx => …)` opens a transaction as role `authenticated` with Supabase-shaped JWT claims. **RLS applies to every statement.** `auth.uid()` resolves to the user.
5. The domain write and its `audit_logs` row are inserted **in the same transaction**, so an action is never left without an audit record.
6. The action calls `revalidatePath('/', 'layout')` and returns an `ActionState` (field errors or success), which `useActionState` renders.

A service-role connection (`withService`) is used only for authentication (looking up users by email, sign-up), migrations and health checks, and never with user-controlled SQL.

## Modules

| Path | Responsibility |
|---|---|
| `src/lib/config/env.ts` | zod-validated configuration and mode detection (`pglite`/`postgres`, `local`/`supabase`). Errors name variables, never values. |
| `src/lib/db` | `Database` interface, PGlite and postgres.js adapters, claims, migration runner. |
| `src/lib/auth` | Password hashing (scrypt), session and API JWTs (jose), current-user resolution, role → permission map. |
| `src/lib/services` | All reads and writes. One module per domain: opportunities, evidence, scoring, approvals, ventures, agents, **ai-controls**, finance, **funding**, audit, settings, accounts, dashboard. |
| `src/lib/domain/execution-policy.ts` | Pure pre-flight rules: emergency stop, readiness, token/daily caps, worst-case cost, $0 paid budget, limits, approval. Unit-tested. |
| `src/lib/db/migrate.ts`, `src/lib/db/transfer.ts` | Migration runner (with a destructive-statement scanner and read-only status) and organization export/import between databases. |
| `src/lib/domain` | Shared vocabularies (kept in sync with SQL CHECKs by a test) and the pure scoring engine. |
| `src/lib/intelligence` | **Phase 2, pure and deterministic** (no I/O, no clock, no randomness): `evaluation.ts` (14 criteria, weights by business model), `evidence-quality.ts` (classification and grading), `validation.ts` (experiment templates and plans), `discovery.ts` (10-step workflow), `market-research.ts` (agent instructions, capabilities, rule-based reasoner, output validation), `business-models.ts`, `schemas.ts` (zod inputs). |
| `src/lib/services/intelligence.ts` | Persistence and orchestration for Phase 2: evaluations, experiments, approval requests, rule-based research runs, problem discovery, pipeline signals. |
| `src/lib/gtm` | **Phase 2.1, pure and deterministic**: `basis.ts` (research-backed / assumption / hypothesis; unsourced "research-backed" is downgraded), `customer.ts` (profile shape per business model, segment ranking, review, rule-based draft), `strategy.ts` (playbooks per business model, sections, validation, funnel and KPIs), `channels.ts` (13 channels, 8 criteria, weights by model, fit), `commissions.ts` (5 compensation types, payout maths, draft proposals), `revenue.ts` (7 revenue models, metrics with formulas, missing inputs, scenarios, projections), `growth.ts` (experiment schema, priority, approval requirement, templates), `portfolio.ts` (7 transparent dimensions), `agents.ts` (5 GTM agent definitions), `schemas.ts` (zod inputs). |
| `src/lib/services/gtm.ts` | Persistence and orchestration for Phase 2.1: GTM plan, channel assessments, partners, revenue models, growth experiments, approval requests, rule-based GTM agent runs, portfolio growth. |
| `src/lib/venture` | **Phase 3, pure and deterministic**: `blueprint.ts` (16 sections, basis per item, missing lists, completeness), `product.ts` (11 deliverables: requirements, stories, entities → SQL with RLS, OpenAPI 3.1, Gherkin, task graph), `mvp.ts` (implementation plan, artifacts, 9 static checks, deployment readiness), `artifacts.ts` (path validation, secret scanner, sha256), `graph.ts` (Kahn ordering, cycles, missing deps), `operations.ts` (7 operating documents), `launch.ts` (22 items in 11 areas, attestation rules), `orchestration.ts` (job states and transitions, pipeline, retries, cascade cancel, pre-flight, `AgentExecutor`), `dashboard.ts` (portfolio execution rows), `agents.ts` (5 agent definitions). |
| `src/lib/services/venture-execution.ts` | Persistence and orchestration for Phase 3: eligibility, blueprint, deliverables, MVP build and checks, task updates, external test runs, operations, attestations, launch assessment and approval, pipelines (start, run, retry, cancel, approval), execution workspace, portfolio execution. |
| `src/lib/execution` | **Phase 3.5, pure**: `sandbox-policy.ts` (limits, allow-listed command plan, env, output sanitizing, TAP parsing), `worker-policy.ts` (backoff, stale recovery, dead letter), `enforcement.ts`, `quality.ts` (8 dimensions), `observability.ts` (agent metrics), `model-providers.ts` (empty, inactive registry); `sandbox/workspace.ts` and `sandbox/providers.ts` (namespace, docker, simulated). |
| `src/lib/worker` | `queue.ts` (registration, heartbeat, SKIP LOCKED claim, fenced finish, stale recovery), `handlers.ts` (pipeline step, sandbox build), `worker.ts` (loop, timeouts, heartbeats, cancellation, graceful shutdown). Run by `scripts/worker.ts` (`npm run worker`), never in a request. |
| `src/lib/services/execution-infra.ts` · `execution-enforcement.ts` | Build runs, quality review, env var names, workspace status, execution overview, job detail; `decideExecution` (recorded decision + audit). |
| `src/lib/research` | **Phase 4, provider-independent research stages**: `types.ts` (10 dimensions, interfaces for search, retrieval, extraction, analysis, validation), `fixtures.ts` (labelled simulated corpus on a `.invalid` host), `providers.ts` (simulated, internal evidence, listed-URL seed provider, robots-aware `HttpPageRetriever` with SSRF guards; external search listed as not configured), `analysis.ts` (HTML extractor, rule-based analyzer, validator), `synthesis.ts` (`runResearch`, dedupe, problems/competitors/candidates, hypothesis verdicts), `workflow.ts` (12-step discovery status). |
| `src/lib/intelligence/decision.ts` · `portfolio-intel.ts` · `learning.ts` | **Phase 4, pure**: ordered recommendation rules with explanations; portfolio dimensions from scored criteria (nulls kept), risk adjustment, advisory allocation; lesson scoping. |
| `src/lib/services/research.ts` · `market-intel.ts` · `decisions.ts` · `src/lib/worker/research-handlers.ts` | Research runs (queue, cancel, report, promote, candidates, dashboard, web-retrieval setting); competitor profiles/observations/links and customer problems; recommendations, approval gate, portfolio intelligence, lessons; the worker's collect → synthesize → assess steps. |
| `src/lib/agents/runtime.ts` · `registry.ts` · `tools.ts` · `queue.ts` | **Agent operating system (Stage A, ADR-015; contracts and model hooks in Stage B, ADR-016)**: the pure 13-step execution contract (`runMission`, permission checks, criteria evaluation, escalation, optional model plan and synthesis with rule-based fallback); the tool registry (read / draft / external — external never implemented) and capability registry (six agent profiles with contracts: validation lead, evidence auditor, competitor mapper, decision analyst, product development lead, GTM and revenue strategist; rule-based planners and synthesizers, conflict detection); scoped tool implementations and the evidence index; mission job queueing. |
| `src/lib/services/agent-missions.ts` · `src/lib/worker/mission-handlers.ts` | Queue, list, inspect and cancel missions; registry + health overview. The worker implements the runtime's environment against the database: context, history, tool calls, delegation to child missions, resume when the last child finishes, follow-up `agent_tasks`, audit. |
| `src/lib/ai` | **AI layer (Stage B, ADR-016)**, vendor-free except the adapters: `types.ts` (catalog, request/response, normalized `ProviderError`, task and execution types), `adapters/openai-compatible.ts` and `adapters/anthropic.ts` (one call, no retries, timeout via signal; server-only), `providers.ts` (server-env credentials, connection status without keys, test hook), `router.ts` (task profiles, rejection reasons, scoring, circuit breaker), `validate.ts` (JSON extraction, zod validation, tool-call checks), `grounding.ts` (claim typing against the evidence index, simulated citations never valid, fabrication flags, confidence caps), `quality.ts` (nine dimensions; verification always `pending_review`), `reasoning.ts` (analysis and plan schemas, prompts with records fenced as data, request hash), `limits.ts`, `labels.ts`. |
| `src/lib/services/ai-gateway.ts` | **The only path to a model**: route → lock organization → existing `preflight()` + usage limits + mission budget (in-flight reservations counted) → reserve → call with timeout → validate → record tokens, computed/actual/unknown cost, `cost_events` for paid costs, audit. Retries and fallbacks are new invocations with their own pre-flight. |
| `src/lib/services/ai-intelligence.ts` · `src/lib/agents/model-reasoning.ts` | Overview, ledger, routing preview, catalog/rules/limits (admin), human review of evaluations; the worker's model planner and synthesizer (grounding, quality, evaluation pending review), wired into the runtime as an optional `ReasoningEnv`. |
| `src/lib/discovery` | **Stage C preparation, pure**: connector registry with honest status (web, news, forum and registry connectors `not_implemented`), discovery job definitions and readiness, provenance, canonical URLs, content hashing, dedupe, entity resolution, reliability scoring, clustering, refresh. |
| `src/lib/agents/providers.ts` | Legacy agent-run provider status; delegates configuration detection to `src/lib/ai/providers`. `complete()` throws: models are reached only through the AI gateway. |
| `src/lib/api/http.ts` | API authentication, CSRF origin check, rate limits, JSON parsing, error mapping. |
| `src/components` | Hand-written shadcn-style UI kit, app shell, form kit. |
| `services/agent-runtime` | Python scaffold: registry mirroring the DB seed, run planner, API client, guarded LangGraph import. |

## Key flows

**Opportunity → venture**

```
inbox → initial_research → problem_validation → market_validation → opportunity_scored
      → [approval requested] awaiting_approval → [admin approves] approved → [venture created] venture_creation
```

The DB trigger `guard_opportunity_stage` rejects `approved` and `venture_creation` unless an approved `opportunity_approval` or `venture_creation` request exists. The trigger `guard_approval_decision` lets only admins and owners decide pending requests, and honours the org's self-approval setting. Every decision is appended to `approval_history`.

**Scoring.** Scores are 1–10 per active dimension, each with a confidence, a rationale and linked evidence. `summarizeScores()` computes:
- the weighted mean
- completeness
- evidence and verified-evidence coverage
- per-dimension gaps

The UI always shows the caveat that a score is judgement, not validation.

**Agent runs.** A run is either `dry_run` or `live`. A dry run costs nothing and exercises the run, event and audit plumbing. The **web app never calls a model.**

A live request goes through `evaluatePreflight()`, which gathers the policy, pricing, usage and limits, then applies the pure `preflight()` rules. It returns one of:
- `blocked`: refused with reasons.
- `needs_approval`: a queued live run plus an `external_spending` approval linked through `approvals.agent_run_id`.
- `allowed`: a queued live run for the runtime.

The runtime must call the pre-flight endpoint again immediately before each model call, passing `runId` once approved. A paid call is blocked while the paid AI budget is $0, which is the default. Every agent is still `not_implemented`, so live runs remain refused. External runtimes can report runs through `POST /api/v1/agent-runs`. A cost is computed only if the model has a price in `model_pricing`; otherwise the cost is recorded as unknown, never guessed.

**Venture intelligence (Phase 2).** The Market Research Agent is split into layers, each replaceable without touching the others:

| Layer | Where | Rule-based mode (now) | Live mode (blocked until authorized) |
|---|---|---|---|
| Instructions | `MARKET_RESEARCH_INSTRUCTIONS` (TS) / `INSTRUCTIONS` (Python) | same honesty rules | same honesty rules |
| Retrieval | `ResearchSource` interface | `InternalEvidenceSource`: the opportunity's own recorded evidence only | a search API or curated documents chosen by the owner |
| Extraction & classification | `classifyAgentFinding` / `classify_finding` | — | findings are never `verified_fact`; citations not in the retrieved set are dropped; unsourced figures are rejected |
| Reasoning | `RuleBasedReasoner` | deterministic templates over the opportunity's fields | a model behind the provider-independent `ModelProvider` |
| Scoring | `evaluate()` | draft scores only where data exists | same function; a human saves the evaluation |
| Orchestration | `runMarketResearch`, Python `run_live` | web app, synchronous | runtime; `require_allowed()` before every model call |
| Persistence | `agent_runs`, `agent_run_events`, `assumptions`, `validation_experiments` | `dry_run`, `output.kind = "rule_based_analysis"`, 0 tokens, $0 | `live` run reported through `POST /agent-runs`, cost from `model_pricing` |
| Monitoring | run events, audit log, run page callout | labelled "Not an AI research run" | pre-flight decisions, cost events, budget alerts |

Workflow: Problem Discovery → Market Research → Evidence → Evaluation → Validation Planning → **Human Approval** → Venture Creation. A person saves every evaluation, approves every experiment that contacts people or spends money (enforced by a DB trigger on `validation_experiments`), records every result, and approves venture creation (existing `guard_opportunity_stage`). A score is shown with its coverage, evidence quality and the caveat that it is not proof of viability. See [ADR-010](docs/decisions/010-rule-based-agent-mode.md) and [docs/agents/market-research-agent.md](docs/agents/market-research-agent.md).

**GTM & revenue (Phase 2.1).** Each venture has a GTM workspace (`/ventures/{id}?tab=gtm`). The business model selects the playbook: required customer-profile shape (e.g. both marketplace sides; a B2B buying committee), extra strategy sections, recommended pricing approaches, channel weights and fit, funnel template and KPI set. Nothing forces one template on every venture.
- **Honesty:** every customer finding and strategy section carries a basis; "research-backed" without a source URL or evidence id is shown as an assumption. Revenue metrics are computed on read from stored inputs, each with its formula; a missing input leaves the metric empty and is listed. Projections are labelled "not actual results"; reported actuals live on the venture and KPIs (with a date).
- **Gates (service + DB trigger):** activating a channel, contacting a partner, recording a partner agreement and starting a growth experiment that is executed externally or spends money each need an **approved** approval for the **same venture** of an accepted type. VentureOS never contacts anyone, publishes, buys ads or pays commissions.
- **Agents:** five GTM agents run rule-based (`dry_run`, `output.kind = "rule_based_gtm"`, 0 tokens, $0). They fill empty sections only, as assumptions/hypotheses, and never write prices, volumes, churn, margins or CAC. See [docs/agents/gtm-agents.md](docs/agents/gtm-agents.md) and [ADR-011](docs/decisions/011-gtm-planning-not-execution.md).
- **Portfolio:** `/ventures/growth` compares ventures on seven dimensions with every rule shown; it needs four dimensions to rank and allocates nothing.

**Funding.** Programs (as stated by official sources) and assessments (per venture and actual applicant entity) live in `funding_programs`, `funding_assessments` and `legal_entities`. The service and DB triggers together keep "verified" claims honest:
- a verified source needs an https URL and the signed-in verifier;
- verified eligibility needs a verified source, a verified applicant and a written basis;
- lapses downgrade assessments automatically;
- "submitted externally" requires an approved `funding_application` approval.

Nothing is ever submitted by the system. See [FUNDING_INTELLIGENCE_PLAN.md](FUNDING_INTELLIGENCE_PLAN.md).

**Organizations and ventures.** A workspace (organization) holds many ventures. Venture costs are kept separate through `cost_events.venture_id`. Each venture can name its applicant legal entity. No corporate structure is assumed, so a future holding company is just another `legal_entities` row when it actually exists.

**Budget.** Cost events roll up into the current month. When spend crosses a limit's alert threshold, the service writes a `budget.threshold_crossed` audit event, and the UI shows an alert.

**Venture execution (Phase 3)**

```
approved opportunity/venture_creation ─▶ blueprint vN ─▶ product deliverables (11) ─▶ implementation package
   (eligibility gate)                       │                                          (artifacts, tasks, static checks)
                                            └▶ operations documents (7)                       │
                                                                     launch assessment ◀──────┘
                                    (documents ≤ "unverified"; attestations; approved product_launch for launch-ready)
```
**Execution infrastructure (Phase 3.5)**

```
web request ──▶ agent_jobs (dispatch=worker) + build_runs (queued)        [never executes code]
worker process ──claim (FOR UPDATE SKIP LOCKED, lease)──▶ decideExecution ──▶ execution_decisions + audit
      │ allowed                                                     │ refused → failed / released
      ▼
 handler ──▶ workspace (runs/<uuid>, 0700) ──▶ sandbox provider (namespace: netns/mountns/pidns, uid, no caps, rlimits)
      │ heartbeat renews lease; cancel/lease loss aborts      ▼
      └──▶ fenced finish ──▶ job_attempts, build_runs (exit codes, tests), quality_evaluations (pending_review)
```
**Intelligence engine (Phase 4)**

```
person ──▶ research_runs (queued, idempotency key) + 3 agent_jobs (research_collect → _synthesize → _assess, dispatch=worker)
worker ── decideExecution(research_step) ──▶ collect: search → retrieve (simulated | internal evidence | listed URLs: robots, limits)
                                             → extract → analyze → validate ──▶ research_sources, research_findings (claim/assumption/hypothesis)
        ──▶ synthesize (REAL findings only) ──▶ research_candidates (pending_review), customer_problems, competitor_profiles + observations
        ──▶ assess ──▶ decision_recommendations (pending_review, explained) ──▶ person: accept/reject (consequential ⇒ approved approval)
person ──▶ promote finding ⇒ opportunity_evidence (unverified_claim) · accept candidate ⇒ opportunity (first stage)
```
Simulated findings are stored and shown with a badge, but are never promoted, never produce candidates and never feed a recommendation.

Each step is a rule-based `agent_runs` row ($0) and, when run as a pipeline, an `agent_jobs` row with dependencies, retries, optional approval and an append-only event history. Generating does not compile, run or deploy anything; the scaffold's tests run only in a worker's sandbox (above), and other external test results are recorded by people.

**Agent mission (Stage A)**
1. A person queues a root mission at `/agents/missions` (agent, objective, subject, granted tools, tool-call budget) → `agent_missions` row + `agent_mission` job.
2. The worker claims the job; `decideExecution` records an `agent_mission` decision (actor still a member with `agent.run`).
3. `runMission` (start): objective → context → history → tools → permission → plan → execute. Tool calls are scoped reads/drafts; delegations create child missions (narrower grants, DB-guarded) with their own jobs, and the parent waits (`awaiting_children`).
4. Each child runs the same contract. The last one to finish queues `agent_resume` for the parent.
5. Resume: evaluate criteria → evidence → records (result, follow-up `agent_tasks`) → report → follow-ups → escalate (conflicts, unmet criteria, refusals go to a person). Every step is in `agent_mission_steps`.

## Rendering

Every authenticated page is dynamic. `cacheComponents` is off. Pages read cookies before configuration, so nothing user-specific is ever prerendered. Data is fetched in Server Components straight from services, so the browser receives no database credentials or service keys.

## Testing strategy

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | research stages (robots, SSRF guards, local HTTP retriever, extraction, stances, validator, dedupe, synthesis, 12 steps), decision rules, portfolio nulls, lesson scoping, GTM domain (segmentation, ICP drafts, strategy validation, channel scoring, commissions, revenue models, unit economics, missing inputs, scenarios, growth planning, approval requirements, portfolio), intelligence domain (evaluation, evidence, validation, discovery, research output validation), scoring engine, pre-flight rules, permissions, rate limiter, formatting, deployment config checks, migration scanner, TS ↔ SQL vocabulary sync |
| Integration | Vitest + in-memory PGlite | research runs on the worker (simulated, internal, listed URLs against a local server; retry, dead letter, cancel, idempotency), provenance and DB guards, competitors, problems, recommendation approval gate, lessons, portfolio; GTM plans, channel/partner/growth approval guards (service and DB), rule-based GTM agents, portfolio, isolation; real migrations and RLS: tenancy isolation, role enforcement, approval gate, append-only logs, Data-API threat model (direct SQL as `authenticated`), AI controls, funding guards, export/import, evaluations and experiment approval guards |
| E2E | Playwright | core workflow, AI controls and funding, GTM, venture execution, intelligence engine, against a throwaway PGlite, or real Postgres via `E2E_DATABASE_URL` |
| Python | pytest | agent-runtime scaffold, market research live path (offline, fake provider and sources) |
