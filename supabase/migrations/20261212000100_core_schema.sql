-- =============================================================================
-- VentureOS — Migration 0100: core schema
-- =============================================================================
-- Conventions
--   * Every tenant-owned table carries organization_id (NOT NULL) and is
--     protected by RLS (see migration 0200).
--   * Child rows reference parents through composite (id, organization_id)
--     foreign keys so that a row can never point at another tenant's data,
--     even if application code has a bug.
--   * Enumerations are TEXT + CHECK constraints (cheaper to evolve than ENUMs).
--   * Monetary values are numeric; NULL means "not reported", never zero.
--   * JSONB only for genuinely open-ended metadata (agent I/O, audit diffs,
--     non-secret integration config).
-- =============================================================================

create schema if not exists app;
comment on schema app is 'VentureOS private helper functions (not exposed via the Data API).';

-- -----------------------------------------------------------------------------
-- Shared trigger: maintain updated_at
-- -----------------------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- =============================================================================
-- Identity & tenancy
-- =============================================================================
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.users (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null unique check (email = lower(email) and position('@' in email) > 1),
  full_name   text check (char_length(full_name) <= 120),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.user_roles (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  user_id          uuid not null references public.users (id) on delete cascade,
  role             text not null check (role in ('owner', 'admin', 'analyst', 'viewer')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index user_roles_user_idx on public.user_roles (user_id);

-- =============================================================================
-- Opportunity Intelligence
-- =============================================================================
create table public.opportunity_categories (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 80),
  description      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index opportunity_categories_name_uq on public.opportunity_categories (organization_id, lower(name));

create table public.opportunities (
  id                      uuid primary key default gen_random_uuid(),
  organization_id         uuid not null references public.organizations (id) on delete cascade,
  title                   text not null check (char_length(title) between 3 and 160),
  summary                 text check (char_length(summary) <= 2000),
  problem_statement       text check (char_length(problem_statement) <= 5000),
  target_customer         text check (char_length(target_customer) <= 2000),
  customer_segments       text check (char_length(customer_segments) <= 2000),
  pain_points             text check (char_length(pain_points) <= 5000),
  proposed_solution       text check (char_length(proposed_solution) <= 5000),
  monetization_model      text check (char_length(monetization_model) <= 2000),
  market_size_assumptions text check (char_length(market_size_assumptions) <= 5000),
  estimated_tam_usd       numeric(18, 2) check (estimated_tam_usd >= 0),
  research_notes          text check (char_length(research_notes) <= 20000),
  category_id             uuid,
  stage                   text not null default 'inbox' check (stage in (
                            'inbox', 'initial_research', 'problem_validation', 'market_validation',
                            'opportunity_scored', 'awaiting_approval', 'approved', 'rejected',
                            'venture_creation', 'archived')),
  stage_before_archive    text,
  source                  text not null default 'manual' check (source in ('manual', 'agent', 'import', 'referral')),
  discovered_at           date not null default current_date,
  stage_changed_at        timestamptz not null default now(),
  archived_at             timestamptz,
  owner_id                uuid references public.users (id) on delete set null,
  created_by              uuid references public.users (id) on delete set null,
  updated_by              uuid references public.users (id) on delete set null,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  search_vector           tsvector generated always as (
                            to_tsvector('english',
                              coalesce(title, '') || ' ' || coalesce(summary, '') || ' ' ||
                              coalesce(problem_statement, '') || ' ' || coalesce(target_customer, '') || ' ' ||
                              coalesce(pain_points, ''))
                          ) stored,
  unique (id, organization_id),
  foreign key (category_id, organization_id)
    references public.opportunity_categories (id, organization_id) on delete set null (category_id),
  check ((stage = 'archived') = (archived_at is not null))
);
create index opportunities_org_stage_idx on public.opportunities (organization_id, stage);
create index opportunities_org_updated_idx on public.opportunities (organization_id, updated_at desc);
create index opportunities_category_idx on public.opportunities (category_id);
create index opportunities_search_idx on public.opportunities using gin (search_vector);

create table public.opportunity_tags (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 40),
  created_at       timestamptz not null default now(),
  unique (id, organization_id)
);
create unique index opportunity_tags_name_uq on public.opportunity_tags (organization_id, lower(name));

create table public.opportunity_tag_links (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  opportunity_id   uuid not null,
  tag_id           uuid not null,
  created_at       timestamptz not null default now(),
  primary key (opportunity_id, tag_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (tag_id, organization_id) references public.opportunity_tags (id, organization_id) on delete cascade
);
create index opportunity_tag_links_tag_idx on public.opportunity_tag_links (tag_id);

create table public.opportunity_notes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  opportunity_id   uuid not null,
  body             text not null check (char_length(body) between 1 and 10000),
  author_id        uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade
);
create index opportunity_notes_opp_idx on public.opportunity_notes (opportunity_id, created_at desc);

-- Assumptions & hypotheses are first-class so they are never confused with evidence.
create table public.opportunity_assumptions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  opportunity_id     uuid not null,
  statement          text not null check (char_length(statement) between 3 and 2000),
  kind               text not null default 'assumption' check (kind in ('assumption', 'hypothesis')),
  topic              text not null default 'other' check (topic in (
                       'customer', 'problem', 'market_size', 'willingness_to_pay', 'pricing',
                       'competition', 'distribution', 'feasibility', 'regulatory', 'other')),
  status             text not null default 'untested' check (status in ('untested', 'testing', 'validated', 'invalidated')),
  validation_method  text check (char_length(validation_method) <= 2000),
  result_notes       text check (char_length(result_notes) <= 5000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade
);
create index opportunity_assumptions_opp_idx on public.opportunity_assumptions (opportunity_id);

create table public.competitors (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  opportunity_id   uuid not null,
  name             text not null check (char_length(name) between 1 and 160),
  website          text check (website ~* '^https?://'),
  competitor_type  text not null default 'direct' check (competitor_type in ('direct', 'indirect', 'alternative', 'status_quo')),
  description      text check (char_length(description) <= 5000),
  pricing_notes    text check (char_length(pricing_notes) <= 2000),
  strengths        text check (char_length(strengths) <= 2000),
  weaknesses       text check (char_length(weaknesses) <= 2000),
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade
);
create index competitors_opp_idx on public.competitors (opportunity_id);

create table public.opportunity_evidence (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  opportunity_id       uuid not null,
  title                text not null check (char_length(title) between 3 and 200),
  description          text check (char_length(description) <= 5000),
  source_url           text check (source_url ~* '^https?://'),
  source_name          text check (char_length(source_name) <= 200),
  category             text not null check (category in (
                         'customer_complaint', 'customer_review', 'community_discussion', 'industry_report',
                         'market_research', 'competitor_analysis', 'pricing', 'search_trend',
                         'regulatory', 'customer_interview', 'other')),
  -- Epistemic status: keeps verified facts separate from claims, assumptions and hypotheses.
  evidence_status      text not null default 'unverified_claim' check (evidence_status in (
                         'verified_fact', 'unverified_claim', 'assumption', 'hypothesis')),
  collected_at         date not null default current_date,
  customer_segment     text check (char_length(customer_segment) <= 500),
  pain_point           text check (char_length(pain_point) <= 2000),
  observation          text check (char_length(observation) <= 5000),
  confidence           text not null default 'medium' check (confidence in ('low', 'medium', 'high')),
  notes                text check (char_length(notes) <= 10000),
  verified_by          uuid references public.users (id) on delete set null,
  verified_at          timestamptz,
  created_by           uuid references public.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  -- A "verified fact" must cite a source and record who verified it.
  check (evidence_status <> 'verified_fact' or (source_url is not null and verified_by is not null and verified_at is not null))
);
create index opportunity_evidence_opp_idx on public.opportunity_evidence (opportunity_id);
create index opportunity_evidence_org_cat_idx on public.opportunity_evidence (organization_id, category);
create index opportunity_evidence_org_created_idx on public.opportunity_evidence (organization_id, created_at desc);

create table public.research_documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  opportunity_id   uuid,
  title            text not null check (char_length(title) between 3 and 200),
  doc_type         text not null default 'memo' check (doc_type in (
                     'memo', 'interview_notes', 'market_map', 'competitive_landscape', 'research_plan', 'other')),
  status           text not null default 'draft' check (status in ('draft', 'in_review', 'final')),
  content          text not null default '' check (char_length(content) <= 100000),
  author_id        uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade
);
create index research_documents_org_idx on public.research_documents (organization_id, updated_at desc);
create index research_documents_opp_idx on public.research_documents (opportunity_id);

-- =============================================================================
-- Scoring
-- =============================================================================
create table public.opportunity_score_dimensions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key              text not null check (key ~ '^[a-z][a-z0-9_]{1,62}$'),
  name             text not null check (char_length(name) between 2 and 80),
  description      text check (char_length(description) <= 1000),
  -- Guidance shown to scorers. All dimensions are oriented so 10 = most favourable.
  scoring_guidance text check (char_length(scoring_guidance) <= 2000),
  weight           numeric(6, 2) not null default 1 check (weight >= 0 and weight <= 100),
  sort_order       integer not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, key),
  unique (id, organization_id)
);

create table public.opportunity_scores (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  opportunity_id   uuid not null,
  dimension_id     uuid not null,
  score            smallint not null check (score between 1 and 10),
  rationale        text check (char_length(rationale) <= 5000),
  confidence       text not null default 'medium' check (confidence in ('low', 'medium', 'high')),
  scored_by        uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (opportunity_id, dimension_id),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (dimension_id, organization_id) references public.opportunity_score_dimensions (id, organization_id) on delete cascade
);
create index opportunity_scores_opp_idx on public.opportunity_scores (opportunity_id);

create table public.opportunity_score_evidence (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  score_id         uuid not null,
  evidence_id      uuid not null,
  created_at       timestamptz not null default now(),
  primary key (score_id, evidence_id),
  foreign key (score_id, organization_id) references public.opportunity_scores (id, organization_id) on delete cascade,
  foreign key (evidence_id, organization_id) references public.opportunity_evidence (id, organization_id) on delete cascade
);
create index opportunity_score_evidence_evidence_idx on public.opportunity_score_evidence (evidence_id);

-- =============================================================================
-- Venture portfolio
-- =============================================================================
create table public.ventures (
  id                          uuid primary key default gen_random_uuid(),
  organization_id             uuid not null references public.organizations (id) on delete cascade,
  opportunity_id              uuid,
  name                        text not null check (char_length(name) between 2 and 120),
  description                 text check (char_length(description) <= 5000),
  business_model              text check (char_length(business_model) <= 2000),
  target_customer             text check (char_length(target_customer) <= 2000),
  industry                    text check (char_length(industry) <= 120),
  status                      text not null default 'proposed' check (status in (
                                'proposed', 'approved', 'building', 'testing', 'launched',
                                'growing', 'profitable', 'paused', 'closed')),
  product_stage               text not null default 'idea' check (product_stage in (
                                'idea', 'prototype', 'mvp', 'beta', 'general_availability')),
  website                     text check (website ~* '^https?://'),
  -- Reported metrics. NULL = not reported. Never fabricated.
  monthly_revenue_usd         numeric(14, 2) check (monthly_revenue_usd >= 0),
  monthly_operating_cost_usd  numeric(14, 2) check (monthly_operating_cost_usd >= 0),
  customer_count              integer check (customer_count >= 0),
  metrics_as_of               date,
  notes                       text check (char_length(notes) <= 20000),
  launched_at                 date,
  created_by                  uuid references public.users (id) on delete set null,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id)
);
create index ventures_org_status_idx on public.ventures (organization_id, status);
create index ventures_opp_idx on public.ventures (opportunity_id);

create table public.documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  venture_id       uuid,
  opportunity_id   uuid,
  title            text not null check (char_length(title) between 2 and 200),
  doc_type         text not null default 'other' check (doc_type in (
                     'business_plan', 'financial_model', 'pitch_deck', 'legal', 'product_spec', 'research', 'other')),
  url              text check (url ~* '^https?://'),
  -- Reserved for Supabase Storage objects (bucket/path). Not used in Phase 1.
  storage_path     text,
  description      text check (char_length(description) <= 2000),
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade
);
create index documents_venture_idx on public.documents (venture_id);
create index documents_opp_idx on public.documents (opportunity_id);

-- =============================================================================
-- Agents
-- =============================================================================
create table public.agents (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  key                    text not null check (key ~ '^[a-z][a-z0-9_]{1,62}$'),
  name                   text not null check (char_length(name) between 2 and 120),
  description            text check (char_length(description) <= 2000),
  category               text not null check (category in (
                           'market_research', 'problem_detection', 'opportunity_validation',
                           'competitor_intelligence', 'opportunity_scoring', 'product_strategy',
                           'gtm_research', 'financial_analysis', 'other')),
  responsibilities       text check (char_length(responsibilities) <= 5000),
  enabled                boolean not null default false,
  -- Honest capability flag: Phase 1 agents are registered but not implemented.
  implementation_status  text not null default 'not_implemented' check (implementation_status in (
                           'not_implemented', 'in_development', 'implemented')),
  provider               text check (provider in ('openai', 'anthropic', 'openai_compatible')),
  model                  text check (char_length(model) <= 120),
  temperature            numeric(3, 2) check (temperature >= 0 and temperature <= 2),
  max_output_tokens      integer check (max_output_tokens > 0 and max_output_tokens <= 200000),
  system_prompt          text check (char_length(system_prompt) <= 50000),
  monthly_budget_usd     numeric(12, 2) check (monthly_budget_usd >= 0),
  requires_approval      boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (organization_id, key),
  unique (id, organization_id)
);

create table public.agent_runs (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  agent_id            uuid not null,
  status              text not null default 'queued' check (status in ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  mode                text not null default 'dry_run' check (mode in ('dry_run', 'live')),
  trigger             text not null default 'manual' check (trigger in ('manual', 'scheduled', 'workflow', 'api')),
  opportunity_id      uuid,
  venture_id          uuid,
  provider            text,
  model               text,
  input               jsonb not null default '{}'::jsonb,
  output              jsonb,
  error_message       text check (char_length(error_message) <= 5000),
  input_tokens        integer check (input_tokens >= 0),
  output_tokens       integer check (output_tokens >= 0),
  estimated_cost_usd  numeric(14, 6) check (estimated_cost_usd >= 0),
  metadata            jsonb not null default '{}'::jsonb,
  started_at          timestamptz,
  completed_at        timestamptz,
  created_by          uuid references public.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (agent_id, organization_id) references public.agents (id, organization_id) on delete cascade,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  check (completed_at is null or started_at is null or completed_at >= started_at)
);
create index agent_runs_org_created_idx on public.agent_runs (organization_id, created_at desc);
create index agent_runs_agent_idx on public.agent_runs (agent_id, created_at desc);

create table public.agent_run_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  run_id           uuid not null,
  level            text not null default 'info' check (level in ('debug', 'info', 'warn', 'error')),
  message          text not null check (char_length(message) <= 5000),
  data             jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  foreign key (run_id, organization_id) references public.agent_runs (id, organization_id) on delete cascade
);
create index agent_run_events_run_idx on public.agent_run_events (run_id, created_at);

create table public.agent_tasks (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  agent_id         uuid not null,
  run_id           uuid,
  title            text not null check (char_length(title) between 3 and 200),
  description      text check (char_length(description) <= 5000),
  status           text not null default 'pending' check (status in ('pending', 'in_progress', 'done', 'failed', 'cancelled')),
  priority         text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  opportunity_id   uuid,
  venture_id       uuid,
  due_at           timestamptz,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (agent_id, organization_id) references public.agents (id, organization_id) on delete cascade,
  foreign key (run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (run_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id)
);
create index agent_tasks_agent_idx on public.agent_tasks (agent_id, status);

-- =============================================================================
-- Human approvals
-- =============================================================================
create table public.approvals (
  id                              uuid primary key default gen_random_uuid(),
  organization_id                 uuid not null references public.organizations (id) on delete cascade,
  approval_type                   text not null check (approval_type in (
                                    'opportunity_approval', 'venture_creation', 'product_launch', 'budget_allocation',
                                    'external_spending', 'contract_commitment', 'funding_application', 'other')),
  title                           text not null check (char_length(title) between 3 and 200),
  proposed_action                 text not null check (char_length(proposed_action) between 3 and 10000),
  rationale                       text check (char_length(rationale) <= 10000),
  status                          text not null default 'pending' check (status in (
                                    'pending', 'approved', 'rejected', 'changes_requested', 'withdrawn')),
  risk_level                      text not null default 'medium' check (risk_level in ('low', 'medium', 'high', 'critical')),
  estimated_financial_impact_usd  numeric(14, 2),
  opportunity_id                  uuid,
  venture_id                      uuid,
  agent_run_id                    uuid,
  requested_by                    uuid references public.users (id) on delete set null,
  requested_by_agent_id           uuid,
  decided_by                      uuid references public.users (id) on delete set null,
  decided_at                      timestamptz,
  decision_comment                text check (char_length(decision_comment) <= 5000),
  due_at                          timestamptz,
  created_at                      timestamptz not null default now(),
  updated_at                      timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  foreign key (requested_by_agent_id, organization_id) references public.agents (id, organization_id) on delete set null (requested_by_agent_id),
  -- A final decision must record who decided and when.
  check (status not in ('approved', 'rejected') or (decided_at is not null and decided_by is not null))
);
create index approvals_org_status_idx on public.approvals (organization_id, status, created_at desc);
create index approvals_opp_idx on public.approvals (opportunity_id);
create index approvals_venture_idx on public.approvals (venture_id);

create table public.approval_evidence (
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  approval_id      uuid not null,
  evidence_id      uuid not null,
  created_at       timestamptz not null default now(),
  primary key (approval_id, evidence_id),
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete cascade,
  foreign key (evidence_id, organization_id) references public.opportunity_evidence (id, organization_id) on delete cascade
);

-- Append-only decision trail (see triggers in migration 0200).
create table public.approval_history (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  approval_id      uuid not null,
  action           text not null check (action in (
                     'submitted', 'approved', 'rejected', 'changes_requested', 'resubmitted', 'commented', 'withdrawn')),
  from_status      text,
  to_status        text,
  comment          text check (char_length(comment) <= 5000),
  actor_id         uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete cascade
);
create index approval_history_approval_idx on public.approval_history (approval_id, created_at);

-- =============================================================================
-- Finance & cost monitoring
-- =============================================================================
create table public.model_pricing (
  id                          uuid primary key default gen_random_uuid(),
  organization_id             uuid not null references public.organizations (id) on delete cascade,
  provider                    text not null check (char_length(provider) between 2 and 60),
  model                       text not null check (char_length(model) between 1 and 120),
  input_usd_per_million       numeric(12, 4) not null check (input_usd_per_million >= 0),
  output_usd_per_million      numeric(12, 4) not null check (output_usd_per_million >= 0),
  source_note                 text check (char_length(source_note) <= 500),
  effective_from              date not null default current_date,
  created_by                  uuid references public.users (id) on delete set null,
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  unique (organization_id, provider, model, effective_from)
);

create table public.cost_events (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  occurred_at      timestamptz not null default now(),
  cost_category    text not null default 'ai_model' check (cost_category in (
                     'ai_model', 'infrastructure', 'software', 'services', 'marketing', 'other')),
  provider         text not null check (char_length(provider) between 1 and 60),
  model            text check (char_length(model) <= 120),
  usage_type       text not null default 'completion' check (usage_type in (
                     'completion', 'embedding', 'tool_call', 'subscription', 'compute', 'storage', 'other')),
  input_tokens     integer check (input_tokens >= 0),
  output_tokens    integer check (output_tokens >= 0),
  cost_usd         numeric(14, 6) not null check (cost_usd >= 0),
  is_estimate      boolean not null default true,
  source           text not null default 'manual' check (source in ('manual', 'agent_run', 'import')),
  description      text check (char_length(description) <= 1000),
  agent_id         uuid,
  agent_run_id     uuid,
  venture_id       uuid,
  opportunity_id   uuid,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  foreign key (agent_id, organization_id) references public.agents (id, organization_id) on delete set null (agent_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id)
);
create index cost_events_org_time_idx on public.cost_events (organization_id, occurred_at desc);
create index cost_events_agent_idx on public.cost_events (agent_id);
create index cost_events_venture_idx on public.cost_events (venture_id);

create table public.spending_limits (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  scope                text not null default 'organization' check (scope in ('organization', 'provider', 'cost_category')),
  scope_value          text check (char_length(scope_value) <= 60),
  period               text not null default 'monthly' check (period in ('monthly')),
  limit_usd            numeric(14, 2) not null check (limit_usd > 0),
  alert_threshold_pct  smallint not null default 80 check (alert_threshold_pct between 1 and 100),
  is_hard_limit        boolean not null default false,
  created_by           uuid references public.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check ((scope = 'organization') = (scope_value is null))
);
create unique index spending_limits_scope_uq on public.spending_limits (organization_id, scope, coalesce(scope_value, ''), period);

-- =============================================================================
-- Audit, integrations, settings
-- =============================================================================
create table public.audit_logs (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  actor_id         uuid references public.users (id) on delete set null,
  actor_type       text not null default 'user' check (actor_type in ('user', 'agent', 'system')),
  action           text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type      text not null check (char_length(entity_type) <= 60),
  entity_id        uuid,
  summary          text not null check (char_length(summary) <= 1000),
  changes          jsonb,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);
create index audit_logs_org_time_idx on public.audit_logs (organization_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);

create table public.integrations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  provider         text not null check (provider in ('supabase', 'openai', 'anthropic', 'langgraph', 'n8n', 'langfuse')),
  enabled          boolean not null default false,
  -- Non-secret configuration only. Secrets live in environment variables / a secret manager.
  config           jsonb not null default '{}'::jsonb,
  notes            text check (char_length(notes) <= 2000),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, provider)
);

create table public.system_settings (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  key              text not null check (key ~ '^[a-z][a-z0-9_.]{1,80}$'),
  value            jsonb not null,
  updated_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, key)
);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'users', 'user_roles', 'opportunity_categories', 'opportunities', 'opportunity_notes',
    'opportunity_assumptions', 'competitors', 'opportunity_evidence', 'research_documents',
    'opportunity_score_dimensions', 'opportunity_scores', 'ventures', 'documents', 'agents', 'agent_runs',
    'agent_tasks', 'approvals', 'model_pricing', 'spending_limits', 'integrations', 'system_settings'
  ] loop
    execute format('create trigger %I before update on public.%I for each row execute function app.touch_updated_at()',
                   t || '_touch_updated_at', t);
  end loop;
end
$$;
