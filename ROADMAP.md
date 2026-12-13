# VentureOS — Roadmap

Phase 1 (this build) delivered the operating platform: data model, security, workflows and UI. Later phases add real intelligence and automation **behind the human approval gate**.

## Next five tasks (highest value first)

1. **Connect and verify Supabase.**
   - Create a project.
   - Set `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - Run `npm run db:migrate`.
   - Verify sign-up (the `auth.users` → `public.users` trigger), RLS and the session refresh in `proxy.ts` against the live project.
   - Add a CI job that runs the integration suite against a Supabase branch database.
2. **Implement the first real agent (Market Research)** in `services/agent-runtime` with LangGraph:
   - provider calls through the `ModelProvider` interface
   - Langfuse tracing
   - results written back as `unverified_claim` evidence with source URLs, never as verified facts
   - cost reporting via `POST /api/v1/agent-runs`

   This needs authorized API keys and a budget decision from the owner.
3. **Model pricing and budget enforcement in the runtime.** Before each live call:
   - pre-check the spending limits
   - refuse the call when a hard limit is reached
   - route approval-required actions through `approvals`
4. **Production hardening:**
   - a shared rate-limit store (e.g. Redis)
   - a Content-Security-Policy with nonces
   - password reset and MFA through Supabase Auth
   - audit log export to WORM storage
   - structured logging and error monitoring
5. **CI pipeline:**
   - typecheck, lint, unit and integration tests, e2e and pytest on every push
   - a migration-drift check against Supabase
   - dependency and secret scanning

## Phase 2: Research automation
- Problem Detection agent: monitors approved public sources (communities, reviews) and **proposes** opportunities into the Inbox. A human triages them.
- Competitor Intelligence agent: captures pricing pages with snapshots and source URLs.
- Scoring agent: drafts scores and rationale **for human review**. It never finalizes them.
- n8n workflows for scheduled runs and notifications, using `agent_tasks` as the queue.
- File uploads for documents (Supabase Storage with RLS).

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
