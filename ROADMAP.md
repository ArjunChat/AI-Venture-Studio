# VentureOS — Roadmap

Phase 1 (this build) delivered the operating platform: data model, security, workflows and UI. Later phases add real intelligence and automation **behind the human approval gate**.

Phase 2 added the Venture Intelligence Engine: evaluation, evidence quality, validation experiments, the discovery workflow and the Market Research Agent (rule-based now; live path built and blocked by the $0 budget).

Phase 2.1 added GTM & Revenue Intelligence: customer profiles per business model, GTM strategy and pricing, channel scoring and partner compensation drafts, deterministic revenue models and unit economics, growth experiments behind approvals, and a transparent portfolio growth view. Five GTM agents run rule-based ($0). Nothing is sent, published, bought or paid.

Phase 4 added the Intelligence Engine: provider-independent research (simulated, internal evidence, admin-enabled listed URLs with robots.txt and rate limits), findings with full provenance, a 12-step discovery workflow on the background worker, competitor profiles with facts kept separate from analysis, a customer problem database, explained recommendations behind the approval gate, portfolio intelligence without false precision, and scoped institutional learning. No search API or model is called.

Phase 1.5 added cost controls ($0 paid AI by default), Funding Intelligence for an unincorporated studio, and a tested Supabase/Vercel path. Nothing has been deployed or purchased.

## Next five tasks (highest value first)

1. **Connect and verify Supabase (owner action first).** Follow [DEPLOYMENT.md](DEPLOYMENT.md):
   - create a free project;
   - put `DATABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`;
   - run `npm run db:migrate` (dry run), then `npm run db:migrate -- --yes`. If the schema was applied with the 8 phone parts, this step still applies the Phase 2 and Phase 2.1 migrations.

   Then verify sign-up, RLS and the `proxy.ts` session refresh live, and disable the Data API's `public` schema. Optionally import local data (`data:export` / `data:import`).
2. **Enter real funding programs.** Add candidate non-dilutive programs from their official sources and assess them honestly for the actual applicant (see [FUNDING_INTELLIGENCE_PLAN.md](FUNDING_INTELLIGENCE_PLAN.md)). Prioritize credits, competitions, non-equity programs and paid pilots while unincorporated.
3. **Turn on live market research (owner authorization needed).** The Python `run_live` path exists and is tested offline: it calls `require_allowed()` before the model call, refuses to run without sources, and drops citations that were not retrieved. To use it, the owner must:
   - authorize a provider and enter its pricing (or use a $0-priced local model);
   - raise the paid AI budget above $0 if the model is paid;
   - choose a research source (search API or curated documents) and its terms.

   Findings land as `unverified_claim` evidence for human review. Until then the agent runs in its labelled rule-based mode.
4. **Production hardening:**
   - shared rate-limit store;
   - CSP with nonces;
   - password reset/MFA via Supabase Auth;
   - audit export to WORM storage;
   - error monitoring (choose free tiers).
5. **CI pipeline** (free tier):
   - typecheck, lint, unit, integration, e2e and pytest on every push;
   - the migration scanner;
   - an integration run against PostgreSQL;
   - dependency and secret scanning.

**Hosting decision (owner):** stay local ($0), or host on Vercel Pro ($20/month) + Supabase Free for commercial use. Vercel Hobby is non-commercial only. See [COST_STRATEGY.md](COST_STRATEGY.md).

## Phase 2: Research automation
Done in Phase 2 (rule-based / gated): evaluation engine, validation experiments, discovery workflow, Market Research Agent. Remaining:
- Problem Detection agent: monitors approved public sources (communities, reviews) and **proposes** opportunities into the Inbox. A human triages them.
- Competitor Intelligence agent: captures pricing pages with snapshots and source URLs.
- Scoring agent: drafts scores and rationale **for human review**. It never finalizes them.
- n8n workflows for scheduled runs and notifications, using `agent_tasks` as the queue.
- File uploads for documents (Supabase Storage with RLS).
- Funding research agent: proposes programs as **unverified** leads with source links; never marks anything verified; runs within the AI spending controls.

## Phase 2.1 follow-ups (GTM & revenue)
Done (rule-based / gated): customer intelligence, GTM strategy, channel and partner assessment, revenue models, growth experiments, portfolio growth view. Remaining:
- Source-backed customer research (reviews, communities, interview notes) feeding research-backed findings with citations — needs authorized sources and, for synthesis, a model within the AI budget.
- Commission payout tracking against recorded partner revenue (read-only until a payment integration is authorized).
- KPI history (time series) instead of the latest reported value.
- Editable portfolio dimension weights per organization.

## Phase 3 follow-ups (venture execution)
Done (rule-based / gated): venture blueprint, product development deliverables, MVP factory (structured artifacts, static checks, tasks), business operations documents, launch readiness with attestations, job orchestration, portfolio execution dashboard. Remaining:
- ~~A sandboxed build environment~~: done in Phase 3.5 (namespace sandbox, worker-run; see below).
- Live (model-backed) `AgentExecutor` implementations for the five execution agents, behind the existing pre-flight and the owner's budget approval.
- ~~A background worker for due retries~~: done in Phase 3.5 (`npm run worker`).
- Diff views between blueprint and deliverable versions; export of an implementation package as an archive.

## Phase 3.5 follow-ups (execution infrastructure)
Done: namespace sandbox (verified), allow-listed build runs, database-locked worker with leases, heartbeats, backoff, dead letters, cancellation and graceful shutdown; pre-execution enforcement decisions; per-venture workspaces with names-only env vars; observability dashboard; quality evaluations with human review. Remaining:
- **Host the worker (owner decision).** It needs a long-running Linux host with user namespaces (root or CAP_SYS_ADMIN), not Vercel. Nothing is provisioned.
- Verify the Docker provider on a host with a daemon, then enable it with `SANDBOX_DOCKER_VERIFIED=1`; or adopt gVisor/Firecracker for stronger isolation than namespaces.
- Per-organization execution limits in settings (today: 2 running jobs per org, 50 sandbox runs per day, in code).
- Worker metrics export (Prometheus/OpenTelemetry) and alerting on dead letters.
- Live model providers stay unregistered until the owner authorizes a provider and budget.

## Phase 4 follow-ups (intelligence engine)
Done: research stages behind interfaces; simulated / internal / listed-URL providers; worker-executed runs with retries, cancellation and idempotency; provenance and classification enforced in the database; competitor profiles and observations; customer problems; rule-based recommendations with the approval gate; portfolio intelligence; lessons with scope rules. Remaining:
- **Search provider (owner authorization needed).** Implement a `SearchProvider` for a chosen search API once its terms, cost and key are approved; it plugs in without schema changes. Until then discovery needs people to list URLs.
- **Model-based analysis (owner authorization and budget needed).** A `ResearchAnalyzer` backed by a model would replace the sentence-cue rules; outputs must stay claims/hypotheses and pass the same validator.
- Scheduled re-research of competitors (pricing snapshots) through the worker queue.
- Per-organization research limits in settings (today: 25 URLs and 25 sources per run, fixed retriever limits).
- Better duplicate detection (embeddings once a model is authorized; today Jaccard over stemmed terms).

## Master transformation — audit and stages (2026-12-18)
Capability classification (spec Part 1): **fully functional** — opportunity, evidence, scoring, approvals, audit, finance controls, GTM planning, venture execution records, sandboxed builds (allow-listed checks), worker queue, research on internal evidence and listed URLs, decision recommendations, agent missions (Stage A); **rule-based** — every agent, analysis and recommendation; **simulated (labelled)** — the simulated research corpus; **external-dependent** — search APIs, model providers, scheduled public-source connectors (Reddit, app stores, jobs, tenders, news…), email/outreach, payments, deployment, live Supabase; **not implemented** — continuous discovery connectors and schedules (Part 3), per-business-model decision weights (Part 5), experiment execution (Part 6, needs authorization), code generation with dependency installs (Part 8, needs an install-capable sandbox), revenue connectors (Part 9).

Stages:
- **A. Agent operating system — done** (ADR-015): one runtime, 13-step contract, tool and capability registries, permissions, budgets, narrowing delegation with loop guard, conflict escalation, follow-up tasks, versioned configs, health.
- **B. AI intelligence and model orchestration — done** (ADR-016): one gateway behind the existing pre-flight; OpenAI-compatible and Anthropic adapters; routing with fallbacks and circuit breaker; validated structured output and tool calls; usage limits; invocation ledger (unknown cost stays unknown); opt-in model planning and synthesis for missions with grounding, nine-dimension quality and human review; six agent contracts; AI Intelligence UI and API; Stage C discovery primitives.
- **C. Continuous discovery (next):** implement and test real connectors one at a time (public RSS/Atom feeds first, through the robots-aware retriever, admin-enabled), a worker schedule for `DISCOVERY_JOBS`, persistence for discovered items with provenance, then dedupe/entity resolution/clustering from `src/lib/discovery` feeding research runs. Web search stays off until a provider, its terms and a budget are approved. connector registry and worker schedules, starting with public RSS/Atom feeds through the robots-aware retriever (admin-enabled); feeds research runs and dedupe.
- **D. Decision weights per business model and a research quality score** (credibility, recency, corroboration, relevance, completeness).

## Phase 3+: Venture building
- Live (model-backed) GTM and execution agents once authorized.
- Venture KPI ingestion from connected tools: read-only, with metrics marked by source and date.
- Portfolio reporting and investment-committee packs.

## Later: Studio operations
- Multi-studio administration, SSO, granular permissions.
- Finance integrations (read-only accounting sync).
- External commitments (spending, contracts, funding applications) stay **human-executed**. VentureOS records the decision and evidence trail only, unless the owner explicitly authorizes otherwise in a future phase.

## Explicitly out of scope until authorized
Payments, contract signing, company formation, sending email or marketing, contacting prospects, binding funding applications, and any irreversible external action.
