-- =============================================================================
-- VentureOS — Stage E: opportunity validation and venture selection
--
-- Builds on Stages C/D (discovery candidates, assessments). Adds:
--   validation_programmes    versioned ICP, problem hypotheses and interview
--                            guide per candidate (prepared, never sent)
--   validation_decisions     append-only decision history; a candidate's
--                            validation status is its latest decision
--   customer_interviews      interviews a PERSON held and recorded (no contact
--                            details; corrections are new rows)
--   interview_contacts       contact details for an interview: admin-only,
--                            optional, consent recorded, deletable on request
--   commercial_evidence      the willingness-to-pay ladder (interest → revenue);
--                            commitments are admin-recorded with a reference
--   competitor_entries       competitive validation per candidate; a price
--                            requires its https source
--   selection_runs           portfolio comparisons and the pilot
--                            recommendation (or "none ready"), decided by an admin
--   selection_weights        versioned criterion weights; proposals carry a
--                            backtest and only an admin applies one
-- Extends:
--   validation_experiments   may belong to a candidate; new experiment types;
--                            approval gates for publishing, commitments and
--                            personal data, enforced in the guard
--   approvals                candidate_id; types external_communication,
--                            publishing, data_collection
--   candidate_outcomes       validation outcomes (problem confirmed, budget …)
--   agent_missions           the Opportunity analyst coordinates seven
--                            validation specialists (max_children 0–7)
--
-- Nothing here contacts anyone, publishes, spends or commits. NOT included in
-- supabase/bundle (frozen). Apply with npm run db:migrate.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Approvals: new types and a candidate subject
-- -----------------------------------------------------------------------------
alter table public.approvals drop constraint approvals_approval_type_check;
alter table public.approvals add constraint approvals_approval_type_check check (approval_type in (
  'opportunity_approval', 'venture_creation', 'product_launch', 'budget_allocation', 'external_spending', 'contract_commitment',
  'funding_application', 'external_communication', 'publishing', 'data_collection', 'other'));
alter table public.approvals add column candidate_id uuid;
alter table public.approvals add constraint approvals_candidate_fk foreign key (candidate_id, organization_id)
  references public.research_candidates (id, organization_id) on delete set null (candidate_id)
  -- research_candidates.approval_id already references approvals: deferred so
  -- the pair can be loaded in either order (export/import).
  deferrable initially deferred;
create index approvals_candidate_idx on public.approvals (organization_id, candidate_id) where candidate_id is not null;

-- -----------------------------------------------------------------------------
-- validation_experiments: candidate subject, Stage E fields and gates
-- -----------------------------------------------------------------------------
alter table public.validation_experiments alter column opportunity_id drop not null;
alter table public.validation_experiments add column candidate_id uuid;
alter table public.validation_experiments add constraint validation_experiments_candidate_fk foreign key (candidate_id, organization_id)
  references public.research_candidates (id, organization_id) on delete cascade;
alter table public.validation_experiments add constraint validation_experiments_one_subject check (num_nonnulls(opportunity_id, candidate_id) = 1);
create index validation_experiments_candidate_idx on public.validation_experiments (organization_id, candidate_id, status) where candidate_id is not null;

alter table public.validation_experiments drop constraint validation_experiments_experiment_type_check;
alter table public.validation_experiments add constraint validation_experiments_experiment_type_check check (experiment_type in (
  'customer_discovery', 'competitor_analysis', 'landing_page', 'waitlist', 'outreach', 'pricing_test', 'concierge_mvp', 'paid_pilot',
  'problem_survey', 'manual_service_pilot', 'prototype_usability', 'letter_of_intent'));

alter table public.validation_experiments add column objective text check (char_length(objective) <= 2000);
alter table public.validation_experiments add column segment text check (char_length(segment) <= 500);
alter table public.validation_experiments add column sample_size integer check (sample_size between 1 and 100000);
alter table public.validation_experiments add column sample_rationale text check (char_length(sample_rationale) <= 2000);
alter table public.validation_experiments add column evidence_requirements jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_requirements) = 'array');
alter table public.validation_experiments add column risks jsonb not null default '[]'::jsonb check (jsonb_typeof(risks) = 'array');
alter table public.validation_experiments add column pricing jsonb check (pricing is null or (jsonb_typeof(pricing) = 'object' and pg_column_size(pricing) <= 8192));
alter table public.validation_experiments add column conclusion text check (char_length(conclusion) <= 5000);
alter table public.validation_experiments add column needs_publishing boolean not null default false;
alter table public.validation_experiments add column needs_commitment boolean not null default false;
alter table public.validation_experiments add column needs_personal_data boolean not null default false;

-- -----------------------------------------------------------------------------
-- Restoring an export: the importer (service role only) sets a transaction-local
-- flag so rows that already passed these guards when first written can be
-- re-inserted as they were. A signed-in user can never use it.
-- -----------------------------------------------------------------------------
create or replace function app.is_restoring() returns boolean
language sql stable set search_path = '' as $$
  select not app.is_end_user_context() and coalesce(current_setting('app.restoring', true), '') = 'on'
$$;

-- Stage D's assessment-run guard checks the candidate exists at insert time;
-- an import inserts runs before candidates (a deferred FK cycle), so a restore
-- relies on that deferred FK instead. Behaviour is otherwise unchanged.
create or replace function app.guard_assessment_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mode = 'assessment' and tg_op = 'INSERT' and not app.is_restoring() then
    if not exists (select 1 from public.research_candidates c where c.id = new.candidate_id and c.organization_id = new.organization_id and c.discovery_signal_id is not null) then
      raise exception 'an assessment needs a discovery candidate in this organization' using errcode = '23503';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.candidate_id is distinct from old.candidate_id then
    raise exception 'an assessment''s candidate is fixed when it is queued' using errcode = '42501';
  end if;
  return new;
end
$$;

-- Stage A's mission guard counts each delegated child against its parent; a
-- restore re-inserts both, so it would count twice. Unchanged otherwise.
create or replace function app.guard_agent_mission() returns trigger
language plpgsql set search_path = '' as $$
declare
  p public.agent_missions%rowtype;
begin
  -- Restoring an export: rows (and the parent's child count) are inserted as they were.
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if tg_op = 'INSERT' then
    if app.is_end_user_context() and (new.parent_id is not null or new.status <> 'queued' or new.tool_calls_used <> 0 or new.children_spawned <> 0
         or new.result <> '{}'::jsonb or new.evaluation <> '{}'::jsonb or new.follow_ups <> '[]'::jsonb or new.plan <> '[]'::jsonb
         or new.report is not null or new.escalation_reason is not null or new.error is not null
         or new.started_at is not null or new.finished_at is not null or new.created_by is distinct from auth.uid()) then
      raise exception 'people queue root missions; delegated missions and results come only from the agent runtime' using errcode = '42501';
    end if;
    if new.parent_id is not null then
      select * into p from public.agent_missions where id = new.parent_id and organization_id = new.organization_id for update;
      if not found then
        raise exception 'parent mission not found in this organization' using errcode = '23503';
      end if;
      if new.depth <> p.depth + 1 or new.root_id is distinct from coalesce(p.root_id, p.id) then
        raise exception 'a delegated mission sits one level below its parent, under the same root' using errcode = '23514';
      end if;
      if not (new.permissions <@ p.permissions) then
        raise exception 'delegation cannot grant tools the parent mission does not hold' using errcode = '42501';
      end if;
      if new.max_tool_calls > p.max_tool_calls or new.max_children >= greatest(p.max_children, 1) then
        raise exception 'a delegated mission cannot have a larger budget than its parent' using errcode = '23514';
      end if;
      if new.opportunity_id is distinct from p.opportunity_id or new.venture_id is distinct from p.venture_id then
        raise exception 'a delegated mission works on its parent''s subject' using errcode = '23514';
      end if;
      -- No loops: an agent is never handed the same objective by its own descendants.
      if exists (
        with recursive chain as (
          select m.id, m.parent_id, m.agent_key, m.objective from public.agent_missions m where m.id = new.parent_id
          union all
          select m.id, m.parent_id, m.agent_key, m.objective from public.agent_missions m join chain c on m.id = c.parent_id
        )
        select 1 from chain where agent_key = new.agent_key and lower(objective) = lower(new.objective)) then
        raise exception 'delegation loop: % already holds this objective in the chain', new.agent_key using errcode = '23514';
      end if;
      -- Counts against the parent's child budget (CHECK children_spawned <= max_children).
      update public.agent_missions set children_spawned = children_spawned + 1 where id = p.id;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.parent_id is distinct from old.parent_id or new.root_id is distinct from old.root_id or new.depth <> old.depth
     or new.agent_key <> old.agent_key or new.objective <> old.objective or new.permissions <> old.permissions
     or new.max_tool_calls <> old.max_tool_calls or new.max_children <> old.max_children or new.organization_id <> old.organization_id
     or new.created_by is distinct from old.created_by or new.tool_calls_used < old.tool_calls_used then
    raise exception 'a mission''s objective, grants and budget are fixed when it is queued' using errcode = '42501';
  end if;
  if old.status in ('succeeded', 'failed', 'escalated', 'cancelled') and new.status <> old.status then
    raise exception 'a finished mission cannot be reopened' using errcode = '23514';
  end if;
  if app.is_end_user_context() then
    if not (old.status in ('queued', 'running', 'awaiting_children') and new.status = 'cancelled'
         and new.result = old.result and new.evaluation = old.evaluation and new.follow_ups = old.follow_ups and new.plan = old.plan
         and new.report is not distinct from old.report and new.escalation_reason is not distinct from old.escalation_reason
         and new.tool_calls_used = old.tool_calls_used and new.children_spawned = old.children_spawned) then
      raise exception 'mission results can only be written by the agent runtime; people may cancel' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

create or replace function app.guard_validation_experiment() returns trigger
language plpgsql set search_path = '' as $$
declare
  ok boolean;
  gated boolean := new.needs_external_contact or new.needs_spending or new.needs_publishing or new.needs_commitment or new.needs_personal_data;
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-proposed experiments can only be recorded by the agent runtime' using errcode = '42501';
  end if;

  -- Never insert an experiment that already "ran": it must be planned first.
  if tg_op = 'INSERT' and new.status not in ('planned', 'approved', 'cancelled') then
    raise exception 'new experiments start as planned; record running/completed only after it actually happens' using errcode = '42501';
  end if;

  -- The subject and the gates are fixed once the experiment has left planning.
  if tg_op = 'UPDATE' and old.status <> 'planned'
     and (new.opportunity_id is distinct from old.opportunity_id or new.candidate_id is distinct from old.candidate_id
          or new.needs_external_contact < old.needs_external_contact or new.needs_spending < old.needs_spending or new.needs_publishing < old.needs_publishing
          or new.needs_commitment < old.needs_commitment or new.needs_personal_data < old.needs_personal_data) then
    raise exception 'an experiment''s subject and approval gates cannot be relaxed once it has left planning' using errcode = '42501';
  end if;

  -- Contacting people, publishing, spending, committing or collecting personal
  -- data needs an APPROVED approval for the same subject before it may run.
  if new.status in ('approved', 'running', 'completed') and gated
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.approval_id is distinct from new.approval_id
          or old.needs_spending is distinct from new.needs_spending or old.needs_external_contact is distinct from new.needs_external_contact
          or old.needs_publishing is distinct from new.needs_publishing or old.needs_commitment is distinct from new.needs_commitment
          or old.needs_personal_data is distinct from new.needs_personal_data) then
    select exists (
      select 1 from public.approvals a
       where a.id = new.approval_id and a.organization_id = new.organization_id and a.status = 'approved'
         and ((new.opportunity_id is not null and a.opportunity_id = new.opportunity_id) or (new.candidate_id is not null and a.candidate_id = new.candidate_id))
         and (case when new.needs_spending then a.approval_type in ('external_spending', 'budget_allocation')
                   when new.needs_commitment then a.approval_type = 'contract_commitment'
                   else a.approval_type in ('external_spending', 'budget_allocation', 'contract_commitment', 'external_communication', 'publishing', 'data_collection', 'other') end)
    ) into ok;
    if not ok then
      raise exception 'this experiment contacts people, publishes, spends, commits or collects personal data: link an APPROVED approval before marking it approved, running or completed' using errcode = '42501';
    end if;
  end if;

  -- Results are a person's record of what happened.
  if new.results_recorded_by is not null
     and (tg_op = 'INSERT' or new.results_recorded_by is distinct from old.results_recorded_by
          or new.results is distinct from old.results or new.outcome is distinct from old.outcome)
     and app.is_end_user_context() and new.results_recorded_by is distinct from auth.uid() then
    raise exception 'experiment results can only be recorded by the signed-in user' using errcode = '42501';
  end if;
  if not app.is_end_user_context() and (new.results is not null or new.conclusion is not null)
     and (tg_op = 'INSERT' or new.results is distinct from old.results or new.conclusion is distinct from old.conclusion) then
    raise exception 'experiment results can only be recorded by a signed-in person' using errcode = '42501';
  end if;
  return new;
end
$$;

-- -----------------------------------------------------------------------------
-- validation_programmes (versioned, append-only)
-- -----------------------------------------------------------------------------
create table public.validation_programmes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  candidate_id     uuid not null,
  version          integer not null check (version >= 1),
  programme        jsonb not null check (jsonb_typeof(programme) = 'object' and pg_column_size(programme) <= 131072),
  assessment_id    uuid,
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (candidate_id, version),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade,
  foreign key (assessment_id, organization_id) references public.opportunity_assessments (id, organization_id) on delete set null (assessment_id)
);
create index validation_programmes_org_idx on public.validation_programmes (organization_id, candidate_id, version desc);

-- -----------------------------------------------------------------------------
-- validation_decisions (append-only history; latest row = current status)
-- -----------------------------------------------------------------------------
create table public.validation_decisions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  candidate_id     uuid not null,
  decision         text not null check (decision in ('start_validation', 'pause', 'resume', 'ready_for_selection', 'reject', 'select_for_pilot', 'decline_pilot')),
  from_status      text check (from_status in ('under_validation', 'paused', 'ready_for_selection', 'rejected', 'selected_for_pilot')),
  to_status        text not null check (to_status in ('under_validation', 'paused', 'ready_for_selection', 'rejected', 'selected_for_pilot')),
  reason           text not null check (char_length(reason) between 3 and 2000),
  selection_run_id uuid,
  evidence         jsonb not null default '{}'::jsonb check (jsonb_typeof(evidence) = 'object' and pg_column_size(evidence) <= 16384),
  decided_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default clock_timestamp(),
  unique (id, organization_id),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade
);
create index validation_decisions_org_idx on public.validation_decisions (organization_id, candidate_id, created_at desc);

-- -----------------------------------------------------------------------------
-- customer_interviews (no personal details; append-only; corrections are rows)
-- -----------------------------------------------------------------------------
create table public.customer_interviews (
  id                         uuid primary key default gen_random_uuid(),
  organization_id            uuid not null references public.organizations (id) on delete cascade,
  candidate_id               uuid not null,
  experiment_id              uuid,
  corrects_id                uuid,
  interview_date             date not null,
  segment                    text check (char_length(segment) <= 300),
  interviewee_role           text not null check (char_length(interviewee_role) between 2 and 200),
  account_label              text not null check (char_length(account_label) between 1 and 120),
  company_size               text check (char_length(company_size) <= 60),
  problem_confirmed          text not null check (problem_confirmed in ('confirmed', 'partially', 'not_confirmed', 'unclear')),
  frequency                  text not null default 'unknown' check (frequency in ('daily', 'weekly', 'monthly', 'rarely', 'unknown')),
  current_solution           text check (char_length(current_solution) <= 2000),
  existing_spend_usd_per_year numeric(14, 2) check (existing_spend_usd_per_year >= 0),
  problem_cost_usd_per_year  numeric(14, 2) check (problem_cost_usd_per_year >= 0),
  urgency                    text not null default 'unknown' check (urgency in ('high', 'medium', 'low', 'none', 'unknown')),
  budget                     text not null default 'unknown' check (budget in ('has_budget', 'no_budget', 'unknown')),
  authority                  text not null default 'unknown' check (authority in ('decision_maker', 'influencer', 'end_user', 'none', 'unknown')),
  objections                 jsonb not null default '[]'::jsonb check (jsonb_typeof(objections) = 'array'),
  statements                 jsonb not null default '[]'::jsonb check (jsonb_typeof(statements) = 'array'),
  follow_up                  text check (char_length(follow_up) <= 1000),
  attachments                jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  recorded_by                uuid references public.users (id) on delete set null,
  created_at                 timestamptz not null default now(),
  unique (id, organization_id),
  check (pg_column_size(statements) + pg_column_size(objections) + pg_column_size(attachments) <= 65536),
  check (interview_date <= (now() at time zone 'utc')::date + 1),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade,
  foreign key (experiment_id, organization_id) references public.validation_experiments (id, organization_id) on delete set null (experiment_id),
  foreign key (corrects_id, organization_id) references public.customer_interviews (id, organization_id) on delete set null (corrects_id) deferrable initially deferred
);
create index customer_interviews_org_idx on public.customer_interviews (organization_id, candidate_id, interview_date desc);

-- Contact details: optional, admin-only, consent recorded, removable on request.
create table public.interview_contacts (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  interview_id      uuid not null,
  contact_name      text check (char_length(contact_name) <= 200),
  contact_email     text check (char_length(contact_email) <= 320 and (contact_email is null or contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  organization_name text check (char_length(organization_name) <= 200),
  consent           boolean not null check (consent),
  consent_note      text check (char_length(consent_note) <= 1000),
  recorded_by       uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (id, organization_id),
  unique (interview_id),
  check (num_nonnulls(contact_name, contact_email, organization_name) >= 1),
  foreign key (interview_id, organization_id) references public.customer_interviews (id, organization_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- commercial_evidence: the willingness-to-pay ladder
-- -----------------------------------------------------------------------------
create table public.commercial_evidence (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  candidate_id     uuid not null,
  kind             text not null check (kind in ('survey_interest', 'interview_interest', 'stated_wtp', 'letter_of_intent', 'signed_agreement', 'deposit', 'revenue')),
  account_label    text not null check (char_length(account_label) between 1 and 120),
  segment          text check (char_length(segment) <= 300),
  amount_usd       numeric(14, 2) check (amount_usd >= 0),
  period           text check (period in ('one_time', 'monthly', 'annual')),
  description      text not null check (char_length(description) between 3 and 2000),
  reference        text check (char_length(reference) <= 500),
  interview_id     uuid,
  experiment_id    uuid,
  verified         boolean not null default false,
  verified_by      uuid references public.users (id) on delete set null,
  verified_at      timestamptz,
  recorded_by      uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  check ((amount_usd is null) = (period is null)),
  check (kind not in ('letter_of_intent', 'signed_agreement', 'deposit', 'revenue') or reference is not null),
  check (kind not in ('deposit', 'revenue') or amount_usd is not null),
  check (not verified or (verified_by is not null and verified_at is not null)),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade,
  foreign key (interview_id, organization_id) references public.customer_interviews (id, organization_id) on delete set null (interview_id),
  foreign key (experiment_id, organization_id) references public.validation_experiments (id, organization_id) on delete set null (experiment_id)
);
create index commercial_evidence_org_idx on public.commercial_evidence (organization_id, candidate_id, kind);

-- -----------------------------------------------------------------------------
-- competitor_entries: competitive validation per candidate
-- -----------------------------------------------------------------------------
create table public.competitor_entries (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  candidate_id       uuid not null,
  name               text not null check (char_length(name) between 1 and 200),
  category           text not null check (category in ('direct', 'indirect', 'manual_workflow', 'internal_build', 'substitute', 'open_source', 'emerging')),
  product            text check (char_length(product) <= 1000),
  target_customer    text check (char_length(target_customer) <= 500),
  pricing            text check (char_length(pricing) <= 1000),
  pricing_source_url text check (char_length(pricing_source_url) <= 2000 and (pricing_source_url is null or pricing_source_url ~* '^https://')),
  positioning        text check (char_length(positioning) <= 1000),
  distribution       text check (char_length(distribution) <= 1000),
  strengths          jsonb not null default '[]'::jsonb check (jsonb_typeof(strengths) = 'array'),
  weaknesses         jsonb not null default '[]'::jsonb check (jsonb_typeof(weaknesses) = 'array'),
  complaints         jsonb not null default '[]'::jsonb check (jsonb_typeof(complaints) = 'array'),
  sources            text[] not null default '{}' check (cardinality(sources) <= 20),
  researched_at      timestamptz not null default now(),
  recorded_by        uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (candidate_id, name),
  -- Never a price without where it came from.
  check (pricing is null or pricing_source_url is not null),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- selection_weights (versioned) and selection_runs
-- -----------------------------------------------------------------------------
create table public.selection_weights (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  profile          text not null check (profile in ('b2b_saas', 'vertical_saas', 'ai_automation', 'marketplace', 'service_business', 'data_product', 'consumer_software')),
  version          integer not null check (version >= 1),
  status           text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'superseded')),
  weights          jsonb not null check (jsonb_typeof(weights) = 'object' and pg_column_size(weights) <= 4096),
  proposal         jsonb not null check (jsonb_typeof(proposal) = 'object' and pg_column_size(proposal) <= 65536),
  outcomes_count   integer not null check (outcomes_count >= 0),
  note             text check (char_length(note) <= 2000),
  proposed_by      uuid references public.users (id) on delete set null,
  decided_by       uuid references public.users (id) on delete set null,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, profile, version),
  check (status = 'proposed' or decided_at is not null)
);
create unique index selection_weights_one_applied on public.selection_weights (organization_id, profile) where status = 'applied';

create table public.selection_runs (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id) on delete cascade,
  version                  integer not null check (version >= 1),
  candidate_ids            uuid[] not null check (cardinality(candidate_ids) between 0 and 50),
  outcome                  text not null check (outcome in ('pilot_recommended', 'none_ready')),
  recommended_candidate_id uuid,
  result                   jsonb not null check (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 524288),
  weights_versions         jsonb not null default '{}'::jsonb check (jsonb_typeof(weights_versions) = 'object'),
  status                   text not null default 'proposed' check (status in ('proposed', 'accepted', 'declined', 'superseded')),
  decision_comment         text check (char_length(decision_comment) <= 2000),
  created_by               uuid references public.users (id) on delete set null,
  decided_by               uuid references public.users (id) on delete set null,
  decided_at               timestamptz,
  created_at               timestamptz not null default now(),
  unique (id, organization_id),
  check ((outcome = 'pilot_recommended') = (recommended_candidate_id is not null)),
  check (status in ('proposed', 'superseded') or (decided_by is not null and decided_at is not null)),
  check (status <> 'accepted' or outcome = 'pilot_recommended'),
  foreign key (recommended_candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete set null (recommended_candidate_id)
);
create index selection_runs_org_idx on public.selection_runs (organization_id, created_at desc);
alter table public.validation_decisions add constraint validation_decisions_run_fk foreign key (selection_run_id, organization_id)
  references public.selection_runs (id, organization_id) on delete set null (selection_run_id);

-- -----------------------------------------------------------------------------
-- candidate_outcomes: validation outcomes
-- -----------------------------------------------------------------------------
alter table public.candidate_outcomes drop constraint candidate_outcomes_outcome_check;
alter table public.candidate_outcomes add constraint candidate_outcomes_outcome_check check (outcome in (
  'approved', 'validated', 'rejected', 'abandoned',
  'problem_confirmed', 'problem_not_confirmed', 'has_budget', 'lacks_budget', 'willing_to_pay', 'unwilling_to_pay',
  'experiment_succeeded', 'experiment_failed', 'committed_to_pilot', 'rejected_solution'));
alter table public.candidate_outcomes drop constraint candidate_outcomes_source_check;
alter table public.candidate_outcomes add constraint candidate_outcomes_source_check check (source in ('decision', 'experiment', 'manual', 'validation'));

-- -----------------------------------------------------------------------------
-- Agent missions: the Opportunity analyst coordinates seven validation specialists.
-- -----------------------------------------------------------------------------
alter table public.agent_missions drop constraint agent_missions_max_children_check;
alter table public.agent_missions add constraint agent_missions_max_children_check check (max_children between 0 and 7);

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
create or replace function app.guard_validation_record() returns trigger
language plpgsql set search_path = '' as $$
declare
  who uuid;
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if not app.is_end_user_context() then
    -- First-hand evidence is a person's record; the worker and agents never write it.
    if tg_table_name in ('customer_interviews', 'interview_contacts', 'commercial_evidence', 'validation_decisions') then
      raise exception '% is recorded only by a signed-in person', tg_table_name using errcode = '42501';
    end if;
    return new;
  end if;
  who := (to_jsonb(new) ->> (case tg_table_name
    when 'validation_programmes' then 'created_by' when 'validation_decisions' then 'decided_by' when 'selection_runs' then 'created_by'
    when 'selection_weights' then 'proposed_by' else 'recorded_by' end))::uuid;
  if who is distinct from auth.uid() then
    raise exception '% is recorded as the signed-in user', tg_table_name using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function app.guard_commercial_evidence() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if app.is_end_user_context() then
    if tg_op = 'INSERT' then
      if new.kind in ('letter_of_intent', 'signed_agreement', 'deposit', 'revenue') and not app.has_min_role(new.organization_id, 'admin') then
        raise exception 'commitments (letters of intent, agreements, deposits, revenue) are recorded by an admin' using errcode = '42501';
      end if;
      if new.verified then
        raise exception 'evidence is verified after it is recorded, by an admin' using errcode = '42501';
      end if;
    else
      -- The record is fixed; only an admin may mark it verified (once).
      if (to_jsonb(new) - array['verified', 'verified_by', 'verified_at']) is distinct from (to_jsonb(old) - array['verified', 'verified_by', 'verified_at']) then
        raise exception 'commercial evidence is fixed once recorded; record a correction instead' using errcode = '42501';
      end if;
      if old.verified or not new.verified or new.verified_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'admin') then
        raise exception 'only the signed-in admin can verify commercial evidence, once' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end
$$;

create or replace function app.guard_validation_decision() returns trigger
language plpgsql set search_path = '' as $$
declare
  cur text;
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  select d.to_status into cur from public.validation_decisions d where d.candidate_id = new.candidate_id order by d.created_at desc, d.id desc limit 1;
  if new.from_status is distinct from cur then
    raise exception 'the candidate''s validation status changed; reload and decide again' using errcode = '40001';
  end if;
  if not (
       (new.decision = 'start_validation' and cur is null and new.to_status = 'under_validation')
    or (new.decision = 'pause' and cur = 'under_validation' and new.to_status = 'paused')
    or (new.decision = 'resume' and cur in ('paused', 'ready_for_selection', 'rejected') and new.to_status = 'under_validation')
    or (new.decision = 'ready_for_selection' and cur = 'under_validation' and new.to_status = 'ready_for_selection')
    or (new.decision = 'reject' and cur in ('under_validation', 'paused', 'ready_for_selection') and new.to_status = 'rejected')
    or (new.decision = 'select_for_pilot' and cur in ('under_validation', 'ready_for_selection') and new.to_status = 'selected_for_pilot')
    or (new.decision = 'decline_pilot' and cur = 'selected_for_pilot' and new.to_status = 'ready_for_selection')) then
    raise exception 'decision % is not allowed from status %', new.decision, coalesce(cur, 'not under validation') using errcode = '23514';
  end if;
  if app.is_end_user_context() and new.decision in ('ready_for_selection', 'reject', 'select_for_pilot', 'decline_pilot', 'resume')
     and not app.has_min_role(new.organization_id, 'admin') then
    raise exception 'an admin makes selection and rejection decisions' using errcode = '42501';
  end if;
  if new.decision = 'select_for_pilot' and (new.selection_run_id is null or not exists (
       select 1 from public.selection_runs r where r.id = new.selection_run_id and r.organization_id = new.organization_id
          and r.recommended_candidate_id = new.candidate_id and r.status = 'accepted')) then
    raise exception 'a candidate is selected for a pilot only from an accepted selection run that recommends it' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function app.guard_selection_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if app.is_end_user_context() and tg_op = 'UPDATE' then
    if (to_jsonb(new) - array['status', 'decided_by', 'decided_at', 'decision_comment']) is distinct from (to_jsonb(old) - array['status', 'decided_by', 'decided_at', 'decision_comment']) then
      raise exception 'a selection run is fixed; run a new comparison' using errcode = '42501';
    end if;
    if not ((old.status = 'proposed' and new.status in ('accepted', 'declined') and new.decided_by = auth.uid() and app.has_min_role(new.organization_id, 'admin'))
            or (old.status in ('proposed', 'accepted', 'declined') and new.status = 'superseded')) then
      raise exception 'selection runs move proposed → accepted/declined (by the signed-in admin) or to superseded' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' and new.status <> 'proposed' then
    raise exception 'a selection run starts as a proposal' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function app.guard_selection_weights() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' and app.is_restoring() then return new; end if;
  if app.is_end_user_context() then
    if tg_op = 'INSERT' and (new.status <> 'proposed' or new.decided_by is not null or not app.has_min_role(new.organization_id, 'admin')) then
      raise exception 'weights start as a proposal by an admin' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      if new.weights is distinct from old.weights or new.proposal is distinct from old.proposal or new.version <> old.version or new.profile <> old.profile or new.proposed_by is distinct from old.proposed_by then
        raise exception 'a weight version is fixed; propose a new one' using errcode = '42501';
      end if;
      if not ((old.status = 'proposed' and new.status in ('applied', 'rejected') and new.decided_by = auth.uid() and app.has_min_role(new.organization_id, 'admin'))
              or (old.status = 'applied' and new.status = 'superseded')) then
        raise exception 'weights move proposed → applied/rejected (by the signed-in admin) or applied → superseded' using errcode = '42501';
      end if;
    end if;
  elsif tg_op = 'INSERT' or new.weights is distinct from old.weights or (new.status = 'applied' and old.status is distinct from 'applied') then
    -- Agents and the worker never propose or apply weights.
    raise exception 'selection weights are changed only by a signed-in admin' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger validation_programmes_actor before insert on public.validation_programmes for each row execute function app.guard_validation_record();
create trigger validation_programmes_immutable before update or delete on public.validation_programmes for each row execute function app.forbid_mutation_except_cascade();
create trigger validation_decisions_actor before insert on public.validation_decisions for each row execute function app.guard_validation_record();
create trigger validation_decisions_guard before insert on public.validation_decisions for each row execute function app.guard_validation_decision();
create trigger validation_decisions_immutable before update or delete on public.validation_decisions for each row execute function app.forbid_mutation_except_cascade();
create trigger customer_interviews_actor before insert on public.customer_interviews for each row execute function app.guard_validation_record();
create trigger customer_interviews_immutable before update or delete on public.customer_interviews for each row execute function app.forbid_mutation_except_cascade();
create trigger interview_contacts_actor before insert on public.interview_contacts for each row execute function app.guard_validation_record();
create trigger commercial_evidence_actor before insert on public.commercial_evidence for each row execute function app.guard_validation_record();
create trigger commercial_evidence_guard before insert or update on public.commercial_evidence for each row execute function app.guard_commercial_evidence();
create trigger commercial_evidence_no_delete before delete on public.commercial_evidence for each row execute function app.forbid_mutation_except_cascade();
create trigger competitor_entries_actor before insert on public.competitor_entries for each row execute function app.guard_validation_record();
create trigger competitor_entries_touch_updated_at before update on public.competitor_entries for each row execute function app.touch_updated_at();
create trigger selection_runs_actor before insert on public.selection_runs for each row execute function app.guard_validation_record();
create trigger selection_runs_guard before insert or update on public.selection_runs for each row execute function app.guard_selection_run();
create trigger selection_runs_no_delete before delete on public.selection_runs for each row execute function app.forbid_mutation_except_cascade();
create trigger selection_weights_actor before insert on public.selection_weights for each row execute function app.guard_validation_record();
create trigger selection_weights_guard before insert or update on public.selection_weights for each row execute function app.guard_selection_weights();
create trigger selection_weights_no_delete before delete on public.selection_weights for each row execute function app.forbid_mutation_except_cascade();

-- -----------------------------------------------------------------------------
-- Grants and Row Level Security
--   programmes, decisions, interviews, commercial, competitors, runs: read member
--   interview_contacts: admin-only for every operation (personal data)
--   writes: analyst+ (commitments, verification, decisions and weights admin+, in guards)
-- -----------------------------------------------------------------------------
revoke all on public.validation_programmes, public.validation_decisions, public.customer_interviews, public.interview_contacts, public.commercial_evidence,
  public.competitor_entries, public.selection_runs, public.selection_weights from anon;
grant select, insert on public.validation_programmes, public.validation_decisions, public.customer_interviews to authenticated;
grant select, insert, update on public.commercial_evidence, public.selection_runs, public.selection_weights to authenticated;
grant select, insert, update, delete on public.competitor_entries, public.interview_contacts to authenticated;
revoke truncate, references, trigger on public.validation_programmes, public.validation_decisions, public.customer_interviews, public.interview_contacts, public.commercial_evidence,
  public.competitor_entries, public.selection_runs, public.selection_weights from authenticated;

alter table public.validation_programmes enable row level security;
alter table public.validation_decisions enable row level security;
alter table public.customer_interviews enable row level security;
alter table public.interview_contacts enable row level security;
alter table public.commercial_evidence enable row level security;
alter table public.competitor_entries enable row level security;
alter table public.selection_runs enable row level security;
alter table public.selection_weights enable row level security;

create policy validation_programmes_select on public.validation_programmes for select to authenticated using (app.is_member(organization_id));
create policy validation_programmes_insert on public.validation_programmes for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy validation_decisions_select on public.validation_decisions for select to authenticated using (app.is_member(organization_id));
create policy validation_decisions_insert on public.validation_decisions for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy customer_interviews_select on public.customer_interviews for select to authenticated using (app.is_member(organization_id));
create policy customer_interviews_insert on public.customer_interviews for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy interview_contacts_all on public.interview_contacts for all to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy commercial_evidence_select on public.commercial_evidence for select to authenticated using (app.is_member(organization_id));
create policy commercial_evidence_insert on public.commercial_evidence for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy commercial_evidence_update on public.commercial_evidence for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy competitor_entries_select on public.competitor_entries for select to authenticated using (app.is_member(organization_id));
create policy competitor_entries_insert on public.competitor_entries for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_entries_update on public.competitor_entries for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy competitor_entries_delete on public.competitor_entries for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
create policy selection_runs_select on public.selection_runs for select to authenticated using (app.is_member(organization_id));
create policy selection_runs_insert on public.selection_runs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy selection_runs_update on public.selection_runs for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy selection_weights_select on public.selection_weights for select to authenticated using (app.is_member(organization_id));
create policy selection_weights_insert on public.selection_weights for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy selection_weights_update on public.selection_weights for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
