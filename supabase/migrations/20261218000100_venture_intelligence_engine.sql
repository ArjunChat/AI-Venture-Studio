-- =============================================================================
-- VentureOS — Migration 20261218000100: Intelligence & decision engine (additive)
-- =============================================================================
-- New tables (no existing row is changed or removed):
--
--   research_runs              a research request (segment, hypotheses, dimensions,
--                              provider mode) executed by the background worker
--   research_sources           every source a run tried: URL, provider, retrieval
--                              time, HTTP status, robots decision, content hash
--   research_findings          sentence-level findings with provenance; never
--                              "verified" (a person verifies by promoting to evidence)
--   research_candidates        synthesized opportunities waiting for human review
--   competitor_profiles        one profile per competitor per organization
--   competitor_links           a profile linked to many opportunities / ventures
--   competitor_observations    observed facts (sourced) vs analysis, kept apart
--   customer_problems          the customer problem database
--   customer_problem_links     problem ↔ opportunity / venture / experiment / evidence / finding
--   decision_recommendations   advance / research more / run experiment / build MVP /
--                              pivot / pause / abandon, with full explanation; drafts
--                              until a person accepts or rejects them
--   portfolio_inputs           human strategic-fit inputs for portfolio comparison
--   knowledge_insights         institutional learning, scoped and validated by people
--
-- Changed (additive): agent_jobs / agent_job_events / job_attempts accept jobs
-- that belong to a research run instead of a venture (exactly one of the two);
-- execution_decisions accepts the 'research_step' action. Existing rows all
-- have a venture and satisfy the new checks.
--
-- Guard rails enforced by the database:
--   * Simulated findings live only on the reserved .invalid host, are never
--     promoted to evidence, and can never be recorded as observed competitor facts.
--   * Findings, sources and candidates are written only by the worker runtime;
--     people can only promote a finding (as themselves) or review a candidate.
--   * A research job never needs (or bypasses) a venture approval.
--   * Recommendations are immutable drafts; only the signed-in reviewer records
--     a decision, and accepting advance / build_mvp / pivot / abandon needs an
--     APPROVED approval for the same subject.
--   * A "general" insight needs validation by a named person and at least two cases.
--
-- NOT included in supabase/bundle (frozen). Apply with npm run db:migrate.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- research_runs
-- -----------------------------------------------------------------------------
create table public.research_runs (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  opportunity_id     uuid,
  venture_id         uuid,
  segment            text not null check (char_length(segment) between 3 and 300),
  hypotheses         jsonb not null default '[]'::jsonb check (jsonb_typeof(hypotheses) = 'array'),
  dimensions         text[] not null default '{}',
  mode               text not null check (mode in ('simulated', 'internal', 'web')),
  seed_urls          text[] not null default '{}',
  known_competitors  text[] not null default '{}',
  max_sources        integer not null default 10 check (max_sources between 1 and 25),
  status             text not null default 'queued' check (status in ('queued', 'running', 'completed', 'partial', 'failed', 'cancelled')),
  pipeline_id        uuid not null,
  idempotency_key    text not null check (char_length(idempotency_key) between 8 and 120),
  limitations        jsonb not null default '[]'::jsonb check (jsonb_typeof(limitations) = 'array'),
  stats              jsonb not null default '{}'::jsonb check (jsonb_typeof(stats) = 'object'),
  synthesis          jsonb check (synthesis is null or jsonb_typeof(synthesis) = 'object'),
  error              text check (char_length(error) <= 4000),
  requested_by       uuid references public.users (id) on delete set null,
  started_at         timestamptz,
  finished_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, idempotency_key),
  check (cardinality(seed_urls) <= 25),
  check (mode = 'web' or cardinality(seed_urls) = 0),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id)
);
create index research_runs_org_idx on public.research_runs (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Jobs can belong to a research run instead of a venture
-- -----------------------------------------------------------------------------
alter table public.agent_jobs alter column venture_id drop not null;
alter table public.agent_jobs add column research_run_id uuid;
alter table public.agent_jobs add constraint agent_jobs_research_run_fk foreign key (research_run_id, organization_id)
  references public.research_runs (id, organization_id) on delete cascade;
alter table public.agent_jobs add constraint agent_jobs_one_subject check (num_nonnulls(venture_id, research_run_id) = 1);
-- Research reads public or internal sources and writes drafts only: it never takes (or skips) a venture approval.
alter table public.agent_jobs add constraint agent_jobs_research_no_approval check (research_run_id is null or (not requires_approval and approval_id is null));
create index agent_jobs_research_idx on public.agent_jobs (research_run_id) where research_run_id is not null;

alter table public.agent_job_events alter column venture_id drop not null;
alter table public.job_attempts alter column venture_id drop not null;

alter table public.execution_decisions drop constraint execution_decisions_action_check;
alter table public.execution_decisions add constraint execution_decisions_action_check check (action in ('pipeline_step', 'sandbox_build', 'research_step'));

-- -----------------------------------------------------------------------------
-- research_sources / research_findings / research_candidates
-- -----------------------------------------------------------------------------
create table public.research_sources (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  run_id             uuid not null,
  url                text not null check (char_length(url) <= 2000 and url ~* '^https?://'),
  final_url          text check (char_length(final_url) <= 2000 and final_url ~* '^https?://'),
  title              text check (char_length(title) <= 500),
  provider           text not null check (provider ~ '^[a-z][a-z0-9_]{1,40}$'),
  kind               text not null check (kind in ('simulated', 'internal', 'web')),
  simulated          boolean not null,
  status             text not null check (status in ('retrieved', 'failed', 'skipped')),
  http_status        integer check (http_status between 100 and 599),
  robots             text not null check (robots in ('allowed', 'disallowed', 'unavailable', 'not_checked', 'not_applicable')),
  bytes              integer check (bytes >= 0),
  sha256             text check (sha256 ~ '^[0-9a-f]{64}$'),
  error              text check (char_length(error) <= 1000),
  findings           integer not null default 0 check (findings >= 0),
  evidence_id        uuid,
  retrieved_at       timestamptz,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  check (simulated = (kind = 'simulated')),
  check (simulated = (url like 'https://simulated-research.ventureos.invalid/%')),
  check (status <> 'retrieved' or retrieved_at is not null),
  check (kind <> 'web' or status <> 'retrieved' or robots = 'allowed'),
  foreign key (run_id, organization_id) references public.research_runs (id, organization_id) on delete cascade,
  foreign key (evidence_id, organization_id) references public.opportunity_evidence (id, organization_id) on delete set null (evidence_id)
);
create index research_sources_run_idx on public.research_sources (run_id);

create table public.research_findings (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  run_id               uuid not null,
  source_id            uuid,
  opportunity_id       uuid,
  statement            text not null check (char_length(statement) between 10 and 2000),
  quote                text not null check (char_length(quote) between 10 and 2000),
  source_url           text check (char_length(source_url) <= 2000 and source_url ~* '^https?://'),
  source_title         text check (char_length(source_title) <= 500),
  dimension            text not null check (dimension in (
                         'underserved_segment', 'recurring_problem', 'inefficient_solution', 'emerging_need', 'workflow_inefficiency',
                         'competitor_weakness', 'pricing_gap', 'regulatory_or_tech_change', 'automation_opportunity', 'scalable_business')),
  category             text not null check (category in (
                         'customer_complaint', 'customer_review', 'community_discussion', 'industry_report', 'market_research',
                         'competitor_analysis', 'pricing', 'search_trend', 'regulatory', 'customer_interview', 'other')),
  -- Never 'verified_fact': only a person verifies, by promoting to opportunity_evidence.
  classification       text not null check (classification in ('claim', 'assumption', 'hypothesis')),
  stance               text not null check (stance in ('supporting', 'contradicting', 'neutral')),
  confidence           text not null check (confidence in ('low', 'medium')),
  simulated            boolean not null,
  provider             text not null check (provider ~ '^[a-z][a-z0-9_]{1,40}$'),
  hypothesis_index     integer check (hypothesis_index between 0 and 50),
  competitor_mentions  text[] not null default '{}',
  limitations          jsonb not null default '[]'::jsonb check (jsonb_typeof(limitations) = 'array'),
  collected_at         timestamptz not null,
  promoted_evidence_id uuid,
  promoted_by          uuid references public.users (id) on delete set null,
  promoted_at          timestamptz,
  created_at           timestamptz not null default now(),
  unique (id, organization_id),
  check (classification <> 'claim' or source_url is not null),
  check (simulated = coalesce(source_url like 'https://simulated-research.ventureos.invalid/%', false)),
  check (not simulated or promoted_evidence_id is null),
  check ((promoted_evidence_id is null) = (promoted_by is null) and (promoted_by is null) = (promoted_at is null)),
  foreign key (run_id, organization_id) references public.research_runs (id, organization_id) on delete cascade,
  foreign key (source_id) references public.research_sources (id) on delete set null,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (promoted_evidence_id, organization_id) references public.opportunity_evidence (id, organization_id) on delete set null (promoted_evidence_id)
);
create index research_findings_run_idx on public.research_findings (run_id, dimension);
create index research_findings_org_idx on public.research_findings (organization_id, opportunity_id);

create table public.research_candidates (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  run_id             uuid not null,
  title              text not null check (char_length(title) between 3 and 200),
  problem_statement  text not null check (char_length(problem_statement) between 5 and 2000),
  segment            text not null check (char_length(segment) <= 300),
  finding_ids        uuid[] not null default '{}',
  sources            integer not null default 0 check (sources >= 0),
  duplicate_of       uuid,
  similarity         numeric(3, 2) check (similarity between 0 and 1),
  status             text not null default 'pending_review' check (status in ('pending_review', 'accepted', 'rejected')),
  opportunity_id     uuid,
  reviewed_by        uuid references public.users (id) on delete set null,
  reviewed_at        timestamptz,
  review_note        text check (char_length(review_note) <= 2000),
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  check (status = 'pending_review' or (reviewed_by is not null and reviewed_at is not null)),
  check (status <> 'accepted' or opportunity_id is not null),
  foreign key (run_id, organization_id) references public.research_runs (id, organization_id) on delete cascade,
  foreign key (duplicate_of, organization_id) references public.opportunities (id, organization_id) on delete set null (duplicate_of),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id)
);
create index research_candidates_org_idx on public.research_candidates (organization_id, status, created_at desc);

-- -----------------------------------------------------------------------------
-- Competitive intelligence
-- -----------------------------------------------------------------------------
create table public.competitor_profiles (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  name               text not null check (char_length(name) between 1 and 160),
  normalized_name    text not null check (char_length(normalized_name) between 1 and 160),
  website            text check (website ~* '^https?://'),
  -- Analysis fields (a person's or the system's synthesis; observations hold the sourced facts).
  description        text check (char_length(description) <= 5000),
  products           text check (char_length(products) <= 2000),
  target_customers   text check (char_length(target_customers) <= 2000),
  pricing            text check (char_length(pricing) <= 2000),
  positioning        text check (char_length(positioning) <= 2000),
  channels           text check (char_length(channels) <= 2000),
  strengths          text check (char_length(strengths) <= 2000),
  weaknesses         text check (char_length(weaknesses) <= 2000),
  complaints         text check (char_length(complaints) <= 2000),
  differentiation    text check (char_length(differentiation) <= 2000),
  last_researched_at timestamptz,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, normalized_name)
);

create table public.competitor_links (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  competitor_id      uuid not null,
  opportunity_id     uuid,
  venture_id         uuid,
  legacy_competitor_id uuid unique references public.competitors (id) on delete set null,
  relationship       text not null default 'direct' check (relationship in ('direct', 'indirect', 'alternative', 'status_quo')),
  notes              text check (char_length(notes) <= 2000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  check (num_nonnulls(opportunity_id, venture_id) = 1),
  foreign key (competitor_id, organization_id) references public.competitor_profiles (id, organization_id) on delete cascade,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create unique index competitor_links_opp_uq on public.competitor_links (competitor_id, opportunity_id) where opportunity_id is not null;
create unique index competitor_links_venture_uq on public.competitor_links (competitor_id, venture_id) where venture_id is not null;

create table public.competitor_observations (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  competitor_id      uuid not null,
  kind               text not null check (kind in ('observed', 'analysis')),
  aspect             text not null check (aspect in ('product', 'pricing', 'customers', 'positioning', 'channels', 'strength', 'weakness', 'complaint', 'differentiation', 'other')),
  statement          text not null check (char_length(statement) between 3 and 2000),
  source_url         text check (char_length(source_url) <= 2000 and source_url ~* '^https?://'),
  finding_id         uuid,
  simulated          boolean not null default false,
  observed_at        timestamptz not null default now(),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  -- An observed fact cites its source, and simulated research is never an observed fact.
  check (kind <> 'observed' or (source_url is not null and not simulated)),
  check (simulated = coalesce(source_url like 'https://simulated-research.ventureos.invalid/%', false)),
  foreign key (competitor_id, organization_id) references public.competitor_profiles (id, organization_id) on delete cascade,
  foreign key (finding_id, organization_id) references public.research_findings (id, organization_id) on delete set null (finding_id)
);
create index competitor_observations_idx on public.competitor_observations (competitor_id, observed_at desc);

-- Backfill: one profile per distinct competitor name per organization; one link per existing row.
insert into public.competitor_profiles (organization_id, name, normalized_name, website, description, pricing, strengths, weaknesses, created_by, created_at)
select distinct on (c.organization_id, lower(btrim(c.name)))
       c.organization_id, btrim(c.name), lower(btrim(c.name)), c.website, c.description, c.pricing_notes, c.strengths, c.weaknesses, c.created_by, c.created_at
  from public.competitors c
 order by c.organization_id, lower(btrim(c.name)), c.created_at;
insert into public.competitor_links (organization_id, competitor_id, opportunity_id, legacy_competitor_id, relationship, created_by, created_at)
select c.organization_id, p.id, c.opportunity_id, c.id, c.competitor_type, c.created_by, c.created_at
  from public.competitors c join public.competitor_profiles p on p.organization_id = c.organization_id and p.normalized_name = lower(btrim(c.name))
on conflict do nothing;

-- Keep new rows of the original per-opportunity table linked to a profile.
create or replace function app.sync_competitor_profile() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_profile uuid;
begin
  insert into public.competitor_profiles (organization_id, name, normalized_name, website, description, pricing, strengths, weaknesses, created_by)
  values (new.organization_id, btrim(new.name), lower(btrim(new.name)), new.website, new.description, new.pricing_notes, new.strengths, new.weaknesses, new.created_by)
  on conflict (organization_id, normalized_name) do nothing;
  select id into v_profile from public.competitor_profiles where organization_id = new.organization_id and normalized_name = lower(btrim(new.name));
  if v_profile is not null then
    insert into public.competitor_links (organization_id, competitor_id, opportunity_id, legacy_competitor_id, relationship, created_by)
    values (new.organization_id, v_profile, new.opportunity_id, new.id, new.competitor_type, new.created_by)
    on conflict do nothing;
  end if;
  return new;
end
$$;
create trigger competitors_sync_profile after insert on public.competitors for each row execute function app.sync_competitor_profile();

-- -----------------------------------------------------------------------------
-- Customer problem database
-- -----------------------------------------------------------------------------
create table public.customer_problems (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  segment            text not null check (char_length(segment) between 2 and 300),
  description        text not null check (char_length(description) between 10 and 2000),
  personas           text[] not null default '{}',
  frequency          text not null default 'unknown' check (frequency in ('daily', 'weekly', 'monthly', 'occasional', 'unknown')),
  severity           text not null default 'unknown' check (severity in ('low', 'medium', 'high', 'unknown')),
  severity_evidence  text check (char_length(severity_evidence) <= 2000),
  workaround         text check (char_length(workaround) <= 2000),
  existing_spend     text check (char_length(existing_spend) <= 1000),
  wtp_evidence       text check (char_length(wtp_evidence) <= 2000),
  alternatives       text check (char_length(alternatives) <= 2000),
  evidence_quality   text not null default 'none' check (evidence_quality in ('none', 'weak', 'moderate', 'strong')),
  validation_status  text not null default 'unvalidated' check (validation_status in ('unvalidated', 'partially_validated', 'validated', 'invalidated')),
  validated_by       uuid references public.users (id) on delete set null,
  validated_at       timestamptz,
  source             text not null default 'human' check (source in ('human', 'research')),
  research_run_id    uuid,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  check (validation_status not in ('validated', 'invalidated') or (validated_by is not null and validated_at is not null)),
  -- Research drafts never claim strong evidence or validation.
  check (source <> 'research' or validated_by is not null or (validation_status = 'unvalidated' and evidence_quality in ('none', 'weak', 'moderate'))),
  foreign key (research_run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (research_run_id)
);
create index customer_problems_org_idx on public.customer_problems (organization_id, created_at desc);

create table public.customer_problem_links (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  problem_id         uuid not null,
  opportunity_id     uuid,
  venture_id         uuid,
  experiment_id      uuid,
  evidence_id        uuid,
  finding_id         uuid,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  check (num_nonnulls(opportunity_id, venture_id, experiment_id, evidence_id, finding_id) = 1),
  foreign key (problem_id, organization_id) references public.customer_problems (id, organization_id) on delete cascade,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (experiment_id, organization_id) references public.validation_experiments (id, organization_id) on delete cascade,
  foreign key (evidence_id, organization_id) references public.opportunity_evidence (id, organization_id) on delete cascade,
  foreign key (finding_id, organization_id) references public.research_findings (id, organization_id) on delete cascade
);
create unique index customer_problem_links_uq on public.customer_problem_links
  (problem_id, coalesce(opportunity_id, venture_id, experiment_id, evidence_id, finding_id));

-- -----------------------------------------------------------------------------
-- Decision recommendations
-- -----------------------------------------------------------------------------
create table public.decision_recommendations (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  subject_type       text not null check (subject_type in ('opportunity', 'venture')),
  opportunity_id     uuid,
  venture_id         uuid,
  decision           text not null check (decision in ('advance', 'research_more', 'run_experiment', 'build_mvp', 'pivot', 'pause', 'abandon')),
  confidence         text not null check (confidence in ('low', 'medium', 'high')),
  requires_approval  boolean not null,
  explanation        jsonb not null check (jsonb_typeof(explanation) = 'object' and explanation ? 'supporting' and explanation ? 'contradicting'
                       and explanation ? 'assumptions' and explanation ? 'missing' and explanation ? 'risks' and explanation ? 'nextAction' and explanation ? 'limitations'),
  basis              jsonb not null default '{}'::jsonb check (jsonb_typeof(basis) = 'object'),
  source             text not null default 'rule_based' check (source in ('rule_based', 'human', 'agent_live')),
  research_run_id    uuid,
  status             text not null default 'pending_review' check (status in ('pending_review', 'accepted', 'rejected', 'superseded')),
  approval_id        uuid,
  reviewed_by        uuid references public.users (id) on delete set null,
  reviewed_at        timestamptz,
  review_note        text check (char_length(review_note) <= 2000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  check ((subject_type = 'opportunity' and opportunity_id is not null and venture_id is null) or (subject_type = 'venture' and venture_id is not null and opportunity_id is null)),
  check (requires_approval = (decision in ('advance', 'build_mvp', 'pivot', 'abandon'))),
  check (status not in ('accepted', 'rejected') or (reviewed_by is not null and reviewed_at is not null)),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (research_run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (research_run_id),
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id)
);
create index decision_recommendations_org_idx on public.decision_recommendations (organization_id, created_at desc);
create unique index decision_recommendations_one_pending on public.decision_recommendations (coalesce(opportunity_id, venture_id)) where status = 'pending_review';

-- -----------------------------------------------------------------------------
-- Portfolio inputs and institutional knowledge
-- -----------------------------------------------------------------------------
create table public.portfolio_inputs (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  opportunity_id     uuid,
  venture_id         uuid,
  strategic_fit      integer check (strategic_fit between 1 and 10),
  rationale          text check (char_length(rationale) <= 2000),
  updated_by         uuid references public.users (id) on delete set null,
  updated_at         timestamptz not null default now(),
  check (num_nonnulls(opportunity_id, venture_id) = 1),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create unique index portfolio_inputs_subject_uq on public.portfolio_inputs (organization_id, coalesce(opportunity_id, venture_id));

create table public.knowledge_insights (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  kind               text not null check (kind in ('experiment', 'failed_hypothesis', 'pricing', 'channel', 'objection', 'competitor_movement', 'mvp_lesson', 'economics')),
  title              text not null check (char_length(title) between 3 and 200),
  body               text check (char_length(body) <= 5000),
  effect             text not null default 'supports' check (effect in ('supports', 'warns')),
  scope              text not null default 'this_venture_only' check (scope in ('this_venture_only', 'similar_context', 'general')),
  status             text not null default 'draft' check (status in ('draft', 'validated', 'retired')),
  cases              integer not null default 1 check (cases between 1 and 1000),
  tags               text[] not null default '{}',
  opportunity_id     uuid,
  venture_id         uuid,
  experiment_id      uuid,
  source_url         text check (char_length(source_url) <= 2000 and source_url ~* '^https?://'),
  validated_by       uuid references public.users (id) on delete set null,
  validated_at       timestamptz,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  check (status <> 'validated' or (validated_by is not null and validated_at is not null)),
  -- Lessons are not applied universally by default.
  check (scope <> 'general' or (status = 'validated' and cases >= 2)),
  check (scope <> 'this_venture_only' or num_nonnulls(opportunity_id, venture_id) >= 1),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  foreign key (experiment_id, organization_id) references public.validation_experiments (id, organization_id) on delete set null (experiment_id)
);
create unique index knowledge_insights_experiment_uq on public.knowledge_insights (experiment_id) where experiment_id is not null;
create index knowledge_insights_org_idx on public.knowledge_insights (organization_id, status, kind);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger research_runs_touch_updated_at before update on public.research_runs for each row execute function app.touch_updated_at();
create trigger competitor_profiles_touch_updated_at before update on public.competitor_profiles for each row execute function app.touch_updated_at();
create trigger customer_problems_touch_updated_at before update on public.customer_problems for each row execute function app.touch_updated_at();
create trigger knowledge_insights_touch_updated_at before update on public.knowledge_insights for each row execute function app.touch_updated_at();

-- People queue runs and may cancel them; results come only from the worker.
create or replace function app.guard_research_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' and (new.status <> 'queued' or new.synthesis is not null or new.stats <> '{}'::jsonb or new.limitations <> '[]'::jsonb
         or new.started_at is not null or new.finished_at is not null or new.requested_by is distinct from auth.uid()) then
      raise exception 'research runs are queued by people and executed only by the background worker' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and not (old.status in ('queued', 'running') and new.status = 'cancelled'
         and new.synthesis is not distinct from old.synthesis and new.stats = old.stats and new.limitations = old.limitations
         and new.segment = old.segment and new.mode = old.mode and new.seed_urls = old.seed_urls and new.hypotheses = old.hypotheses) then
      raise exception 'research results can only be written by the background worker' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger research_runs_guard before insert or update on public.research_runs for each row execute function app.guard_research_run();

-- Findings: written by the worker. A person can only promote a real (non-simulated) finding, as themselves.
create or replace function app.guard_research_finding() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' then
      raise exception 'research findings are recorded only by the research worker' using errcode = '42501';
    end if;
    if new.statement is distinct from old.statement or new.quote is distinct from old.quote or new.source_url is distinct from old.source_url
       or new.classification is distinct from old.classification or new.stance is distinct from old.stance or new.simulated is distinct from old.simulated
       or new.confidence is distinct from old.confidence or new.collected_at is distinct from old.collected_at or new.run_id is distinct from old.run_id then
      raise exception 'research findings are immutable; record evidence instead' using errcode = '42501';
    end if;
    if new.promoted_by is not null and new.promoted_by is distinct from old.promoted_by and new.promoted_by is distinct from auth.uid() then
      raise exception 'a finding is promoted only by the signed-in user' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger research_findings_guard before insert or update on public.research_findings for each row execute function app.guard_research_finding();

create or replace function app.guard_research_candidate() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' then
      raise exception 'candidates are synthesized only by the research worker' using errcode = '42501';
    end if;
    if new.title is distinct from old.title or new.problem_statement is distinct from old.problem_statement or new.finding_ids is distinct from old.finding_ids
       or new.run_id is distinct from old.run_id or new.duplicate_of is distinct from old.duplicate_of then
      raise exception 'candidate content is fixed; accept it and edit the opportunity instead' using errcode = '42501';
    end if;
    if new.status is distinct from old.status and (old.status <> 'pending_review' or new.reviewed_by is distinct from auth.uid()) then
      raise exception 'only the signed-in reviewer can decide a pending candidate' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger research_candidates_guard before insert or update on public.research_candidates for each row execute function app.guard_research_candidate();

create or replace function app.guard_decision_recommendation() returns trigger
language plpgsql set search_path = '' as $$
declare
  ok boolean;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending_review' then
      raise exception 'recommendations start as drafts pending review' using errcode = '42501';
    end if;
    if app.is_end_user_context() and new.source = 'agent_live' then
      raise exception 'model-generated recommendations can only be recorded by the agent runtime' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.decision is distinct from old.decision or new.explanation is distinct from old.explanation or new.basis is distinct from old.basis
     or new.confidence is distinct from old.confidence or new.source is distinct from old.source
     or new.opportunity_id is distinct from old.opportunity_id or new.venture_id is distinct from old.venture_id then
    raise exception 'a recommendation is immutable: generate a new one instead' using errcode = '42501';
  end if;
  if old.status <> 'pending_review' and new.status is distinct from old.status then
    raise exception 'this recommendation was already decided' using errcode = '42501';
  end if;
  if new.status in ('accepted', 'rejected') and new.status is distinct from old.status then
    if not app.is_end_user_context() or new.reviewed_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'admin') then
      raise exception 'only a signed-in admin can accept or reject a recommendation' using errcode = '42501';
    end if;
    if new.status = 'accepted' and new.requires_approval then
      select exists (
        select 1 from public.approvals a
         where a.id = new.approval_id and a.organization_id = new.organization_id and a.status = 'approved'
           and ((new.venture_id is not null and a.venture_id = new.venture_id) or (new.opportunity_id is not null and a.opportunity_id = new.opportunity_id))
           and a.approval_type in ('opportunity_approval', 'venture_creation', 'budget_allocation', 'other')) into ok;
      if not ok then
        raise exception 'accepting this recommendation needs an APPROVED approval for the same subject' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end
$$;
create trigger decision_recommendations_guard before insert or update on public.decision_recommendations for each row execute function app.guard_decision_recommendation();

create or replace function app.guard_validator_columns() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.validated_by is not null
     and (tg_op = 'INSERT' or new.validated_by is distinct from old.validated_by) and new.validated_by is distinct from auth.uid() then
    raise exception 'validation is recorded only by the signed-in user' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger customer_problems_guard before insert or update on public.customer_problems for each row execute function app.guard_validator_columns();
create trigger knowledge_insights_guard before insert or update on public.knowledge_insights for each row execute function app.guard_validator_columns();

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on public.research_runs, public.research_sources, public.research_findings, public.research_candidates, public.competitor_profiles,
  public.competitor_links, public.competitor_observations, public.customer_problems, public.customer_problem_links,
  public.decision_recommendations, public.portfolio_inputs, public.knowledge_insights from anon;
grant select on public.research_sources to authenticated;
grant select, update on public.research_findings, public.research_candidates to authenticated;
grant select, insert, update on public.research_runs, public.decision_recommendations to authenticated;
grant select, insert on public.competitor_observations to authenticated;
grant select, insert, update, delete on public.competitor_profiles, public.competitor_links, public.customer_problems, public.customer_problem_links,
  public.portfolio_inputs, public.knowledge_insights to authenticated;
revoke truncate, references, trigger on public.research_runs, public.research_sources, public.research_findings, public.research_candidates,
  public.competitor_profiles, public.competitor_links, public.competitor_observations, public.customer_problems, public.customer_problem_links,
  public.decision_recommendations, public.portfolio_inputs, public.knowledge_insights from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: read member; write analyst+; decide/delete admin+
-- -----------------------------------------------------------------------------
alter table public.research_runs enable row level security;
alter table public.research_sources enable row level security;
alter table public.research_findings enable row level security;
alter table public.research_candidates enable row level security;
alter table public.competitor_profiles enable row level security;
alter table public.competitor_links enable row level security;
alter table public.competitor_observations enable row level security;
alter table public.customer_problems enable row level security;
alter table public.customer_problem_links enable row level security;
alter table public.decision_recommendations enable row level security;
alter table public.portfolio_inputs enable row level security;
alter table public.knowledge_insights enable row level security;

create policy research_runs_select on public.research_runs for select to authenticated using (app.is_member(organization_id));
create policy research_runs_insert on public.research_runs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy research_runs_update on public.research_runs for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));

create policy research_sources_select on public.research_sources for select to authenticated using (app.is_member(organization_id));
create policy research_findings_select on public.research_findings for select to authenticated using (app.is_member(organization_id));
create policy research_findings_update on public.research_findings for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy research_candidates_select on public.research_candidates for select to authenticated using (app.is_member(organization_id));
-- Accepting a candidate creates an opportunity: admin+ (venture.write).
create policy research_candidates_update on public.research_candidates for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));

create policy competitor_profiles_select on public.competitor_profiles for select to authenticated using (app.is_member(organization_id));
create policy competitor_profiles_insert on public.competitor_profiles for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_profiles_update on public.competitor_profiles for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_profiles_delete on public.competitor_profiles for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
create policy competitor_links_select on public.competitor_links for select to authenticated using (app.is_member(organization_id));
create policy competitor_links_insert on public.competitor_links for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_links_update on public.competitor_links for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_links_delete on public.competitor_links for delete to authenticated using (app.has_min_role(organization_id, 'analyst'));
create policy competitor_observations_select on public.competitor_observations for select to authenticated using (app.is_member(organization_id));
create policy competitor_observations_insert on public.competitor_observations for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy customer_problems_select on public.customer_problems for select to authenticated using (app.is_member(organization_id));
create policy customer_problems_insert on public.customer_problems for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy customer_problems_update on public.customer_problems for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy customer_problems_delete on public.customer_problems for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
create policy customer_problem_links_select on public.customer_problem_links for select to authenticated using (app.is_member(organization_id));
create policy customer_problem_links_insert on public.customer_problem_links for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy customer_problem_links_update on public.customer_problem_links for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy customer_problem_links_delete on public.customer_problem_links for delete to authenticated using (app.has_min_role(organization_id, 'analyst'));

create policy decision_recommendations_select on public.decision_recommendations for select to authenticated using (app.is_member(organization_id));
create policy decision_recommendations_insert on public.decision_recommendations for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
-- Analysts may link an approval request; deciding (accept/reject) is admin+ (approval.decide), enforced by the guard.
create policy decision_recommendations_update on public.decision_recommendations for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));

create policy portfolio_inputs_select on public.portfolio_inputs for select to authenticated using (app.is_member(organization_id));
create policy portfolio_inputs_insert on public.portfolio_inputs for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy portfolio_inputs_update on public.portfolio_inputs for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy portfolio_inputs_delete on public.portfolio_inputs for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy knowledge_insights_select on public.knowledge_insights for select to authenticated using (app.is_member(organization_id));
create policy knowledge_insights_insert on public.knowledge_insights for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
-- Validating, scoping or retiring a lesson changes what future work sees: admin+.
create policy knowledge_insights_update on public.knowledge_insights for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy knowledge_insights_delete on public.knowledge_insights for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
