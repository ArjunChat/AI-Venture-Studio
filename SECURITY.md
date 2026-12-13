# VentureOS — Security

## Principles

- **Defence in depth.** The UI hides what you may not do, services check roles, and Postgres enforces the same rules with RLS and triggers. The database is the final authority.
- **Least privilege.** Every user request runs as the Postgres role `authenticated`, carrying that user's claims. The service-role path is used only for authentication, migrations and health checks.
- **Secrets stay server-side.** No API key, database URL or service key is ever sent to the browser. The only `NEXT_PUBLIC_*` values are the Supabase URL and anon key, which are public by design. **The Supabase service-role key is not used anywhere.**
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

Roles: **viewer** (read only) < **analyst** (research, scoring, approval requests, dry runs) < **admin** (decisions, ventures, agents, budgets, costs, scoring framework, settings) < **owner** (members and roles). The map is in `src/lib/auth/permissions.ts`, and unit tests check it.

## Authentication

**Local mode (default)**
- Passwords are hashed with scrypt (N=16384, r=8, p=1, 16-byte salt) and compared in constant time. Unknown emails are checked against a dummy hash so response timing does not reveal which accounts exist.
- Sessions are HS256 JWTs (issuer `ventureos`, audience `ventureos-web`, 7-day expiry) stored in an `HttpOnly`, `SameSite=Lax` cookie, which is `Secure` in production.
- API tokens use a separate audience (`ventureos-api`) with a 1-hour expiry, so a session token cannot be replayed as an API token or the other way round.
- `SESSION_SECRET` is required in production. In development, a random secret is generated once in `.data/session-secret` (git-ignored, mode 600).

**Supabase mode** uses `@supabase/ssr`. The session is refreshed in `proxy.ts` and verified with `auth.getUser()` on the server. A trigger mirrors `auth.users` into `public.users`.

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
  - Live execution is refused with explicit blockers.

## Secrets handling checklist

- `.env*` is git-ignored except `.env.example`, which contains placeholders only.
- `.data/` (local DB, dev session secret) is git-ignored.
- Integration records store **status only**; credentials are never stored in the database.
- Logs never include passwords, tokens or keys. Member-creation flows never echo the password back.

## Known limitations

- Rate limiting is in-memory and per process.
- Supabase mode has **not been verified against a live project**; no credentials were available. Review `proxy.ts` and RLS against your project before going live.
- No MFA, password-reset email, or account lockout beyond rate limiting. Local mode cannot send email by design.
- No Content-Security-Policy yet. Adding one requires nonce support for Next.js inline scripts.
- Audit logs are append-only for application roles. A database superuser can still alter them, so ship them to external WORM storage for tamper evidence.

## Reporting

This is a private project. Report issues to the repository owner directly, not in public issues.
