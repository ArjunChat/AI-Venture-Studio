# VentureOS

An operating system for an AI-native venture studio. VentureOS takes a business opportunity from first capture, through research, evidence, scoring and a **human approval gate**, into a venture portfolio. It also keeps a registry of AI agents, their execution history, costs against a budget, and an append-only audit trail.

> **Stage D (opportunity intelligence):** each discovery candidate is assessed on the background worker from published public statistics (Census, USAspending, Federal Register, SEC) with full provenance: bottom-up sizing that leaves unknowns blank, demand scored on evidence tiers (complaints kept apart from buying intent), the competitive landscape, a 14-dimension commercial score by business type, six priority tiers with reasons, validation plans that need approval, and outcome feedback that changes ranking weights only when an admin applies a backtested calibration. $0, no model call. See [ADR-018](docs/decisions/018-opportunity-intelligence-and-validation.md).

> **Stage E (validation and selection):** candidates are validated with first-hand evidence (interviews, commercial evidence on a ladder from interest to revenue, approved experiments) and compared on 17 criteria. Pilots are recommended only when six evidence gates are met, and "none ready" is a valid answer. Seven validation specialists work on the existing agent runtime. $0, no model call, no outreach. See [ADR-019](docs/decisions/019-opportunity-validation-and-venture-selection.md).
>
> **Stage B (AI intelligence):** one AI gateway is the only path to a model, with OpenAI-compatible and Anthropic adapters, routing by task and capability with fallbacks, schema-validated output, timeouts, retries that each pass the budget pre-flight again, usage limits, and an invocation ledger that keeps unknown costs unknown. Missions can opt into model reasoning: model claims are grounded against evidence, scored on nine quality dimensions and wait for **human review**. The paid AI budget stays **$0**, so only a $0-priced local model can run; no paid API was called. Web discovery connectors are prepared but not implemented. See [ADR-016](docs/decisions/016-ai-gateway-and-model-reasoning.md) and `/ai` in the app.
>
> **Phase 3 (venture execution):** an approved venture gets a 16-section blueprint (missing sections stay missing), 11 product deliverables, a structured implementation package with static checks and tasks (no code is compiled or deployed), 7 operating documents, a launch readiness checklist that documents alone cannot complete, an agent job pipeline with retries and approval gates, and a portfolio execution dashboard that allocates nothing. All rule-based at $0. See [ADR-012](docs/decisions/012-venture-execution-rule-based-and-gated.md).
>
> **Phase 1.5 (cloud & capital efficiency):** AI spending controls with a **$0 paid-AI default**, a pre-flight check and emergency stop; a Funding Intelligence module that is honest about eligibility for an **unincorporated** studio; Supabase hardening, a safe PGlite→Postgres migration path and Vercel readiness. Nothing is deployed and nothing is purchased. See [DEPLOYMENT.md](DEPLOYMENT.md), [COST_STRATEGY.md](COST_STRATEGY.md) and [FUNDING_INTELLIGENCE_PLAN.md](FUNDING_INTELLIGENCE_PLAN.md).
>
> **Phase 1 status:** the core platform is functional end-to-end on a real Postgres database (embedded PGlite locally) with row-level security. **No AI agent performs autonomous work yet.** Agents are registered and can be *dry-run* to test the plumbing; live execution is blocked until an agent is implemented and a model provider is configured. See [BUILD_PROGRESS.md](BUILD_PROGRESS.md).

## Quick start

Requirements: Node.js 20+ (tested on 22) and npm. Python 3.11+ is only needed for the optional agent-runtime scaffold.

```bash
npm install
npm run dev            # http://localhost:3000
```

There is nothing to configure. On first request the app creates an embedded Postgres database (PGlite) in `.data/pglite` and applies the migrations. Open the app, choose **Create account**, and name your studio. You become its **owner**, and the organization is seeded with:
- the 12-dimension scoring framework
- 8 registered (unimplemented) agents
- a $1,000/month organization spending limit with an 80% alert (a tracking limit, not an AI authorization)
- AI execution controls at safe defaults: **paid AI budget $0**, approval required for any paid call

### Production build (local)

```bash
npm run build
SESSION_SECRET=$(openssl rand -hex 32) npm start
```

`SESSION_SECRET` is mandatory in production when using local auth.

### Tests

```bash
npm run typecheck        # TypeScript
npm run lint             # ESLint
npm test                 # unit + integration (Vitest, in-memory Postgres)
npm run test:e2e         # Playwright golden path (starts its own dev server + throwaway DB)
npm run test:python      # agent-runtime scaffold (pytest)
```

For `test:e2e`, Playwright's Chromium must be installed (`npx playwright install chromium`), or set `PW_CHROMIUM_PATH` to an existing Chromium binary.

### Windows (PowerShell)

The same npm scripts work in PowerShell. Only the environment-variable syntax differs. These steps were written for Windows but not run on it here (this repository is tested on Linux).

```powershell
npm install
npm run dev                                   # http://localhost:3000

# Background worker (research runs, agent missions), in a second terminal:
npm run worker

# Production build with a fresh session secret:
npm run build
$env:SESSION_SECRET = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Max 256) })
npm start

# Tests
npm run typecheck; npm run lint; npm test
npx playwright install chromium; npm run test:e2e
py -m pytest -q services/agent-runtime        # instead of npm run test:python (which calls python3)

# Optional, free: a local OpenAI-compatible model server for model reasoning.
# Then add the model in the app (AI Intelligence), price it at $0 in Finance,
# enable it, and enable the agent with per-run approval off.
# $env:OPENAI_COMPATIBLE_BASE_URL = "http://localhost:11434/v1"
# Remove-Item Env:OPENAI_COMPATIBLE_BASE_URL   # turn it off again

# Remote Postgres / Supabase migrations: preview first, apply only with your approval
$env:DATABASE_URL = "<your connection string>"
npm run db:status
npm run db:migrate                            # dry run: lists what would be applied
# npm run db:migrate -- --yes                 # applies (only after you approve)
```

#### Opportunity validation and venture selection (Stage E)

`/validation` takes ranked candidates through customer validation:
- an ICP that separates facts from assumptions, untested hypotheses, 19 non-leading interview questions and structured capture;
- payment evidence kept on a ladder from interest to revenue;
- competition in seven categories, with no invented prices;
- ten experiment types, prepared at $0 behind approval gates;
- a 17-criterion comparison with a shortlist of three and one pilot recommendation, or "none ready".

Public discussion never counts as validation. Nothing contacts anyone, publishes, spends or signs. See [ADR-019](docs/decisions/019-opportunity-validation-and-venture-selection.md).

```powershell
# Real discovery -> assessment -> evidence review -> validation plan -> experiments -> comparison (in memory, $0):
npm run validation:demo -- "prior authorization" "invoice reconciliation"
# Add clearly labelled SIMULATED interviews and LOIs to show the pilot path, and keep the database to view it:
npm run validation:demo -- --simulate --data-dir .data/validation-demo "prior authorization"
$env:PGLITE_DATA_DIR = ".data/validation-demo"; npm run dev   # log in as the printed demo user
```

#### Opportunity assessment (Stage D)

After discovery, the worker assesses each candidate from free published data (Census County Business Patterns, USAspending, Federal Register, SEC EDGAR) and the sourced evidence. It answers ten questions (who has the problem, how serious, how many customers, current spend, incumbents, gaps, distribution, realistic revenue, cost to build and run, evidence needed), each with its basis and sources; unknowns stay blank. Candidates are ranked into six tiers on `/discovery`. Validation plans are drafts that need approval. See [ADR-018](docs/decisions/018-opportunity-intelligence-and-validation.md).

#### Continuous discovery (Stage C)

Discovery cycles run only in the background worker, which needs a shared Postgres. On Windows, install PostgreSQL (free) and create a database first; nothing here uses Supabase.

```powershell
# One real cycle against free public APIs, in memory (no database needed, $0):
npm run discovery:demo
npm run discovery:demo -- "prior authorization" "invoice reconciliation"

# Continuous operation with a local Postgres (two terminals):
$env:DATABASE_URL = "postgres://postgres:<password>@localhost:5432/ventureos"
npm run db:migrate -- --yes                   # local database only
npm run dev                                   # terminal 1: open /discovery, enable retrieval, add sources
$env:DATABASE_URL = "postgres://postgres:<password>@localhost:5432/ventureos"
npm run worker                                # terminal 2: discovery runs only while this is running
```

Without a running worker the Discovery Command Center says "NOT being monitored".

The code sandbox needs Linux namespaces. On Windows (and macOS) sandbox builds are refused with a recorded reason, while research runs and agent missions still run on the worker. Run the worker under WSL 2 or on a Linux host to get sandboxed builds.

## Configuration

Everything is optional; see [.env.example](.env.example) (placeholders only). Copy it to `.env.local`.

| Mode | How to enable | Notes |
|---|---|---|
| Embedded DB (default) | nothing | PGlite in `.data/pglite`; same migrations and RLS as Supabase |
| External Postgres / Supabase | `DATABASE_URL` (Supabase: transaction pooler, port 6543) | `npm run db:migrate` previews; `-- --yes` applies; never applied on boot. Tested on PostgreSQL 16 |
| Supabase Auth | `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (legacy `…_ANON_KEY` accepted) + `DATABASE_URL` | Project reachable and Auth settings checked live (`npm run supabase:check`). The schema is not applied yet; see [DEPLOYMENT.md](DEPLOYMENT.md) |
| Sign-up restrictions | `SIGNUPS_DISABLED=true` or `SIGNUP_ALLOWED_EMAILS` | close public sign-up once your team exists |
| Vercel | `DATABASE_URL` required | PGlite cannot run on Vercel; the app refuses to start without it |
| Local auth (default) | `SESSION_SECRET` in production | scrypt passwords, signed HttpOnly cookie |
| Model providers | `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, … | Phase 1 only *detects* them; no API calls are made |

**Back up / move local data:** `npm run data:export -- --org <slug>` writes a JSON export to `.data/exports/`; `npm run data:import` loads it into another Postgres (dry run unless `--yes`). See [DEPLOYMENT.md](DEPLOYMENT.md).

**Reset the local database:** stop the server, then delete `.data/pglite` (this destroys local data; export first).

## What's in the box

| Section | What it does |
|---|---|
| Overview | Command center built only from stored data: pipeline, approvals, budget, agent activity |
| Discovery Command Center | Scheduled public-source connectors (Federal Register, SEC EDGAR, USAspending, GitHub issues, Hacker News, Stack Exchange, CFPB), cycle history, source health, problem clusters, evidence with provenance, candidates and their approval-gated decisions |
| Opportunity Pipeline | Board and table views, filters, a full workspace per opportunity (notes, assumptions, competitors, evidence, research, scoring, activity) |
| Research Workspace | Research documents linked to opportunities |
| Evidence Library | Evidence classified as **verified fact / unverified claim / assumption / hypothesis**; verified facts require a source URL and record the verifier |
| Opportunity Scoring | Configurable weighted framework, comparison matrix, evidence-gap analysis; every score shows "not proof of validation" |
| Human Approvals | Request → decide (approve / reject / request changes) with immutable history; the DB blocks approval stages without an approved request |
| Venture Portfolio | Ventures created only from approved opportunities; unreported metrics show "Not reported", never zero; optional applicant legal entity per venture |
| Funding Intelligence | Non-dilutive programs from official sources; eligibility per venture and *actual* applicant (verified / potential / requires confirmation / ineligible); the DB blocks unverified "verified" claims and submissions without approval |
| Agent Command Center | Agent registry, configuration, tasks, dry runs; per-run cost estimate and pre-flight decision; live runs are queued (or sent for approval) only after pre-flight |
| Agent Execution History | Every run with its event log, output and linked costs |
| Finance & Cost Monitoring | Monthly budget, threshold alerts, cost events by provider / category / agent / venture, model pricing, **AI execution controls** (paid budget, approval threshold, daily/tokens caps, emergency stop) |
| Activity & Audit Logs | Append-only, filterable, with field-level diffs |
| Settings | Organization, members and roles, profile, integration status |

There is also a versioned REST API at `/api/v1` ([API_DOCUMENTATION.md](API_DOCUMENTATION.md)) and a Python agent-runtime scaffold in [services/agent-runtime](services/agent-runtime).

## Documentation

- [DEPLOYMENT.md](DEPLOYMENT.md): Supabase + Vercel setup, credentials, data migration
- [COST_STRATEGY.md](COST_STRATEGY.md): $0–$50/month plan and AI spending controls
- [FUNDING_INTELLIGENCE_PLAN.md](FUNDING_INTELLIGENCE_PLAN.md): funding module and strategy
- [ARCHITECTURE.md](ARCHITECTURE.md): system design and request lifecycle
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md): tables, constraints, RLS, guards
- [SECURITY.md](SECURITY.md): threat model and controls
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md): REST API
- [ROADMAP.md](ROADMAP.md): what comes next
- [BUILD_PROGRESS.md](BUILD_PROGRESS.md): build log and current status
- [docs/decisions](docs/decisions): architecture decision records

## Project layout

```
src/app/(auth)        login / signup
src/app/(app)         the application sections
src/app/api/v1        REST API
src/components        UI kit, shell, forms
src/lib/db            database adapters (PGlite / postgres.js), migrations runner
src/lib/auth          sessions, API tokens, permissions
src/lib/services      domain services (all DB access goes through these)
src/lib/domain        vocabularies and the scoring engine
supabase/migrations   SQL schema + RLS (source of truth)
db/local              local-only Supabase compatibility shim
services/agent-runtime  Python agent runtime scaffold
scripts/              db:migrate / db:status, data:export / data:import
tests/                unit, integration, e2e
games/the-last-frontier  a separate browser game with its own package.json (see its README)
```
