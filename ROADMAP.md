# VentureOS — Roadmap

Phase 1 (this build) delivered the operating platform: data model, security, workflows and UI. Later phases add real intelligence and automation **behind the human approval gate**.

Phase 1.5 added cost controls ($0 paid AI by default), Funding Intelligence for an unincorporated studio, and a tested Supabase/Vercel path. Nothing has been deployed or purchased.

## Next five tasks (highest value first)

1. **Connect and verify Supabase (owner action first).** Follow [DEPLOYMENT.md](DEPLOYMENT.md):
   - create a free project;
   - put `DATABASE_URL` / `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`;
   - run `npm run db:migrate` (dry run), then `npm run db:migrate -- --yes`.

   Then verify sign-up, RLS and the `proxy.ts` session refresh live, and disable the Data API's `public` schema. Optionally import local data (`data:export` / `data:import`).
2. **Enter real funding programs.** Add candidate non-dilutive programs from their official sources and assess them honestly for the actual applicant (see [FUNDING_INTELLIGENCE_PLAN.md](FUNDING_INTELLIGENCE_PLAN.md)). Prioritize credits, competitions, non-equity programs and paid pilots while unincorporated.
3. **Implement the first real agent (Market Research)** in `services/agent-runtime`:
   - calls `client.preflight()` + `require_allowed()` before every model call;
   - uses a local/OpenAI-compatible or small model first;
   - writes findings as `unverified_claim` evidence with sources;
   - reports cost via `POST /api/v1/agent-runs`.

   Requires the owner to authorize a provider, enter its pricing, and raise the paid AI budget above $0 (or use a $0-priced local model).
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
- Problem Detection agent: monitors approved public sources (communities, reviews) and **proposes** opportunities into the Inbox. A human triages them.
- Competitor Intelligence agent: captures pricing pages with snapshots and source URLs.
- Scoring agent: drafts scores and rationale **for human review**. It never finalizes them.
- n8n workflows for scheduled runs and notifications, using `agent_tasks` as the queue.
- File uploads for documents (Supabase Storage with RLS).
- Funding research agent: proposes programs as **unverified** leads with source links; never marks anything verified; runs within the AI spending controls.

## Phase 3: Venture building
- Product Strategy and GTM agents for approved ventures.
- Venture KPI ingestion from connected tools: read-only, with metrics marked by source and date.
- Portfolio reporting and investment-committee packs.

## Phase 4: Studio operations
- Multi-studio administration, SSO, granular permissions.
- Finance integrations (read-only accounting sync).
- External commitments (spending, contracts, funding applications) stay **human-executed**. VentureOS records the decision and evidence trail only, unless the owner explicitly authorizes otherwise in a future phase.

## Explicitly out of scope until authorized
Payments, contract signing, company formation, sending email or marketing, contacting prospects, binding funding applications, and any irreversible external action.
