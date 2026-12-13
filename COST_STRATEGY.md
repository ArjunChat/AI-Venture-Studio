# VentureOS — Cost Strategy

**Target:** run the studio's software for **$0–$50 per month**, and spend nothing on paid AI until the owner explicitly authorizes a budget.

Prices below were checked on 2026-12-13 from the providers' own pages. Prices and free-tier terms change: re-check them before relying on them.

## 1. What it costs today: $0

| Component | Choice | Cost |
|---|---|---|
| App + database (development and internal use) | Local `npm run dev` with embedded PGlite | $0 |
| Tests (unit, integration, E2E, Python) | Local / CI on in-memory Postgres | $0 |
| AI models | None called. Agents run as **dry runs** only; the paid AI budget is **$0** | $0 |
| Source code | Private GitHub repository (existing) | $0 |

Nothing in this repository purchases, upgrades or activates a paid service.

## 2. Recommended path when a hosted copy is needed

| Stage | Hosting | Database | Monthly |
|---|---|---|---|
| **Now: build and validate** | Local only | PGlite | **$0** |
| Private hosted trial (non-commercial evaluation only) | Vercel Hobby | Supabase Free | $0 |
| **Commercial use / revenue** | Vercel Pro, 1 seat ($20) | Supabase Free (or Pro at $25 if pausing or 500 MB matters) | **$20–$45**, plus usage |

### Why not Vercel Hobby for the studio?
Vercel's terms restrict Hobby to **personal, non-commercial use**. Commercial use covers any deployment used for the financial gain of anyone involved. Vercel may also terminate Hobby projects. On Hobby (and trial Pro), Vercel may use Your Content to train AI models.

A venture studio's operating system is commercial. Use Hobby only for a short private evaluation. Move to Pro ($20/month platform fee: one deploying seat plus $20 of usage credit) before using it for the business, or keep running locally.

Sources: [Vercel Terms](https://vercel.com/legal/terms), [Vercel pricing](https://vercel.com/pricing), [Pro plan docs](https://vercel.com/docs/plans/pro-plan), [Vercel fair-use guidelines](https://vercel.com/docs/limits/fair-use-guidelines).

### Supabase Free: known limits
- **Pausing.** Projects pause after about one week of low activity. Restore from the dashboard; restore is only possible while the database is ≤ 1 GB.
- **Size.** 500 MB database quota per project. The disk becomes read-only near its limit.
- **Projects.** 2 active free projects per organization.
- **Pro.** From $25/month (includes $10 of compute credit). Removes pausing, and its spend cap is **on by default**: keep it on.

Sources: [Supabase pricing](https://supabase.com/pricing), [free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [database size](https://supabase.com/docs/guides/platform/database-size), [billing](https://supabase.com/docs/guides/platform/org-based-billing).

**Mitigation for pausing.** VentureOS keeps working locally on PGlite. Use `npm run data:export` for portable backups, and see [DEPLOYMENT.md](DEPLOYMENT.md). Free-tier limits are real limits: do not assume "free" means unlimited.

## 3. How the app keeps costs low by design
- **Serverless-friendly.** Every page is rendered on demand from Postgres. There are no background workers, no queues and no always-on servers in the web app.
- **Small connection footprint.** One pooled connection per serverless instance on Vercel (`DATABASE_POOL_MAX`), through Supabase's transaction pooler.
- **No paid dependencies.** Next.js, Postgres/PGlite, Zod and Tailwind are all open source. The Python runtime uses the standard library only.
- **The web app never calls a model.** Model calls belong to a separate agent runtime, which must pass the pre-flight check before every call.
- **Provider-independent models.** Agents name a provider and a model through a common interface: OpenAI, Anthropic, or any OpenAI-compatible endpoint, including local or self-hosted models. A cheaper or local model is a configuration change, not a rewrite. Unconfigured providers are never used silently.

## 4. Spending controls (implemented)
Configure these under **Finance → AI execution controls**. The database enforces them, not just the UI.

| Control | Default | Who can change it |
|---|---|---|
| **Paid AI budget / month** | **$0**: no paid model call is authorized | Raise: **owner only**. Lower: admin+ |
| Human approval for paid calls | On, above a threshold of **$0** (every paid call) | Turn off or raise the threshold: owner only |
| Live runs per day (organization) | 20 | Raise: owner only |
| Max tokens per run (organization) | 8,000 | Raise: owner only |
| Per-agent: runs/day, tokens/run, monthly budget | Inherit the organization's values | Admin+ (the lower of agent and org applies) |
| Spending limits (organization / provider / AI-model category) | A hard limit blocks live runs | Admin+ |
| **Emergency stop** | Off | Engage: admin+. **Release: owner only** |

### Pre-flight check
Before any live call, the runtime calls `POST /api/v1/agents/{key}/preflight` with the estimated input tokens. VentureOS computes the **worst-case** cost: input tokens plus the full output cap, priced from **Finance → Model pricing**. It then answers with one of three decisions:

- `allowed`: the run may go ahead.
- `needs_approval`: an `external_spending` approval request is created and linked to the run. A human must approve it in **Human Approvals** before the call.
- `blocked`, with reasons. A call is blocked if any of these hold:
  - the emergency stop is on;
  - the model is unpriced (never guessed);
  - the $0 or remaining paid budget is exceeded;
  - an agent or hard spending limit is exceeded;
  - the daily run limit is reached;
  - the token cap is exceeded;
  - the agent is unimplemented, disabled or unconfigured.

Every decision is written to the audit log. Usage is reported back through `POST /api/v1/agent-runs` as cost events.

The Python client wraps this flow: `client.preflight(...)` and `require_allowed(result)`. `require_allowed` raises an exception unless the decision is `allowed`.

### Budgets vs. the seeded $1,000 organization budget
New organizations are seeded with a **$1,000/month organization spending limit with an 80% alert**. It is a *tracking* limit for all recorded costs (hosting, tools, invoices), **not** an authorization to spend on AI. Paid AI remains at $0 until an owner sets it.

## 5. Cheap-first AI policy (for when AI is authorized)
1. **Local or free first.** Use an OpenAI-compatible endpoint pointing at a local model where quality allows. Only providers you configured are used; there is no silent fallback.
2. **Small models by default.** Reserve large models for steps that measurably need them.
3. **Cache and batch.** Reuse research results, and batch similar requests. Provider batch and caching discounts vary by provider: check the current pricing pages before counting on them.
4. **Cap every run.** Per-run token caps and per-agent budgets are always set before enabling live runs.
5. **Human in the loop for spend.** Keep approval on, and raise the approval threshold only deliberately.
6. **Record real prices.** Enter each model's price from the provider's pricing page, with the date. Unpriced models cannot run.

## 6. Monthly review checklist
- Finance page: spend by provider, category, agent and **venture**; limit alerts.
- AI execution controls: paid spend vs. budget; blocked pre-flights.
- Supabase usage: database size against 500 MB, and whether the project is paused.
- Vercel usage, if hosted: function invocations and bandwidth against plan limits.
- Re-check prices for any model in **Model pricing**.
