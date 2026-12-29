# VentureOS — Database Schema

The source of truth is SQL in [`supabase/migrations`](supabase/migrations):

| File | Contents |
|---|---|
| `20261212000100_core_schema.sql` | Tables, constraints, indexes, `updated_at` triggers |
| `20261212000200_security_rls.sql` | Role helpers, sign-up/org bootstrap, integrity guards, grants, RLS policies |
| `20261213000100_supabase_hardening.sql` | Phase 1.5: Data-API hardening (grants, TRUNCATE guards, verifier/requester guards), profile back-fill |
| `20261213000200_ai_execution_controls.sql` | Phase 1.5: `ai_execution_policies`, per-agent run/token caps, owner-only loosening trigger |
| `20261213000300_entities_funding.sql` | Phase 1.5: `legal_entities`, `ventures.legal_entity_id`, `funding_programs`, `funding_assessments` and their guards |
| `20261214000100_venture_intelligence.sql` | Phase 2: `opportunity_evaluations`, `validation_experiments`, their guards and RLS. **Not in the phone bundle** (frozen at `20261213000300`); apply with `npm run db:migrate`. |
| `db/local/001_auth_claims_empty_fix.sql` | **Local only.** Makes `auth.uid()`/`auth.role()` tolerate empty claims, matching Supabase |
| `db/local/000_supabase_compat.sql` | **Local only.** Recreates the `auth` schema, `auth.uid()`, `auth.users` and the `anon` / `authenticated` / `service_role` roles so the same migrations run on PGlite or vanilla Postgres. Never applied to Supabase. |

The runner (`src/lib/db/migrate.ts`) records applied versions in `app.schema_migrations`. Each migration runs in its own transaction.

| Database | When migrations run |
|---|---|
| PGlite | Automatically on boot |
| Remote | Only explicitly: `npm run db:migrate` (dry run) then `npm run db:migrate -- --yes`; `npm run db:status` is read-only |

**All migrations are additive.** The runner scans for destructive statements (DROP TABLE/SCHEMA/DATABASE, TRUNCATE, DELETE FROM, DROP COLUMN) and refuses them unless `--allow-destructive` is passed; a unit test asserts no shipped migration contains one.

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

### AI execution controls (Phase 1.5)
| Table | Purpose | Key columns |
|---|---|---|
| `ai_execution_policies` | One row per org (missing row = the same safe defaults) | `emergency_stop`, `emergency_stop_reason`, `paid_monthly_budget_usd` (**default 0**), `require_approval_for_paid_calls` (default true), `approval_threshold_usd` (0), `daily_run_limit` (20), `max_tokens_per_run` (8000), `updated_by` |
| `agents` (added columns) | Per-agent caps; NULL = inherit | `max_runs_per_day`, `max_tokens_per_run` |

### Legal entities & funding (Phase 1.5)
| Table | Purpose | Key columns |
|---|---|---|
| `legal_entities` | The actual applicant (may be an unincorporated founder). **No tax IDs / bank details.** | `entity_type`, `status` (planned/unincorporated/forming/registered/dissolved), jurisdiction, `principal_location`, `is_for_profit` (NULL = unknown), `us_ownership_pct`, `employee_count`, ownership & control notes, `details_verified_by/at`, `verification_basis` |
| `ventures` (added columns) | Applicant link | `legal_entity_id` (composite FK, ON DELETE SET NULL), `ownership_notes` |
| `funding_programs` | Program terms as stated by the official source | `program_type` (12 types), `official_url` (https only), amounts, `takes_equity`, `deadline`, eligibility / structure / ownership / geography / use-of-funds / matching / reporting requirements, `source_status` (unverified/verified/outdated), `source_verified_by/at`, `source_note` |
| `funding_assessments` | Program × venture/applicant | `eligibility_status` (not_assessed/potentially_eligible/needs_confirmation/verified_eligible/ineligible), rationale, open questions, `eligibility_basis`, `eligibility_verified_by/at`, `priority`, `application_status` (identified … submitted_externally/awarded …), `approval_id`, next action |

### Venture intelligence (Phase 2)
| Table | Purpose | Key columns |
|---|---|---|
| `opportunity_evaluations` | Versioned evaluations; never updated in place (UPDATE revoked from `authenticated`) | `opportunity_id`, `version` (unique per opportunity), `business_model`, `criteria` (jsonb: score 1–10 or null, rationale, weight, evidence per criterion), `summary` (jsonb: coverage, evidence quality, confidence, red flags, missing information, recommendation), `weighted_score` (NULL when fewer than 3 criteria are scored), `coverage`, `cost_estimate`, `source` (`rule_based`/`human`/`agent_live`), `agent_run_id`, `created_by` |
| `validation_experiments` | Planned and executed validation experiments | `experiment_type` (8 types), `title`, `hypothesis`, `target_audience`, `method` / `resources` (jsonb arrays), `cost_usd_min/max`, `duration_days`, `success_criteria`, `failure_criteria`, `expected_learning`, `next_decision`, `needs_external_contact`, `needs_spending`, `status` (planned/approved/running/completed/cancelled), `approval_id`, `outcome` (supported/refuted/inconclusive), `results`, `results_recorded_by/at` |

CHECKs: a cost above $0 requires `needs_spending`; `completed` requires an outcome, results and the recorder; `method` is a JSON array.

### GTM & revenue intelligence (Phase 2.1)
Migration `20261215000100_gtm_revenue`. **Not in the phone bundle**: apply with `npm run db:migrate` after the 8 parts (see DEPLOYMENT.md).

| Table | Purpose | Key columns |
|---|---|---|
| `gtm_plans` | One GTM plan per venture (unique `venture_id`) | `business_model` (8 models), `customer` (jsonb: ICP, segments, personas, stakeholders, pains, triggers, wtp, objections, alternatives — each item has `basis` research_backed/assumption/hypothesis and `sources`), `strategy` (jsonb: sections, pricing approach, primary channels), `funnel` (jsonb), `kpis` (jsonb; an actual value needs `asOf`), `source` (`human`/`rule_based`/`agent_live`) |
| `channel_assessments` | One assessment per venture × channel (13 channels) | `scores` (jsonb, 8 criteria rated 1–5), `rationale`, `estimated_cac_usd`, `compensation` (jsonb draft), `status` (idea/assessing/shortlisted/approved/active/paused/rejected), `approval_id`, `source` |
| `distribution_partners` | Potential partners, recorded only | `name`, `partner_type` (10 types), `channel`, `website` (http/https), `audience_notes`, `proposed_compensation` (jsonb draft), `status` (identified/researching/proposal_drafted/approved_to_contact/in_discussion/agreement_signed_externally/declined/inactive), `approval_id` |
| `revenue_models` | Named revenue models; inputs only (metrics are computed on read) | `model_type` (subscription/one_time/usage_based/transaction_fee/marketplace_commission/service/hybrid), `horizon_months` (6–60), `inputs` (jsonb: base/conservative/optimistic), `is_primary` (at most one per venture: partial unique index) |
| `growth_experiments` | Planned and executed growth experiments | `title`, `hypothesis`, `target_segment`, `channel`, `design`, `budget_usd_min/max`, `expected_outcome`, `success_metrics` (jsonb array), `failure_criteria`, `measurement_days`, `next_decision`, `impact` (1–5), `needs_external_execution` (default true), `needs_spending`, `status`, `approval_id`, `outcome`, `results`, `results_recorded_by/at` |

CHECKs mirror `validation_experiments`: a budget above $0 requires `needs_spending`; `completed` requires an outcome, results and the recorder.

### Venture execution (Phase 3)
Migration `20261216000100_venture_execution`. **Not in the phone bundle**: apply with `npm run db:migrate` after the 8 parts (see DEPLOYMENT.md). Every table has composite FKs on `(venture_id, organization_id)`.

| Table | Purpose | Key columns |
|---|---|---|
| `venture_blueprints` | Versioned blueprints (append-only) | `version` (unique per venture), `inputs` (jsonb: capabilities, entities, nonFunctional, platforms, risks, launchMilestones), `content` (jsonb: 16 sections with status, items with basis/source, missing), `completeness` (0–1), `agent_run_id`, `created_by` |
| `venture_deliverables` | Versioned product and operations documents | `category` (product/operations), `kind` (11 product + 7 operations kinds), `version`, `blueprint_id`, `title`, `content` (jsonb: sections, data, missing), `body_md`, `missing_count`, `status` (draft/accepted/superseded), `accepted_by/at`. Content is immutable. |
| `venture_projects` | One MVP workspace per venture | `name`, `status`, `plan` (jsonb: order, levels), `build_number`, `deliverable_set` |
| `project_tasks` | Implementation tasks | `key` (unique per project), `title`, `kind`, `description`, `depends_on` (text[]), `requirement_ids`, `status` (todo/in_progress/blocked/done/cancelled), `blocked_reason`, `completed_by/at` |
| `project_artifacts` | Generated artifacts per build (append-only) | `build_number`, `path` (CHECK: relative, no `..`, text extensions), `kind` (8 kinds), `content` (≤ 200 KB), `sha256`, `bytes`, `scan_status` (`clean` only) |
| `project_check_runs` | Check results (append-only) | `build_number`, `run_type` (static/external), `status` (passed/failed/passed_with_warnings), `report` (jsonb), `external_ref` (https), `notes`, `recorded_by` |
| `launch_attestations` | Human attestations (append-only) | `item_key`, `status` (completed/not_applicable), `note`, `evidence_url`, `attested_by` |
| `launch_assessments` | Versioned launch assessments (append-only) | `version`, `content` (jsonb: items, byArea, counts, blockers), `score`, `launch_ready`, `approval_id` |
| `agent_jobs` | Orchestrated jobs | `pipeline_id`, `step_key`, `agent_key`, `label`, `depends_on`, `state` (9 states), `executor` (rule_based/live_model), `requires_approval`, `approval_id`, `attempts`, `max_attempts`, `next_attempt_at`, `last_error`, `output`, `agent_run_id` |
| `agent_job_events` | Job history (append-only) | `job_id`, `from_state`, `to_state`, `message`, `data`, `actor_id` |

### Execution infrastructure (Phase 3.5)
Migration `20261217000100_execution_infrastructure`. **Not in the phone bundle**: apply with `npm run db:migrate`.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `agent_jobs` (altered) | Worker dispatch and leases | `state` adds `dead_letter`; new `dispatch` (request/worker, fixed once set), `priority`, `timeout_seconds` (10–3600), `locked_by`, `locked_at`, `lease_expires_at`, `heartbeat_at`, `started_at`, `finished_at`, `dead_letter_reason`. End users may only clear lease columns and cannot start a worker job. Claim index on `(state, dispatch, priority, created_at)` |
| `worker_registrations` | Worker processes | `id`, `status`, `concurrency`, `in_flight`, `jobs_succeeded/failed`, `busy_ms`, `heartbeat_at`, `capabilities` (sandbox self-test), `version`. **No org; RLS on with no policy; revoked from `authenticated`**. Read by the service for admins |
| `execution_decisions` | Pre-execution enforcement (append-only) | `job_id`, `action`, `executor`, `allowed`, `retryable`, `checks` (jsonb), `reason`, `decided_by` (request/worker), `actor_id`. End users may insert only `decided_by = 'request'` as themselves |
| `job_attempts` | One row per attempt (append-only) | `attempt`, `worker_id`, `outcome`, `error`, `duration_ms`, `provider`, `model`, `tokens_in/out`, `cost_usd` (NULL = unknown), `cost_status` (no_model_call/known/unknown), `decision_id`. End users: rule-based only |
| `build_runs` | Sandbox runs | `build_number`, `job_id`, `status` (queued/running/passed/failed/timed_out/error/refused/cancelled), `executed`, `provider` (namespace/docker/simulated), `network` (`none` only), `limits`, `commands` (exit codes, capped redacted output), `test_summary`, `workspace_sha256`. CHECK: executed ⇒ provider; simulated ⇒ not executed. End users insert clean queued rows and may only cancel queued ones; finished runs are immutable |
| `quality_evaluations` | 8-dimension evaluations | `subject_type` (deliverable/blueprint/build_run), `evaluator` (rule_based/human/agent_live), `dimensions`, `overall`, `verdict`, `review_status` (starts `pending_review`), `reviewed_by` (= `auth.uid()`), `review_note`. Scores immutable |
| `project_env_vars` | Env variable **names** | `name` (UPPER_SNAKE CHECK), `description`, `required`, `is_secret`. **No value column** |

### Intelligence engine (Phase 4)
Migration `20261218000100_venture_intelligence_engine`. **Not in the phone bundle**: apply with `npm run db:migrate`.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `research_runs` | One research request | `segment`, `hypotheses`, `dimensions`, `mode` (simulated/internal/web), `seed_urls` (web only, ≤ 25), `status` (queued/running/completed/partial/failed/cancelled), `limitations`, `stats`, `synthesis`, `pipeline_id`, unique `(organization_id, idempotency_key)`. End users insert only `queued` rows as themselves and may only cancel |
| `research_sources` | Every source consulted | `url`, `final_url`, `provider`, `kind`, `simulated` (⇔ simulated host), `status`, `http_status`, `robots`, `bytes`, `sha256`, `error`. A retrieved web source needs `robots = 'allowed'`. Select-only for end users |
| `research_findings` | Provenance per finding | `statement`, `quote`, `source_url`, `source_title`, `collected_at`, `dimension`, `classification` (claim/assumption/hypothesis), `stance`, `confidence` (low/medium only), `simulated`, `limitations`, `opportunity_id`, `promoted_evidence_id`. CHECKs: claim ⇒ source; simulated ⇔ simulated host; simulated ⇒ never promoted. Only the worker inserts; content immutable |
| `research_candidates` | Opportunity candidates for review | `title`, `problem_statement`, `finding_ids`, `sources`, `duplicate_of`, `similarity`, `status` (pending_review/accepted/rejected), `opportunity_id`, `reviewed_by` |
| `competitor_profiles` | One profile per competitor per org | unique `(organization_id, normalized_name)`; products, target customers, pricing, positioning, channels, strengths, weaknesses, complaints, differentiation (**analysis**), `last_researched_at`. Backfilled from `competitors`; trigger keeps them in sync |
| `competitor_links` | Many-to-many with opportunities and ventures | exactly one of `opportunity_id` / `venture_id`; `relationship`; `legacy_competitor_id` |
| `competitor_observations` | Facts vs analysis | `kind` (observed/analysis), `aspect`, `statement`, `source_url`, `finding_id`, `simulated`. observed ⇒ source URL and not simulated |
| `customer_problems` | Customer problem database | `segment`, `description`, `personas`, `frequency`/`severity` (default `unknown`), `workaround`, `existing_spend`, `wtp_evidence`, `alternatives`, `evidence_quality`, `validation_status`, `validated_by` (= signed-in user), `source` (manual/research). Research rows cannot claim validated/strong without a validator |
| `customer_problem_links` | Links to opportunities, ventures, experiments, evidence, findings | exactly one target per row; unique per problem/target |
| `decision_recommendations` | Advisory decisions | `decision` (7), `confidence`, `requires_approval` (= consequential), `explanation` (required keys), `basis`, `status` (pending_review/accepted/rejected/superseded), `approval_id`, `reviewed_by`. One pending per subject. Content immutable; accept/reject only by an admin as themselves; accepting a consequential one needs an **approved** approval for the same subject |
| `portfolio_inputs` | Person-entered strategic fit | `strategic_fit` (1–10 or NULL), `rationale` (admin) |
| `knowledge_insights` | Institutional lessons | `kind` (8), `effect`, `scope` (this_venture_only/similar_context/general), `status` (draft/validated/retired), `cases`, `tags`, `experiment_id` (unique). general ⇒ validated and cases ≥ 2 |
| `agent_jobs` (altered) | Research jobs on the worker | `venture_id` nullable; new `research_run_id`; exactly one set; research jobs have no approval. `agent_job_events`/`job_attempts.venture_id` nullable; `execution_decisions.action` adds `research_step` |

### Agent operating system (Stage A)
Migration `20261219000100_agent_operating_system`. **Not in the phone bundle**: apply with `npm run db:migrate`.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `agent_missions` | One unit of agent work under the 13-step contract | `agent_key`, `objective`, `opportunity_id`/`venture_id`, `status` (queued/running/awaiting_children/succeeded/failed/escalated/cancelled), `permissions` (granted tool keys), `completion_criteria`, `max_tool_calls` (1–50), `max_children` (0–5), `max_cost_usd`/`cost_usd` (**CHECK = 0**), `tool_calls_used ≤ max_tool_calls`, `children_spawned ≤ max_children`, `plan`, `result`, `evaluation`, `follow_ups`, `report`, `escalation_reason` (required when escalated), `runtime_version`, `config_version`, `parent_id`/`root_id`/`depth` (0–3). Guard: people insert only queued root missions as themselves and may only cancel; a child must sit one level below its parent under the same root, hold a **subset** of its grants, have no larger budget, work on the same subject, and not repeat an agent+objective already in its chain (loop guard); the child insert increments the parent's `children_spawned`. Terms are fixed once queued; finished missions cannot be reopened |
| `agent_mission_steps` | Append-only trace | `attempt`, `seq`, `step` (13 contract steps + `tool_call`, `delegate`), `status` (ok/skipped/refused/failed), `tool_key`, `summary`, `detail`. Select-only for end users |
| `agent_config_versions` | Immutable agent configuration history | `agent_id`, `version` (unique per agent), `config`, `change_summary`, `created_by`. Written on every configuration change (admin) |
| `agent_jobs` (altered) | Mission jobs on the worker | new `agent_mission_id`; exactly one of `venture_id` / `research_run_id` / `agent_mission_id`; mission jobs have no approval. `execution_decisions.action` adds `agent_mission` |

### AI intelligence (Stage B)
Migration `20261220000100_ai_intelligence`. **Not in the phone bundle**: apply with `npm run db:migrate`.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `ai_models` | Model catalog (model names are data) | `provider` (openai/anthropic/openai_compatible), `model_name` (no whitespace), `label`, `tier` (small/standard/large), `capabilities` ⊆ {json_output, tools, streaming, long_context, reasoning}, `context_window`, `max_output_tokens`, `latency`, `is_local`, `enabled` (default **false**); unique per org+provider+model. Price comes from `model_pricing` (latest `effective_from`); no price = refused. Admin write |
| `ai_routing_rules` | Per-task routing | `task_type` (classification/extraction/planning/synthesis/strategy/quality_review, unique per org), `preferred_model_id`, `fallback_model_ids` (≤ 5), `max_attempts` 1–4, `timeout_ms` 1 000–300 000, `max_output_tokens`. Admin write |
| `ai_usage_limits` | Calls / tokens / USD caps | `scope` (organization/venture/agent/mission; `scope_id` null only for organization), `period` (daily/monthly/total), at least one of `max_calls`, `max_tokens`, `max_cost_usd`. Admin write |
| `ai_invocations` | Ledger of every model call attempt | `status` (reserved/succeeded/failed/refused/invalid_output; reserved ⇔ unfinished), `task_type`, `purpose`, provider/model, `served_model`, `attempt`, `chain_id`, mission/agent/venture/opportunity, token estimate and actuals, `estimated_cost_usd`, `computed_cost_usd`, `actual_cost_usd`, `cost_status` (none/estimated/computed/actual/unknown; refused ⇒ none; unknown ⇒ both costs NULL), `latency_ms`, `error_kind`, `preflight`, `routing`, validated `output` (≤ 200 kB), `request_hash` (no prompt stored). Guard: end users cannot write; finished rows are immutable; identity and estimate fixed at reservation. Select-only for members |
| `ai_evaluations` | Quality result per model synthesis | `verdict` (pass/warn/fail), `dimensions` (nine), `grounding`, `verification_status` (pending_review/accepted/rejected), `reviewed_by`/`reviewed_at`, `review_note` (≥ 3 chars to reject). Guard: the server inserts only `pending_review`; only a person (admin, RLS) records accept/reject, as themselves (`auth.uid()`), once |
| `agent_missions` (altered) | Reasoning mode | `reasoning_mode` (deterministic default / model), fixed once queued (trigger). `agent_mission_steps.step` adds `reasoning` |

### Continuous discovery (Stage C)
Migration `20261221000100_discovery_engine`. Applied to local PGlite and PG16 test databases only. **Not in the phone bundle** and not applied to Supabase.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `discovery_sources` | Scheduled connector configuration | `connector_id` (schedulable connectors only), `label`, `config` (terms / urls / forms), `cadence_minutes`, `enabled`, `next_run_at`, `health` (unknown/healthy/degraded/failing/paused), `consecutive_failures`, `last_error`, `cursor`, `items_seen`, `created_by`. Admin write. Health, cursor and run fields are worker-owned (guard) |
| `discovery_items` | Normalized retrieved items | Unique (org, connector, `external_id`). `url` https, `content_hash` (16 hex), `version`, `first_seen_at`/`last_seen_at`, `published_at`, `source_type`, `license`, `extraction_method`, `origin` (hashed author or repo, never a name), `flags` (e.g. `possible_prompt_injection`), `duplicate_of`, `extraction`. Simulated content refused (check). Worker-only writes (`forbid_end_user_writes`) |
| `discovery_signals` | Problem clusters | Unique (org, `key`). `item_ids`, `origins`, `connectors`, `status` (emerging/candidate), `status_reason`, `metrics` (frequency, independent sources, severity, spending, willingness to pay, market size, competition, validation; each with its basis). Worker-only writes |
| `research_runs` (altered) | Cycles | `mode` adds `discovery`; `discovery_source_id`, `trigger` (schedule/manual), `stages`; at most one active cycle per source (unique partial index) |
| `research_findings` (altered) | Provenance | `discovery_item_id` |
| `research_candidates` (altered) | Discovery candidates | `discovery_signal_id`, `intelligence`, `industry`, `preliminary_score`, `agent_review`, `approval_id`, `research_requested_by/at`; status adds `research_requested`, `merged`. Guard: content fixed; decisions are admin-only; accepting a discovery candidate needs an **approved** approval; decided candidates cannot be reopened |
| `agent_missions` (altered) | Missions on candidates | `candidate_id`; delegated missions inherit it (trigger) |

### Opportunity assessment (Stage D)
Migration `20261222000100_opportunity_assessment`. Applied to local PGlite and PG16 test databases only. **Not in the phone bundle** and not applied to Supabase.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `research_runs` (altered) | Assessment runs | `mode` adds `assessment`; `trigger` adds `discovery`, `follow_up`; `candidate_id` (assessment ⇔ set; deferrable FK); one active assessment per candidate (unique partial index). Guard: an insert needs a discovery candidate in the org; `candidate_id` is immutable |
| `market_statistics` | Cached published statistics | `dataset` (census_cbp, census_naics_titles, usaspending_naics, federal_register_count, sec_company_tickers, sec_company_revenue), `subject`, `vintage`, `value`, `provenance` (must hold url, publisher, license), `run_id`, `retrieved_at`, `expires_at`. Unique (org, dataset, subject, vintage). Org-scoped. Worker-only writes |
| `opportunity_assessments` | Immutable assessment versions | `candidate_id`, `version` (unique per candidate), `run_id`, `profile` (7 business types), `tier`, `commercial_band`, `demand_band`, `assessment` (full output), `inputs` (assumptions and data used). Worker-only inserts; no updates (`forbid_update`) |
| `research_candidates` (altered) | Latest result and assumptions | `tier`, `commercial_band`, `demand_band`, `latest_assessment_id` (deferrable FK), `assessed_at`, `follow_up_at` (worker-owned, guard); `assumptions`, `assumptions_updated_by` (must be `auth.uid()`, analyst+), `assumptions_updated_at` |
| `candidate_outcomes` | Append-only outcomes | `outcome` (approved/rejected/validated/abandoned), `source` (decision/experiment/manual), `reason`, `snapshot` (tier, profile, dimensions, connectors, demand points), `assessment_id`, `recorded_by` (= `auth.uid()`, admin). Immutable |
| `ranking_calibrations` | Proposed weight changes | `status` (proposed → applied/rejected; applied → superseded), `weights`, `proposal` (backtest), `outcomes_count`, `impact`, `proposed_by`, `decided_by` (= `auth.uid()`), `decided_at`. One applied per org; proposal content fixed. Admin |
| `agent_missions` (altered) | Six specialists | `max_children` check widened to 0–6 |

### Opportunity validation and selection (Stage E)
Migration `20261229000100_validation_selection`. Applied to local PGlite and PG16 test databases only. **Not in the phone bundle** and not applied to Supabase.

| Table / change | Purpose | Key columns and guards |
|---|---|---|
| `validation_programmes` | Versioned customer validation plans | `candidate_id`, `version`, `programme` (ICP, hypotheses, questions, template, sample), `assessment_id`, `created_by`. Append-only |
| `validation_decisions` | Validation status history | `decision` (start_validation, pause, resume, ready_for_selection, reject, select_for_pilot, decline_pilot), `from_status`, `to_status`, `reason`, `decided_by` (= `auth.uid()`), `selection_run_id`. Append-only; `select_for_pilot` needs an accepted selection run |
| `customer_interviews` | Structured interview capture | Account label (no names), role, segment, size, problem confirmation, frequency, urgency, budget, authority, spend, cost, statements, objections, attachments (https), `corrects_id`. Signed-in person only; append-only |
| `interview_contacts` | Personal details, separate | `interview_id`, name, email, organization, `consent` (must be true), `consent_note`. RLS: admins only; reads audited; deletable |
| `commercial_evidence` | Payment-evidence ladder | `kind` (7 rungs), `account_label`, `amount_usd`, `period`, `reference`, `verified_by`/`verified_at`. Commitments admin-only with a reference; content fixed once recorded; verify once |
| `competitor_entries` | Recorded alternatives | `name` (unique per candidate), `category` (7), product, target customer, `pricing` + `pricing_source_url` (https, required together), positioning, distribution, strengths, weaknesses, complaints, sources |
| `selection_runs` | Comparisons | `candidate_ids`, `outcome` (pilot_recommended / none_ready), `recommended_candidate_id`, `result`, `weights_versions`, `status` (proposed → accepted/declined/superseded), `decided_by` (= `auth.uid()`, admin) |
| `selection_weights` | Versioned selection weights | `profile`, `version`, `weights`, `proposal` (backtest), `outcomes_count`, `status` (proposed → applied/rejected; applied → superseded). settings.manage |
| `validation_experiments` (altered) | Candidate experiments | `candidate_id`, `conclusion`, new types; guard: `running`/`completed` need an approved approval of the matching type; results by a signed-in person |
| `approvals` (altered) | Linked to candidates | `candidate_id` (deferrable FK); types add `external_communication`, `publishing`, `data_collection` |
| `candidate_outcomes` (altered) | Validation outcomes | `source` adds `validation`; 10 validation outcomes; Stage D calibration excludes them |
| `agent_missions` (altered) | Seven specialists | `max_children` check widened to 0–7 |

`app.is_restoring()` lets organization import (service context only, transaction-local) replay history past insert-time guards.

### Governance
| Table | Purpose | Key columns |
|---|---|---|
| `audit_logs` | **Append-only** activity log | `actor_id`, `actor_type`, `action` (`entity.verb`), `entity_type`, `entity_id`, `summary`, `changes` (field diffs), `metadata` |
| `integrations` | Integration **status** only, with no secrets | `provider`, `enabled`, `config` (non-secret), `notes` |
| `system_settings` | Per-org key/value settings | e.g. `approvals.allow_self_approval`, `currency` |

## Functions and triggers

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
| `app.guard_evidence_verifier` | trigger (hardening) | Evidence verifier must be the signed-in user |
| statement `before truncate` triggers | trigger (hardening) | `audit_logs` / `approval_history` cannot be truncated |
| `app.guard_ai_policy_change` | trigger (AI controls) | Only owners loosen AI limits or release the emergency stop; stamps `updated_by` |
| `app.guard_entity_verifier`, `app.guard_funding_program` | triggers (funding) | Verifiers must be the signed-in user |
| `app.guard_opportunity_evaluation` | trigger (Phase 2) | End users cannot write `source = 'agent_live'`; `created_by` must be the signed-in user |
| `app.guard_validation_experiment` | trigger (Phase 2) | New experiments start `planned`, `approved` or `cancelled`. `approved`/`running`/`completed` with outreach or spending needs an **approved** approval for the **same opportunity** (`external_spending` or `budget_allocation` for spending; those or `other` for contact only). Results only by the signed-in user, never from service context. |
| `app.has_venture_approval(approval, org, venture, types[])` | helper (Phase 2.1) | True when the approval is **approved**, in the same org, for the **same venture**, and of one of the given types |
| `app.guard_gtm_source` | trigger (Phase 2.1) | End users cannot write `source = 'agent_live'` on GTM plans |
| `app.guard_channel_assessment` | trigger (Phase 2.1) | `approved`/`active` needs an approved approval for the same venture (budget_allocation, external_spending, contract_commitment or other) |
| `app.guard_distribution_partner` | trigger (Phase 2.1) | Moving to `approved_to_contact`/`in_discussion` needs an approved approval; `agreement_signed_externally` needs an approved **contract_commitment** |
| `app.guard_growth_experiment` | trigger (Phase 2.1) | New experiments start `planned`, `approved` or `cancelled`; external execution or spending needs an approved approval for the same venture (spending: external_spending or budget_allocation); results only by the signed-in user, never from service context |
| `app.forbid_mutation_except_cascade` | trigger (Phase 3) | Append-only for blueprints, artifacts, check runs, attestations, assessments and job events, except a trusted cascade delete of the venture (`pg_trigger_depth() > 1`) |
| `app.guard_live_source` | trigger (Phase 3) | End users cannot write `agent_live` sources |
| `app.guard_deliverable` | trigger (Phase 3) | Content, kind, version and blueprint are immutable; acceptance only as the signed-in user |
| `app.guard_project_task` | trigger (Phase 3) | Key and dependencies are fixed; `done` only by the signed-in user and only once its dependencies are done or cancelled |
| `app.guard_check_run` | trigger (Phase 3) | External test runs only by the signed-in user |
| `app.guard_launch_attestation` | trigger (Phase 3) | Attestations only in the caller's own name |
| `app.guard_launch_assessment` | trigger (Phase 3) | `launch_ready = true` needs an **approved** `product_launch` approval for the same venture |
| `app.guard_agent_job` | trigger (Phase 3) | Job definition fixed; a `live_model` job can never be `running`; leaving `awaiting_approval` for `ready` needs an approved linked approval |
| `app.guard_research_run` | trigger (Phase 4) | End users insert only queued runs as themselves; their only update is cancelling |
| `app.guard_research_finding` / `guard_research_candidate` | triggers (Phase 4) | Findings are worker-written and immutable; promotion and reviews only as the signed-in user |
| `app.guard_decision_recommendation` | trigger (Phase 4) | Rows start pending; content immutable; accept/reject by an admin as themselves; consequential decisions need an approved approval for the same subject |
| `app.guard_validator_columns` | trigger (Phase 4) | `validated_by` on problems and lessons must be the signed-in user |
| `app.sync_competitor_profile` | trigger (Phase 4) | New `competitors` rows get a profile and link |
| `app.guard_funding_assessment` | trigger (funding) | Verified eligibility needs verified source + verified applicant; submissions need an approved `funding_application` approval |

## RLS summary

| Tables | Select | Insert/Update | Delete |
|---|---|---|---|
| Research: opportunities, categories, tags, assumptions, competitors, evidence, research docs, scores, agent runs/tasks, approvals, cost events, documents | member | analyst+ | analyst+ on deletable link/child tables |
| Configuration: score dimensions, agents, model pricing, spending limits, integrations, system settings, ventures | member | admin+ | admin+ (pricing, limits) |
| `ai_execution_policies` | member | admin+ (loosening: owner, via trigger) | never |
| `legal_entities` | member | admin+ | admin+ |
| `opportunity_evaluations` | member | analyst+ insert (no update) | admin+ |
| `validation_experiments` | member | analyst+ | admin+ |
| `funding_programs`, `funding_assessments` | member | analyst+ | admin+ |
| `gtm_plans`, `channel_assessments`, `distribution_partners`, `revenue_models`, `growth_experiments` | member | analyst+ | admin+ |
| `research_runs`, `competitor_profiles`, `competitor_links`, `competitor_observations`, `customer_problems`, `customer_problem_links`, `knowledge_insights` (insert) | member | analyst+ (guards above) | admin+ (profiles, problems, lessons) |
| `research_sources`, `research_findings` | member | worker only (findings: analyst+ may promote) | never |
| `decision_recommendations` | member | analyst+ (admin decides, via trigger) | never |
| `research_candidates`, `portfolio_inputs`, `knowledge_insights` (update) | member | admin+ | admin+ |
| `user_roles` | member | owner | owner |
| `audit_logs`, `approval_history` | member | own actor only | never |

Note: services authorize *before* writing, so the UI shows clear errors. RLS is the backstop. For example, recording a cost needs admin in the service, while RLS allows analyst+ inserts so that agent runs started by analysts can record their own cost events.

## Seed data

There is no global demo data. Each organization is seeded at creation with:
- the 12 scoring dimensions
- 11 agent definitions (disabled, `not_implemented`). Phase 2.1 added Customer Intelligence, GTM Strategy and Growth Experiment Planning; its migration also adds them to existing organizations.
- the organization spending limit ($1,000/month, 80% alert)
- default settings and integration status rows

No AI policy row is created (the defaults apply: $0 paid AI). No funding programs or legal entities are seeded.

Everything else comes from users.
