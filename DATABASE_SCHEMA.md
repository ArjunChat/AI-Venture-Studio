# VentureOS — Database Schema

The source of truth is SQL in [`supabase/migrations`](supabase/migrations):

| File | Contents |
|---|---|
| `20261212000100_core_schema.sql` | Tables, constraints, indexes, `updated_at` triggers |
| `20261212000200_security_rls.sql` | Role helpers, sign-up/org bootstrap, integrity guards, grants, RLS policies |
| `db/local/000_supabase_compat.sql` | **Local only.** Recreates the `auth` schema, `auth.uid()`, `auth.users` and the `anon` / `authenticated` / `service_role` roles so the same migrations run on PGlite or vanilla Postgres. Never applied to Supabase. |

The runner (`src/lib/db/migrate.ts`) records applied versions in `app.schema_migrations`. Each migration runs in its own transaction.

| Database | When migrations run |
|---|---|
| PGlite | Automatically on boot |
| Remote | Only explicitly: `npm run db:migrate`, or `supabase db push` |

## Conventions

- Every tenant-owned table has `organization_id uuid not null` and RLS enabled.
- Children reference parents through **composite foreign keys** `(parent_id, organization_id)`, which makes cross-tenant references impossible.
- Enumerations are `text` with `CHECK` constraints. `src/lib/domain/constants.ts` mirrors them, and a unit test keeps the two in sync.
- Money is `numeric`. **`NULL` means "not reported"**; it is never coerced to 0.
- URLs must match `^https?://`. Free-text fields have length limits.
- `created_at` / `updated_at` are maintained by triggers.

## Tables

### Identity and tenancy
| Table | Purpose | Key columns |
|---|---|---|
| `organizations` | A studio (tenant) | `name`, `slug` (unique) |
| `users` | Profile mirrored from `auth.users` (trigger) | `email`, `full_name` |
| `user_roles` | Membership + role | `organization_id`, `user_id` (unique pair), `role` ∈ owner/admin/analyst/viewer |

### Opportunities and research
| Table | Purpose | Key columns |
|---|---|---|
| `opportunities` | Core pipeline entity | `title`, `summary`, problem / customer / solution / monetization fields, `estimated_tam_usd`, `stage` (10 values), `stage_before_archive`, `source`, `category_id`, `owner_id`, `archived_at`, `search_vector` (FTS). CHECK: `stage = 'archived'` ⇔ `archived_at is not null` |
| `opportunity_categories` | Per-org categories | `name` (unique per org) |
| `opportunity_tags`, `opportunity_tag_links` | Tagging | |
| `opportunity_notes` | Discussion notes | `body`, `author_id` |
| `opportunity_assumptions` | Assumptions and hypotheses to test | `statement`, `kind`, `topic`, `status` (untested/testing/validated/invalidated), `validation_method`, `result_notes` |
| `competitors` | Competitive landscape | `name`, `website`, `competitor_type`, pricing, strengths, weaknesses |
| `opportunity_evidence` | Evidence library | `title`, `source_url`, `source_name`, `category` (11), `evidence_status` ∈ verified_fact / unverified_claim / assumption / hypothesis, `confidence`, `verified_by`, `verified_at`. CHECK: a verified fact needs `source_url`, `verified_by` and `verified_at` |
| `research_documents` | Research memos, interview notes, … | `doc_type`, `status` (draft/in_review/final), `content` |

### Scoring
| Table | Purpose | Key columns |
|---|---|---|
| `opportunity_score_dimensions` | Configurable framework (12 seeded) | `key`, `name`, `scoring_guidance`, `weight` (0–100), `sort_order`, `is_active` |
| `opportunity_scores` | One score per opportunity × dimension | `score` (1–10), `rationale`, `confidence`, `scored_by` |
| `opportunity_score_evidence` | Evidence backing a score | |

### Approvals
| Table | Purpose | Key columns |
|---|---|---|
| `approvals` | Human decision requests | `approval_type` (8), `title`, `proposed_action`, `rationale`, `status` (pending / approved / rejected / changes_requested / withdrawn), `risk_level`, `estimated_financial_impact_usd`, links to opportunity / venture / agent run, `requested_by` (user or agent), `decided_by`, `decided_at`, `decision_comment`. CHECK: decided statuses need decider and time |
| `approval_evidence` | Evidence attached to a request | |
| `approval_history` | **Append-only** timeline | `action`, `from_status`, `to_status`, `comment`, `actor_id` |

### Portfolio
| Table | Purpose | Key columns |
|---|---|---|
| `ventures` | Ventures created from approved opportunities | `status` (9), `product_stage`, `monthly_revenue_usd`, `monthly_operating_cost_usd`, `customer_count` (all nullable = not reported), `metrics_as_of`, `opportunity_id` |
| `documents` | Links to venture/opportunity documents | `doc_type`, `url` or `storage_path` |

### Agents
| Table | Purpose | Key columns |
|---|---|---|
| `agents` | Registry (8 seeded, disabled, `not_implemented`) | `key`, `category`, `responsibilities`, `enabled`, `implementation_status`, `provider`, `model`, `temperature`, `max_output_tokens`, `system_prompt`, `monthly_budget_usd`, `requires_approval` |
| `agent_runs` | Execution history | `status`, `mode` (dry_run/live), `trigger`, `input`/`output` (jsonb), token counts, `estimated_cost_usd` (null = unknown), timings |
| `agent_run_events` | Per-run event log | `level`, `message`, `data` |
| `agent_tasks` | Queued work for agents | `title`, `status`, `priority`, `due_at` |

### Finance
| Table | Purpose | Key columns |
|---|---|---|
| `model_pricing` | Admin-entered prices per million tokens | `provider`, `model`, `input_usd_per_million`, `output_usd_per_million`, `source_note`, `effective_from` |
| `cost_events` | Every recorded cost | `occurred_at`, `cost_category`, `provider`, `model`, `usage_type`, tokens, `cost_usd`, `is_estimate`, `source` (manual/agent_run/import), links |
| `spending_limits` | Budgets ($1,000/month org limit seeded) | `scope` (organization/provider/cost_category), `scope_value`, `period` (monthly), `limit_usd`, `alert_threshold_pct`, `is_hard_limit` |

### Governance
| Table | Purpose | Key columns |
|---|---|---|
| `audit_logs` | **Append-only** activity log | `actor_id`, `actor_type`, `action` (`entity.verb`), `entity_type`, `entity_id`, `summary`, `changes` (field diffs), `metadata` |
| `integrations` | Integration **status** only, with no secrets | `provider`, `enabled`, `config` (non-secret), `notes` |
| `system_settings` | Per-org key/value settings | e.g. `approvals.allow_self_approval`, `currency` |

## Functions and triggers (migration 0200)

| Name | Kind | Purpose |
|---|---|---|
| `app.role_rank`, `app.current_org_role`, `app.is_member`, `app.has_min_role`, `app.shares_org_with` | SECURITY DEFINER helpers | Used by RLS policies |
| `app.is_end_user_context` | helper | True when running as `authenticated`. Guards skip trusted service context. |
| `app.handle_new_auth_user` + `on_auth_user_created` | trigger on `auth.users` | Mirrors new users into `public.users` |
| `public.create_organization(name, slug)` | RPC | Creates the org, makes the caller owner, and seeds dimensions, agents, budget, settings and integration rows |
| `app.forbid_mutation` | trigger | Makes `audit_logs` and `approval_history` append-only |
| `app.protect_last_owner` | trigger | An org always keeps an owner |
| `app.guard_approval_decision` / `guard_approval_insert` | triggers | Decision rules, as described in [SECURITY.md](SECURITY.md) |
| `app.guard_opportunity_stage` | trigger | Human approval gate for `approved` / `venture_creation` |

## RLS summary

| Tables | Select | Insert/Update | Delete |
|---|---|---|---|
| Research: opportunities, categories, tags, assumptions, competitors, evidence, research docs, scores, agent runs/tasks, approvals, cost events, documents | member | analyst+ | analyst+ on deletable link/child tables |
| Configuration: score dimensions, agents, model pricing, spending limits, integrations, system settings, ventures | member | admin+ | admin+ (pricing, limits) |
| `user_roles` | member | owner | owner |
| `audit_logs`, `approval_history` | member | own actor only | never |

Note: services authorize *before* writing, so the UI shows clear errors. RLS is the backstop. For example, recording a cost needs admin in the service, while RLS allows analyst+ inserts so that agent runs started by analysts can record their own cost events.

## Seed data

There is no global demo data. Each organization is seeded at creation with:
- the 12 scoring dimensions
- 8 agent definitions (disabled, `not_implemented`)
- the organization spending limit ($1,000/month, 80% alert)
- default settings and integration status rows

Everything else comes from users.
