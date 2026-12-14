# VentureOS — Deployment Guide (Supabase + Vercel)

**Status (2026-12-13).**
- **Supabase:** a Free project exists (ref `quchgksrnrysrikldsvt`). Its Auth service and keys were checked live over HTTPS.
- **Schema:** **not applied yet.** The project's `public` schema has no VentureOS tables.
- **Vercel:** **not deployed.** Nothing has been purchased or upgraded.
- **Commercial use:** read [COST_STRATEGY.md](COST_STRATEGY.md) first. Vercel **Hobby is for non-commercial use only**.

Local development needs none of this. With no `.env.local`, `npm run dev` runs on embedded PGlite (`.data/pglite`) with local accounts.

## 1. Environment variables (names only; values never go into chats, issues or commits)

| Variable | Value | Where to find it | Secret? |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://quchgksrnrysrikldsvt.supabase.co` | **Project Settings → API** | no |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` | **Project Settings → API Keys** → *Publishable key* | no: browser-safe; RLS applies |
| `DATABASE_URL` | `postgresql://postgres.quchgksrnrysrikldsvt:<DB-PASSWORD>@aws-…pooler.supabase.com:6543/postgres` | **Connect** (top bar) → *Connection string* → **Transaction pooler** (port **6543**). Replace `[YOUR-PASSWORD]` with the **database password** (reset under **Project Settings → Database** if unknown) | **yes** |
| `SIGNUPS_DISABLED` / `SIGNUP_ALLOWED_EMAILS` | `true` / `you@example.com` | your choice | no |

**Old variable name.** `NEXT_PUBLIC_SUPABASE_ANON_KEY` is still accepted, for projects with the legacy anon key. If both are set, the publishable key wins.

**Not used by VentureOS. Do not add these to `.env.local` or Vercel:**
- **`SUPABASE_SECRET_KEY` (`sb_secret_…`) / the legacy `service_role` key.** It bypasses Row Level Security, and the app never needs it.
  - If one is ever put in a `NEXT_PUBLIC_…` variable, the app **refuses to start**.
  - `npm run supabase:check` reports it as a failure.
  - Keep the rotated secret key in your password manager only.
- **`SUPABASE_JWKS_URL` / JWT secret.** Sessions are validated by calling Supabase Auth (`auth.getUser()`), so the project's ES256 signing keys are handled for you.

**The database password is the one secret VentureOS needs.** Keep it in `.env.local`, which Git ignores (`.env*` is in `.gitignore`; only `.env.example` is committed), and in Vercel's environment settings. Never put it on a command line, where it lands in shell history. The CLI scripts read `.env.local` themselves.

### Local `.env.local` (on your computer, never committed)

```
NEXT_PUBLIC_SUPABASE_URL=https://quchgksrnrysrikldsvt.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>
DATABASE_URL=<transaction pooler string with your DB password>
```

**Switching between local and hosted:**
- **With these lines:** `npm run dev`, `db:migrate`, `data:import` and `supabase:check` use Supabase.
- **Without them:** the app uses PGlite again. Rename the file to `.env.local.supabase` to switch back.
- **`data:export`** always reads local PGlite.
- **One-off local run:** prefix any script with `VOS_SKIP_ENV_FILE=true` to ignore the file.

## 2. Check the connection (read-only)

```bash
npm run supabase:check
```

Every check is read-only: it makes HTTPS GET requests and runs read-only SQL. It prints PASS, WARN or FAIL for:

- **Key kinds.** A secret key in a browser variable is a FAIL.
- **Project match.** The `DATABASE_URL` project must match the URL's project, and the string must use the transaction pooler on port 6543.
- **Supabase Auth settings.** Email sign-in, sign-up open or closed, email confirmation, anonymous sign-ins, and the JWT algorithm.
- **Anonymous access.** Every VentureOS table is read as an anonymous Data API caller; any row returned is a FAIL.
- **Database.** Connects, confirms it is Supabase, and lists pending migrations.

## 3. Create the schema (requires your approval)

**Recommended first: restrict the Data API.** VentureOS talks to Postgres directly, not through the Data API (PostgREST). In **Project Settings → Data API**, either disable the Data API or remove `public` from the exposed schemas. The schema is hardened for direct Data API access anyway: RLS, no `anon` grants, and triggers that block forged verifiers, approvals and truncation.

### Option A — migration runner (preferred, from a computer)

```bash
npm run db:migrate              # DRY RUN: lists pending migrations, changes nothing
npm run db:migrate -- --yes     # apply (each migration in its own transaction)
npm run db:status               # expect: No pending migrations
```

- **Destructive statements are refused.** The runner stops if a pending migration contains one.
- **The local shim is never applied to Supabase.** That is the auth schema used only for local databases.

### Option B — dashboard SQL editor in 8 parts (works from a phone; approved by the owner 2026-12-13)

**Why parts.** Pasting the whole 90 KB file from a phone failed with `syntax error at end of input`.
- **Cause:** the copied text was cut short. The committed file was checked and is complete and valid. Sent whole as a single query, it creates the full schema.
- **Nothing was changed by that failure.** Postgres reads the entire pasted text before running any of it, and the project was confirmed empty afterwards.

[`supabase/bundle/parts/`](supabase/bundle/parts/) holds the same SQL in **8 files of 12–14 KB each**: `part-1-of-8.sql` … `part-8-of-8.sql`. They are generated by `npm run db:bundle` and kept identical to the migrations by unit tests. Each part:
- **Is one transaction:** it applies completely or not at all. A truncated paste fails with a syntax error and changes nothing; re-copy the same part.
- **Must run in order, each once.** Running one early, or twice, is refused with a message naming the part to run next.
- **Announces success:** it ends by returning one row, *"VentureOS schema part N of 8 applied. Next: part N+1."* No such row means it did not apply.
- **Records only finished migrations:** it writes a migration into `app.schema_migrations` only in the part that completes it, and logs its own progress in `app.schema_bundle_progress`, which holds bookkeeping only.
- **Refuses** on a non-Supabase database, or if the migrations were already applied with the runner.
- **Deletes nothing.**

Tested on a throwaway PostgreSQL 16 with Supabase-like roles, each part sent as one query, as the SQL editor does:
- **Guards:** out-of-order runs, a truncated paste and repeats were all refused, leaving no changes.
- **Equivalence:** the resulting schema is identical to the one-file bundle (1,673 lines of DDL compared).
- **Hand-off to the runner:** `npm run db:migrate` afterwards reports *No pending migrations*. It **refuses to act** while the parts are only partly applied.

How to use them on a phone, for each part 1 → 8:
1. Open the part on GitHub, tap **Raw**, then select all and copy. The copied text must end with `-- END OF PART N OF 8`.
2. In Supabase, open **SQL Editor → New query** (a fresh, empty query each time), paste, and tap **Run**.
3. Check the result row says *part N of 8 applied*, then move to the next part.

`initial_schema.sql` (one file) remains for a computer, where copying 90 KB is reliable. **Never mix the two methods.**

**Phase 2 and 2.1 migrations (after either option).** The bundle and the 8 parts are **frozen** at `20261213000300_entities_funding` so that parts already being pasted stay valid. Later migrations — `20261214000100_venture_intelligence` (Phase 2), `20261215000100_gtm_revenue` (Phase 2.1) and `20261216000100_venture_execution` (Phase 3) — are applied from a computer with the runner, after your approval:
1. `npm run db:migrate`: a dry run that lists only the pending migrations and changes nothing.
2. `npm run db:migrate -- --yes`: applies them, each in its own transaction.
3. `npm run db:status`: should report *No pending migrations*.

Tested on PostgreSQL 16 after all 8 parts: the dry run listed only the Phase 2 migration, it applied cleanly, and both new tables have RLS and no `anon` grants. The Phase 2.1 migration is additive in the same way (5 tables with RLS and no `anon` grants, 4 guard triggers, 3 new agent rows per organization, an updated `create_organization`); it was tested on PostgreSQL 16 after applying the 8 unchanged parts: the dry run listed exactly the two runner-only migrations, both applied, and all 5 new tables have RLS and no `anon` grants. The full E2E suite also passed on PostgreSQL 16. The Phase 3 migration was tested the same way (2026-12-14): after the 8 unchanged parts the runner applied exactly the three runner-only migrations; the 10 new tables have RLS and no `anon` grants.

### What gets created (preview, 2026-12-13)

| Migration | Creates / changes |
|---|---|
| `20261212000100_core_schema` | schema `app`; 30 tables in `public` (organizations, users, user_roles, opportunities and their notes, evidence and scores, research_documents, ventures, documents, agents, agent_runs, agent_run_events, agent_tasks, approvals, approval_evidence, approval_history, model_pricing, cost_events, spending_limits, audit_logs, integrations, system_settings…); `app.touch_updated_at` |
| `20261212000200_security_rls` | RLS on every table; role helpers (`app.is_member`, `app.has_min_role`…); approval and stage guards; trigger **`on_auth_user_created` on `auth.users`** (creates the profile row); `public.create_organization` (authenticated only); grants to `authenticated`; **all `anon` privileges revoked** |
| `20261213000100_supabase_hardening` | blocks TRUNCATE on append-only tables; evidence-verifier and approval-insert guards; re-revokes `anon`; back-fills profiles for existing `auth.users` |
| `20261213000200_ai_execution_controls` | table `ai_execution_policies` (defaults: paid budget **$0**, approval required, unknown pricing blocked); `agents.max_runs_per_day`, `agents.max_tokens_per_run`; owner-only loosening trigger |
| `20261213000300_entities_funding` | tables `legal_entities`, `funding_programs`, `funding_assessments`; `ventures.legal_entity_id`, `ventures.ownership_notes`; verification and submission guards |
| `20261214000100_venture_intelligence` *(runner only, not in the parts)* | tables `opportunity_evaluations`, `validation_experiments`; evaluation and experiment guards |
| `20261215000100_gtm_revenue` *(runner only, not in the parts)* | tables `gtm_plans`, `channel_assessments`, `distribution_partners`, `revenue_models`, `growth_experiments`; `app.has_venture_approval`; channel, partner, growth and source guards; 3 GTM agent rows per organization; `create_organization` seeds 11 agents |
| `20261216000100_venture_execution` *(runner only, not in the parts)* | tables `venture_blueprints`, `venture_deliverables`, `venture_projects`, `project_tasks`, `project_artifacts`, `project_check_runs`, `launch_attestations`, `launch_assessments`, `agent_jobs`, `agent_job_events`; append-only, deliverable, task, check-run, attestation, assessment and job guards; 5 execution agent rows per organization; `create_organization` seeds 16 agents |

**Totals** for the five bundled migrations above (the runner-only migrations add more), measured on a throwaway PostgreSQL 16 with Supabase-like roles:

| Object | Count |
|---|---|
| Tables | 34, RLS on all 34 |
| RLS policies | 108 |
| User triggers | 40 |
| Functions | 19 |
| `anon` grants | 0 |

**Statements flagged as destructive: none.** The only `drop` statements are `drop trigger if exists` before re-creating the same triggers.

**Compatibility:**
- Nothing in these migrations creates or replaces objects in Supabase's `auth` schema, except the one documented `after insert` trigger on `auth.users`.
- The remote `public` schema was checked over HTTPS and has none of these table names, so there is no naming conflict.

## 4. Authentication on Supabase

Current project settings, read live on 2026-12-13:
- email sign-in on
- email confirmation **required**
- anonymous sign-ins off
- sign-up **open**
- ES256 signing keys

1. **URL configuration.** In **Authentication → URL Configuration**:
   - set the *Site URL* to where the app runs (`http://localhost:3000` locally; later, the Vercel domain);
   - add `http://localhost:3000/auth/callback` to *Redirect URLs*, and later the deployed `/auth/callback`.

   The confirmation email links to `/auth/callback`. That route signs you in, creates your profile and opens onboarding.
2. **Create the owner account.** Start the app with `.env.local` and use **Create account**, then confirm the email.
   - Supabase's built-in email sender is for testing only. It is heavily rate-limited, and it may deliver only to your project team's addresses.
   - Configure your own SMTP only if needed; it may cost money and is not done here.
3. **Restrict access** before anyone else could find the app. In `.env.local` and Vercel, set either:
   - `SIGNUP_ALLOWED_EMAILS=<your email>`, or
   - `SIGNUPS_DISABLED=true` once your account exists.

   Then also turn off sign-ups in Supabase (**Authentication → Sign In / Providers → Allow new users to sign up**).
4. **Add teammates later.**
   - They sign up first, or you invite them from the Supabase dashboard, which sends an email.
   - An owner then adds them in **Settings → Members** with a role.
   - VentureOS never creates Supabase users, sends invitations or handles their passwords.

Local password accounts are refused when `DATABASE_URL` points at Supabase. Use Supabase Auth there.

## 5. Move existing local data (optional, needs your approval)

Your local PGlite data stays where it is. Nothing here deletes it.

```bash
VOS_SKIP_ENV_FILE=true npm run data:export                  # list organizations in .data/pglite
VOS_SKIP_ENV_FILE=true npm run data:export -- --org <slug>  # writes .data/exports/<slug>-<time>.json (git-ignored)
```

1. **Sign up the users first.** Every user referenced by the export must already exist in Supabase Auth with the **same email**. User ids are re-mapped by email.
2. **Preview the import** (dry run). It refuses id or slug clashes, missing users and missing migrations:
   ```bash
   npm run data:import -- --file .data/exports/<file>.json
   ```
3. **Apply it.** It runs as one transaction, never overwrites, and is refused if the organization already exists:
   ```bash
   npm run data:import -- --file .data/exports/<file>.json --yes
   ```
4. **Verify.** Run `npm run supabase:check`, then open the app and compare the counts the import printed.

`--allow-missing-users` imports anyway, setting missing user references to NULL where allowed. Avoid it unless you understand the effect on the audit trail.

## 6. Backup and recovery

- **Local:** copy the `.data/pglite` directory while the app is stopped. It is the whole database.
- **Supabase Free:**
  - no automated point-in-time recovery;
  - inactive projects are **paused after about a week**, and are restored from the dashboard.

  Take your own logical backups with `pg_dump "$DATABASE_URL" > backup.sql`. This needs PostgreSQL client tools on your computer; use the session-pooler or direct string for `pg_dump`.
- **Per-workspace JSON:** `data:export` produces a JSON copy of a workspace, for local data only.

## 7. Vercel (only after you approve a deployment)

Readiness has been checked:
- `next build` passes, and every route is dynamic.
- No `vercel.json` is needed.
- The app refuses to start on Vercel without `DATABASE_URL`, because PGlite cannot run on serverless.
- `DATABASE_POOL_MAX` defaults to 1 on Vercel.

Steps for you, when ready:
1. **Choose a plan.** Hobby is for **non-commercial** evaluation only. For studio or business use, Vercel Pro is $20/month per deploying seat, including $20 of usage. Upgrading is your decision; nothing here upgrades anything.
2. **Import the project.** Import the GitHub repository as a **private** project. Framework: Next.js (auto-detected).
3. **Pick the region.** Set the function region close to the Supabase region.
4. **Set the environment variables** (Production and Preview):
   - `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SIGNUPS_DISABLED` / `SIGNUP_ALLOWED_EMAILS`
   - **Not** the secret key. **Not** `DB_APPLY_LOCAL_SHIM`. **Not** model-provider keys, until AI is authorized.
5. **Migrations are never run by deployments.** Use section 3.
6. **Protect previews.** Turn on Vercel deployment protection if your plan offers it.
7. **Update Supabase.** Add the Vercel domain to the Supabase Site URL and Redirect URLs.

## 8. Runtime requirements

- Node.js 20+ (tested on 22). Next.js 16 (App Router, Turbopack).
- Postgres 15+ with Supabase's `auth` schema, or vanilla Postgres plus `DB_APPLY_LOCAL_SHIM=true` (local/CI only).
- Optional: Python 3.11+ for the agent-runtime scaffold.

## 8a. Background worker and sandbox (Phase 3.5, optional)

Background pipelines and sandbox build runs wait in the queue until a worker runs. **Do not run the worker on Vercel or any serverless host.** It is a long-running process.

- **Host.** Linux with util-linux (`unshare`, `setpriv`, `prlimit`) and Node 20+. Run as root, or with CAP_SYS_ADMIN, so it can create namespaces. It needs `DATABASE_URL` and nothing else secret: no Supabase keys and no model keys.
- **Start.** `DATABASE_URL=… npm run worker`. On start it registers, self-tests the sandbox, and logs which provider is usable. SIGTERM or SIGINT drains it gracefully, and in-flight jobs are released without losing an attempt.
- **Settings** (all optional):
  - `WORKER_CONCURRENCY` (default 2), `WORKER_PER_ORG_CONCURRENCY` (2), `WORKER_LEASE_SECONDS` (60), `WORKER_POLL_MS` (2000), `WORKER_SHUTDOWN_GRACE_MS` (30000).
  - `SANDBOX_PROVIDER` = `auto` | `namespace` | `docker` | `none`.
  - `SANDBOX_ROOT` (default `/var/tmp/ventureos-sandbox`), `SANDBOX_UID_RANGE`, `SANDBOX_HIDE_DIRS`, `SANDBOX_NODE_BIN`.
  - Docker only: `SANDBOX_DOCKER_IMAGE`, and `SANDBOX_DOCKER_VERIFIED=1`, which you set only after reviewing the Docker provider on that host.
- **No usable sandbox.** If none passes its self-test, build runs are **refused** with the reason. They are never faked. `SANDBOX_PROVIDER=none` disables execution entirely.
- **Status.** Admins see worker status on **Execution Operations** (`/operations`).

## 9. Rollback

- **Migrations.** All migrations are additive, so rolling the app back to an older commit still works against the newer schema.
- **Data import.** It is a single transaction: if it fails, nothing is written. To undo a successful import into a fresh project, delete that organization in the SQL editor. This is a deliberate manual step; the tools never delete data.
- **Return to local.** Remove or rename `.env.local`. PGlite data is untouched throughout.
