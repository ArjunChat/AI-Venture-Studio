# VentureOS — Security

## Principles

- **Defence in depth.** The UI hides what you may not do, services check roles, and Postgres enforces the same rules with RLS and triggers. The database is the final authority.
- **Least privilege.** Every user request runs as the Postgres role `authenticated`, carrying that user's claims. The service-role path is used only for authentication, migrations and health checks.
- **Secrets stay server-side.** No API key, database URL or service key is ever sent to the browser. The only `NEXT_PUBLIC_*` values are the Supabase URL and anon key, which are public by design. **The Supabase service-role key is not used anywhere.**
- **Spend nothing by default.** The paid AI budget is $0 until an owner raises it; every live model call needs a pre-flight decision, and paid calls need human approval (see [COST_STRATEGY.md](COST_STRATEGY.md)).
- **No irreversible external actions.** Phase 1 has no payment, contract-signing, company-formation, email-sending or other external execution capability. Approvals record decisions only. Model providers are detected but never called.

## Tenancy and authorization

| Control | Where |
|---|---|
| Every tenant row has `organization_id NOT NULL` | schema |
| Composite foreign keys `(id, organization_id)` | a child row cannot reference another tenant's parent, even through a bug |
| RLS on every table: members read, analyst+ writes research, admin+ writes configuration, owner manages members | `20261212000200_security_rls.sql` |
| Role helpers are `SECURITY DEFINER` with `search_path = ''` and live in the non-exposed `app` schema | migration 0200 |
| The last owner cannot be removed or demoted | trigger `protect_last_owner` |
| Only admins/owners decide approvals, only pending requests can be decided, decision fields cannot be forged, self-approval is configurable | triggers `guard_approval_decision`, `guard_approval_insert` |
| `approved` / `venture_creation` stages require an approved approval | trigger `guard_opportunity_stage` |
| `audit_logs` and `approval_history` are append-only (UPDATE/DELETE raise) | trigger `forbid_mutation` + no update/delete policies |
| Audit rows are written in the same transaction as the change | `services/base.ts#audit` |
| **Data API threat model** (Phase 1.5): `anon` has no table privileges; `authenticated` cannot TRUNCATE, REFERENCE or TRIGGER; `audit_logs`/`approval_history` reject TRUNCATE; approvals can only be created *pending* and on the requester's own behalf; evidence, entity, program-source and eligibility verifiers must be the signed-in user | `20261213000100_supabase_hardening.sql`, `…000300_entities_funding.sql`; tested by issuing raw SQL as `authenticated` |
| **AI execution policy**: only owners can raise budgets/caps, relax approval, or release the emergency stop (admins can only tighten / engage) | trigger `guard_ai_policy_change` + service check |
| **Funding**: "verified eligible" requires verified source + verified applicant + basis; "submitted externally"/"awarded" require an approved `funding_application` approval | trigger `guard_funding_assessment` |
| Every new table explicitly revokes the default Supabase grants and enables RLS | each Phase 1.5 migration |

Roles: **viewer** (read only) < **analyst** (research, scoring, approval requests, dry runs) < **admin** (decisions, ventures, agents, budgets, costs, scoring framework, settings) < **owner** (members and roles). The map is in `src/lib/auth/permissions.ts`, and unit tests check it.

## Authentication

**Local mode (default)**
- Passwords are hashed with scrypt (N=16384, r=8, p=1, 16-byte salt) and compared in constant time. Unknown emails are checked against a dummy hash so response timing does not reveal which accounts exist.
- Sessions are HS256 JWTs (issuer `ventureos`, audience `ventureos-web`, 7-day expiry) stored in an `HttpOnly`, `SameSite=Lax` cookie, which is `Secure` in production.
- API tokens use a separate audience (`ventureos-api`) with a 1-hour expiry, so a session token cannot be replayed as an API token or the other way round.
- `SESSION_SECRET` is required in production. In development, a random secret is generated once in `.data/session-secret` (git-ignored, mode 600).

**Supabase mode** uses `@supabase/ssr`. The session is refreshed in `proxy.ts` and verified with `auth.getUser()` on the server. A trigger mirrors `auth.users` into `public.users`; sign-in also back-fills a missing profile (`ensureProfile`).
- VentureOS never creates Supabase auth users or handles their passwords. Owners add *existing* users to the workspace.
- Local password registration is refused whenever the database is Supabase, and local auth with a Supabase `DATABASE_URL` is a configuration error.
- **Sign-up control:** `SIGNUPS_DISABLED=true` or an allow-list (`SIGNUP_ALLOWED_EMAILS`). Also disable sign-ups in the Supabase dashboard once accounts exist.
- **Data API:** VentureOS connects to Postgres directly. Disable the Data API or remove `public` from its exposed schemas (see [DEPLOYMENT.md](DEPLOYMENT.md)). The schema is hardened for it anyway.
- Supabase's built-in email sender is rate-limited and meant for testing.

**Rate limits** (in-memory, per process):

| Action | Limit |
|---|---|
| Login | 10 per 15 min per IP+email |
| Signup | 5 per hour per IP |
| Token exchange | 10 per 15 min per IP |
| API | 300 per min per user |

Multi-instance deployments need a shared store; see the roadmap.

**Open redirects:** the `next` parameter accepts only same-site absolute paths.

## Web protections

- **CSRF:**
  - Server Actions are protected by Next.js's built-in Origin check.
  - API requests authenticated by cookie that are not GET must have an `Origin` whose host matches `Host`, or they get 403. This was tested with an evil origin, a missing origin and the same origin.
  - Requests authenticated by bearer token are not cookie-bound.
- **Security headers:**
  - `Content-Security-Policy` (see `src/lib/security/csp.ts`):
    - `default-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`;
    - `upgrade-insecure-requests` in production;
    - scripts allow `'unsafe-inline'`, which Next.js needs without per-request nonces, and `'unsafe-eval'` in development only.
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - a restrictive `Permissions-Policy`
- **Input validation:**
  - All input is validated with zod on the server, and the database adds CHECK constraints for lengths, enumerations and URL schemes (`^https?://`).
  - The API requires `application/json` and rejects bodies over 256 KB.
- **XSS:** React escapes output. User-provided URLs are restricted to http(s) and rendered with `rel="noopener noreferrer"`.
- **Errors:** internal errors are logged on the server and returned as generic messages. Configuration errors name the variables involved, never their values.

## Data honesty controls

These are not security controls in the classic sense, but they are integrity requirements:

- **Evidence:**
  - Evidence carries an explicit epistemic status (verified fact, unverified claim, assumption or hypothesis).
  - A verified fact requires a source URL, and the verifier and verification time are recorded.
  - Changing the source of a verified fact is refused until it is downgraded to an unverified claim, so a verification never silently carries over to a different source.
- **Metrics:**
  - Missing metrics are `NULL` and shown as "Not reported", never as zero.
  - Costs for unpriced models are recorded as unknown, not estimated.
- **Agents:**
  - Agents are seeded as `not_implemented` and disabled.
  - Live execution is refused with explicit blockers; unpriced models can never run live (cost is never guessed).
- **Funding:**
  - Programs are "verified" only against an official https source by a named person; unverified programs are shown as leads, never as available funding.
  - Eligibility uses four honest states and is assessed against the actual applicant entity, never a future structure.
  - No applications are submitted, signed or represented by the system. No tax IDs or bank details are stored.
- **Public-source discovery (Stage C):**
  - Requests go out only from the background worker, never inside a web request, and only through `PublicSourceFetcher`. Every request is logged as a `research_sources` row (URL, status, robots result, SHA-256 of the body).
  - The fetcher allows HTTPS only, to an allowlisted host per connector. It resolves DNS and refuses private, loopback and link-local addresses, which prevents SSRF. It re-checks every redirect, honours robots.txt, applies per-host rate limits and size and time caps, and sends no cookies and no credentials.
  - Its User-Agent is generic and carries no personal data.
  - Connectors whose terms forbid automated access (Reddit, review sites, job boards) are `blocked` and cannot be scheduled, by the service and by a database check.
  - Retrieved text is untrusted data:
    - Markup, emails, phone numbers and named contacts are stripped.
    - Text that reads as instructions is quarantined: kept for audit, never quoted, never passed to an agent as an instruction.
    - Simulated content is refused by a check constraint.
  - Items, signals and source health are worker-owned. End users cannot write them (RLS plus guard triggers).
  - Promoting a candidate needs an approved approval request, checked by the database guard as well as the service.
- **Opportunity assessment (Stage D):**
  - Market data requests go out only from the worker, through the same `PublicSourceFetcher` (HTTPS allowlist, SSRF guard, robots.txt, rate and size caps; ZIP entries are size-capped before inflating). Only free published datasets that need no key are used; every request is logged.
  - Statistics, assessments, tiers and bands are worker-owned: end users cannot write them (RLS, `forbid_end_user_writes`, guard triggers). Assessments are append-only versions.
  - Assumptions are written only by an analyst as themselves and are labelled as assumptions in every output. Outcomes are admin-only, recorded as the signed-in user, and immutable.
  - Ranking weights change only when an admin applies a stored, backtested calibration; transitions and authorship are enforced by the database.
  - Validation plans (interviews, landing page, waitlist, pricing) are drafts marked as needing approval; nothing contacts anyone. The emergency stop refuses new assessments.

- **Opportunity validation (Stage E):**
  - Public discussion can never mark a problem as validated: the evidence register keeps it a hypothesis until a person records interviews, and copies of one source count once.
  - Interviews, commercial evidence and experiment results are written only by signed-in people (the worker is refused by guard triggers) and are append-only or frozen once recorded.
  - Customer-identifying details are stored separately in `interview_contacts`: admin-only by RLS, require recorded consent, every read is audited without the details, and they can be deleted. Agents and their tools never read them.
  - Commitments (LOI, agreement, deposit, revenue) need an admin and a document reference; money counts only once verified. Nothing is invoiced or charged.
  - Experiments cannot be marked running or completed without an approved approval of the matching type (external communication, publishing, spending, commercial commitment, personal data); an approval of type "other" does not count.
  - A pilot is recommended only when six evidence gates are met and selected only by an admin accepting a stored run (DB trigger). Selection never creates a venture.
  - Selection weights change only when a settings manager applies a backtested proposal (≥ 12 outcomes); agents cannot change them.

- **Venture execution (Phase 3):**
  - Execution needs an approved opportunity/venture-creation approval; launch-ready needs an approved `product_launch` approval (DB trigger).
  - Generated artifacts are stored only if their path is safe (relative, no `..`, text extensions, DB CHECK) and the secret scanner finds nothing (`scan_status = 'clean'` only). `.env.example` contains variable names only. Downloads are `text/plain` attachments with `nosniff`.
  - No code is compiled, executed or deployed. Static checks are labelled static; executed test results are recorded by a named person with a link.
  - Documents alone never complete a launch item; attestations are in the attester's own name (admin+); blocked items cannot be attested away.
  - Blueprints, artifacts, check runs, attestations, assessments and job events are append-only; deliverable content is immutable.
  - `live_model` jobs are refused at pre-flight and can never enter `running` (DB trigger). Every venture's records are scoped by composite `(venture_id, organization_id)` keys and RLS.

- **Execution infrastructure (Phase 3.5, ADR-013):**
  - Untrusted generated code never runs in the web server. It runs only in a worker's sandbox, which has:
    - new network, mount and PID namespaces, with no network;
    - a random unprivileged uid, no capabilities and no-new-privs;
    - rlimits on memory, CPU, processes and file size, plus a timeout that kills the process group;
    - an environment built from scratch, so no secrets reach it;
    - only the run's own workspace mounted;
    - capped output that is scanned for secrets.
  - Commands come from an allow-list, never from generated content.
  - Every execution first gets an enforcement decision (permissions, org/venture boundaries, budget, limits, approval, sandbox), recorded in `execution_decisions` and the audit log.
  - Claims use `FOR UPDATE SKIP LOCKED`, and finishes are fenced on the lease holder.
  - Environment variables are names only.
  - Quality evaluations need a signed-in human reviewer; a model can never mark its own claims verified.
  - Worker registrations are invisible to end users (RLS with no policy).

- **Intelligence engine (Phase 4, ADR-014):**
  - Simulated research is labelled in the UI and the database: `simulated = true` only for the reserved `.invalid` host (CHECK). Simulated findings cannot be promoted, create candidates, or influence recommendations.
  - Research never produces a verified fact: findings are claim, assumption or hypothesis, at low or medium confidence; a claim needs a source URL (CHECK). Promoting creates `unverified_claim` evidence. The validator drops findings whose source was not retrieved in the run.
  - Web retrieval is off by default. When an admin enables it, only URLs a person listed are fetched. The retriever:
    - honours robots.txt (a disallowed or unchecked robots.txt means the page is not fetched);
    - waits at least 2 s between requests to the same host;
    - applies a 10 s timeout, a 1 MB cap, HTML/plain-text only and at most 3 redirects;
    - refuses private, loopback, link-local and reserved addresses after DNS resolution and on every redirect (SSRF);
    - sends no cookies or credentials.
  - No search API, model or paid service is called; they are listed as not configured.
  - Research runs only on the worker, with an enforcement decision (`research_step`). Retries, cancellation and idempotency come from the job queue.
  - Recommendations execute nothing. Only an admin, as themselves, accepts or rejects one. Advance, build MVP, pivot and abandon also need an approved approval for the same subject (service and DB trigger).
  - Validation of problems and lessons is recorded as the signed-in user (trigger). A lesson can be general only once validated with at least 2 cases (CHECK).

- **Agent operating system (Stage A, ADR-015):**
  - Agents never act outside VentureOS. Sending email, paying, deploying and advertising are registered as `external` tools with no implementation: the service refuses to grant them (422) and the runtime escalates any plan that needs one.
  - Every tool call is checked against the mission's grants, the agent's capabilities and the **current** role of the person who queued it; every job attempt first gets an enforcement decision (`agent_mission`, needs `agent.run`).
  - Delegation only narrows (DB trigger): subset of the parent's tools, no larger budget, one level deeper (≤ 3), same subject, no agent re-receiving the same objective in its chain; children count against a CHECKed child budget.
  - The AI budget of every mission is CHECKed to $0; rule-based missions make no model call (model reasoning: see Stage B).
  - People queue root missions and may cancel them; plans, results, steps, children and follow-ups are written only by the worker. The step trace and agent configuration versions are append-only.
  - Conflicting delegated results, unmet completion criteria, refused permissions and budget overruns are escalated to a person, never resolved silently. Follow-ups become pending `agent_tasks` for people.

- **AI intelligence (Stage B, ADR-016):**
  - The AI gateway is the only path to a model; it runs only on the worker. Every attempt — retries and fallbacks included — locks the organization, passes the existing pre-flight (emergency stop, agent enabled and not approval-gated, caps, known price, paid budget, hard limits), the usage limits and the mission budget, counting in-flight reservations at worst case, before the provider is called.
  - The paid budget stays $0 by default and the mission budget is CHECKed to $0: only a $0-priced model can run. Unpriced models are refused; a call whose usage is not reported is recorded as `unknown` cost, never $0.
  - Adapters never retry on their own (SDK retries off); timeouts abort the request.
  - Provider keys are read from the server environment only. No API, page or log returns them (the overview shows configured yes/no and the endpoint host); no browser bundle references them. Prompts are not stored, only a hash.
  - Records sent to a model are fenced as data and the system prompt forbids following instructions inside them. Model tool calls are validated against the tools offered; plans are checked by the same permission checks as rule-based plans, and refused plans fall back to rule-based ones.
  - Model claims are grounded: unsupported "evidence-backed" claims are downgraded, simulated data never counts as a citation, market sizes, interviews and validation results without evidence are flagged.
  - AI never certifies its own work: evaluations start `pending_review` (DB trigger) and only an admin, as themselves, accepts or rejects them, once, with audit. The invocation ledger is server-written and immutable.

## Secrets handling checklist

- `.env*` is git-ignored except `.env.example`, which contains placeholders only.
- `.data/` (local DB, dev session secret, data exports) is git-ignored. Exports are written with mode 600 and contain no password hashes or credentials.
- Migration and transfer scripts print only `host:port/db`, never the connection string or password.
- Integration records store **status only**; credentials are never stored in the database.
- Logs never include passwords, tokens or keys. Member-creation flows never echo the password back.
- **Supabase keys:**
  - The app uses only the **publishable** (or legacy anon) key, which is browser-safe and subject to RLS.
  - If a `sb_secret_…` or `service_role` key is placed in a `NEXT_PUBLIC_…` variable, the server **refuses to start**, the proxy ignores it, and `npm run supabase:check` reports a FAIL. Unit-tested with fake keys.
  - The secret key is never read by any code path.
- **Project mismatch:** a `DATABASE_URL` from a different Supabase project than `NEXT_PUBLIC_SUPABASE_URL` is refused at startup.
- **No passwords on command lines:** CLI scripts read `.env.local` themselves, so the database password never has to be typed where shell history would record it.
- **Email links:** `/auth/callback` only redirects to same-site relative paths (open-redirect safe; tested).

## Known limitations

- Rate limiting is in-memory and per process; on Vercel each instance counts separately.
  - Supabase Auth applies its own per-project limits to sign-in, sign-up and email sending as a second layer.
  - A shared limiter would need a store such as Redis or a database table; deferred.
- **Supabase project, partly verified live (2026-12-13).**
  - Verified over HTTPS: Auth settings, signing keys, and that an anonymous caller gets no rows from any table.
  - **Not verified live:** the schema, RLS behaviour and sign-in flow inside the real project. This sandbox cannot open Postgres connections and the schema is not applied yet.
  - The same SQL, applied as the one-file bundle, was verified on PostgreSQL 16 with Supabase-like roles, together with the full test suite, including `tests/integration/security-checklist.test.ts`.
  - After applying the schema, run `npm run supabase:check`.
- The pre-flight check governs the agent runtime by contract: a runtime with its own provider keys could ignore it. Keep provider keys only in the runtime you control, and use provider-side spend limits as a second line.
- No MFA, password-reset email, or account lockout beyond rate limiting. Local mode cannot send email by design.
- The CSP still allows inline scripts (`'unsafe-inline'`). A nonce-based policy needs per-request rendering of the nonce through `proxy.ts`; it is a follow-up.
- The namespace sandbox is kernel-namespace isolation, not a VM. A kernel exploit could escape it. Run the worker on a dedicated host, or use gVisor/Firecracker for stronger isolation. The Docker provider is unverified.
- Listed-URL retrieval fetches third-party pages from the worker host. A DNS answer could change between the address check and the connection (DNS rebinding); run the worker with egress rules that block private ranges as a second line.
- Audit logs are append-only for application roles. A database superuser can still alter them, so ship them to external WORM storage for tamper evidence.

## Reporting

This is a private project. Report issues to the repository owner directly, not in public issues.
