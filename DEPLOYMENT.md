# VentureOS — Deployment Guide (Supabase + Vercel)

**Status (2026-12-13).** Prepared and tested, **not deployed**. Nothing has been created, purchased or upgraded on any account.

- The migrations and the data-transfer tool were tested against a real PostgreSQL 16 server.
- They have **not** been run against a live Supabase project, because no credentials were provided.
- Read [COST_STRATEGY.md](COST_STRATEGY.md) first: Vercel **Hobby is for non-commercial use only**.

Local development needs none of this. `npm run dev` runs on embedded PGlite.

## 1. Credentials you will need (never paste them into chats, issues or commits)

| Value | Where to find it (Supabase dashboard) | Used as |
|---|---|---|
| Project URL | **Project Settings → API** (or **Connect**) → *Project URL* | `NEXT_PUBLIC_SUPABASE_URL` |
| Anon / publishable key | **Project Settings → API Keys** → the *anon* (legacy) or *publishable* key | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Database connection string | **Connect** (top bar) → *Connection string* → **Transaction pooler** (port **6543**). Replace `[YOUR-PASSWORD]` with the database password (reset under **Project Settings → Database** if unknown) | `DATABASE_URL` |
| Session secret | Generate locally: `openssl rand -hex 32` | `SESSION_SECRET` (local-auth mode only) |

- **Never use the `service_role` / secret key.** VentureOS does not need it, and it bypasses row-level security.
- The anon key is public by design; RLS protects the data.
- Put the values in `.env.local` locally, which is ignored by Git. On Vercel, put them under **Project → Settings → Environment Variables**.

## 2. Create the database (Supabase Free)

1. **Create a project** at supabase.com, on the Free plan and in the region closest to you. Record the database password in your password manager.
2. **Restrict the Data API** (recommended). VentureOS talks to Postgres directly, not through PostgREST. Under **Project Settings → Data API**, either:
   - disable the Data API, or
   - remove `public` from the exposed schemas.

   The migrations are hardened for direct Data API access in any case: RLS, revoked `anon` grants, and triggers that block forged verifiers, approvals and truncation.
3. **Preview the migrations.** This is a dry run; nothing is written:
   ```bash
   DATABASE_URL='<transaction pooler string>' npm run db:migrate
   ```
   It lists pending migrations and refuses to continue if any contains a destructive statement. Do **not** set `DB_APPLY_LOCAL_SHIM` against Supabase; the tool refuses it.
4. **Apply the migrations:**
   ```bash
   DATABASE_URL='<…>' npm run db:migrate -- --yes
   DATABASE_URL='<…>' npm run db:status     # should report no pending migrations
   ```

## 3. Authentication on Supabase

1. **Enable sign-ups.** Under **Authentication → Providers → Email**, keep *Email* enabled. Decide whether email confirmation is required (recommended: on).
2. **Set the Site URL.** Under **Authentication → URL Configuration**, set the *Site URL* to where the app runs (`http://localhost:3000` locally, or the Vercel URL).
3. **Add your local `.env.local`:**
   ```
   DATABASE_URL=<transaction pooler string>
   NEXT_PUBLIC_SUPABASE_URL=<project url>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```
4. **Create your account.** Start the app and choose **Create account**.
   - With confirmation on, confirm the email, sign in, and create the studio on the onboarding screen.
   - Supabase's built-in email sender is rate-limited and meant for testing. Configure your own SMTP provider later only if needed (it may cost money; not done here).
5. **Lock down sign-up** once your team exists:
   - set `SIGNUPS_DISABLED=true`, or set `SIGNUP_ALLOWED_EMAILS=you@example.com,@yourdomain.com`;
   - also disable sign-ups in Supabase (**Authentication → Providers / Sign In**).
6. **Add teammates.**
   - They sign up first (or you invite them from the Supabase dashboard).
   - An owner then adds them in **Settings → Members** with a role.
   - In Supabase mode, VentureOS never creates auth users or handles their passwords.

Local auth (`SESSION_SECRET`) is refused when `DATABASE_URL` points at Supabase. Use Supabase Auth there.

## 4. Move existing local data (optional, non-destructive)

Your local PGlite data stays where it is. Nothing here deletes it.

```bash
npm run data:export                      # list organizations in .data/pglite
npm run data:export -- --org <slug>      # writes .data/exports/<slug>-<time>.json (mode 600; git-ignored)
```

1. Every user referenced by the export must already exist in Supabase with the **same email**: sign them up first. User ids are re-mapped by email.
2. Preview the import (dry run). It refuses id or slug clashes, missing users and missing migrations:
   ```bash
   DATABASE_URL='<…>' npm run data:import -- .data/exports/<file>.json
   ```
3. Apply it. This runs as a single transaction and never overwrites existing rows:
   ```bash
   DATABASE_URL='<…>' npm run data:import -- .data/exports/<file>.json --yes
   ```

`--allow-missing-users` imports anyway, setting missing user references to NULL where allowed. Avoid it unless you understand the effect on the audit trail.

## 5. Vercel (only after you approve a public deployment)

Readiness has been checked:
- `next build` passes, and all routes are dynamic.
- No `vercel.json` is needed.
- The app refuses to start on Vercel without `DATABASE_URL`, because PGlite cannot run on serverless.
- One pooled connection per function instance (`DATABASE_POOL_MAX` defaults to 1 on Vercel).

Steps for you, when ready:
1. **Choose a plan.** Hobby is for **non-commercial** evaluation only. For studio or business use, Vercel Pro is $20/month for one deploying seat, plus usage. Upgrading is your decision; nothing here upgrades anything.
2. **Import the project.** Import the GitHub repository as a **private** project. Framework: Next.js (auto-detected). Build command: `npm run build`.
3. **Pick the region.** Set the function region close to the Supabase region (**Project → Settings → Functions**).
4. **Set the environment variables** (Production and Preview):
   - `DATABASE_URL` (transaction pooler, port 6543)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SIGNUPS_DISABLED=true` once your accounts exist
   - **Not** `DB_APPLY_LOCAL_SHIM`. **Not** model provider keys, until AI is authorized.
5. **Run migrations from your machine** (`npm run db:migrate -- --yes`). Deployments never migrate automatically.
6. **Protect it.** Consider Vercel deployment protection, so previews are not public. Check its availability on your plan.
7. **Update the Supabase Site URL** to the Vercel domain.

## 6. Runtime requirements

- Node.js 20+ (tested on 22). Next.js 16 (App Router, Turbopack).
- Postgres 15+ with Supabase's `auth` schema, or vanilla Postgres plus `DB_APPLY_LOCAL_SHIM=true` (local/CI only).
- Optional: Python 3.11+ for the agent-runtime scaffold.

## 7. Rollback

- **Migrations.** All migrations are additive, so rolling the app back to an older commit still works against the newer schema. Nothing is dropped.
- **Data import.** It is a single transaction: if it fails, nothing is written. To undo a successful import into a fresh project, delete that organization in the Supabase SQL editor. This is a deliberate manual step; the tools never delete data.
