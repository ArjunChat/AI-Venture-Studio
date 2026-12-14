-- =============================================================================
-- VentureOS — Migration 20261214000100: Venture Intelligence Engine (additive)
-- =============================================================================
-- Adds two tables; changes no existing table or row.
--
--   opportunity_evaluations  versioned 14-criterion venture evaluations
--   validation_experiments   planned / approved / run validation experiments
--
-- Guard rails enforced by the database:
--   * An evaluation's `source` says who produced it. 'agent_live' (a model
--     draft) can only be written outside an end-user session (the trusted
--     runtime); signed-in users can only write 'rule_based' or 'human'.
--   * An experiment that contacts people or spends money can only be marked
--     approved, running or completed with an APPROVED approval for the same
--     opportunity, of the matching type (external_spending/budget_allocation
--     for spending; those or "other" for contacting people).
--   * Results and outcomes are recorded only by the signed-in user, and only
--     on running/completed experiments: nothing may claim an experiment ran
--     unless a person says so.
--
-- NOT included in supabase/bundle (frozen at 20261213000300). Apply with
--   npm run db:migrate
-- =============================================================================

create table public.opportunity_evaluations (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  opportunity_id    uuid not null,
  version           integer not null check (version >= 1),
  business_model    text not null check (business_model in (
                      'micro_saas', 'b2b_saas', 'workflow_automation', 'vertical_software',
                      'ai_enabled_service', 'service_business', 'marketplace', 'other')),
  -- [{criterion, score (1–10|null), rationale}] — validated by the application.
  criteria          jsonb not null default '[]'::jsonb check (jsonb_typeof(criteria) = 'array'),
  -- Computed summary at save time (weighted score, coverage, confidence…), for listing.
  summary           jsonb not null default '{}'::jsonb check (jsonb_typeof(summary) = 'object'),
  weighted_score    numeric(4, 2) check (weighted_score between 1 and 10),
  coverage          numeric(4, 3) not null default 0 check (coverage between 0 and 1),
  -- Rough build/operating cost estimate entered by a person: {build_usd_min, build_usd_max, monthly_usd, notes}.
  cost_estimate     jsonb check (cost_estimate is null or jsonb_typeof(cost_estimate) = 'object'),
  source            text not null default 'human' check (source in ('rule_based', 'human', 'agent_live')),
  agent_run_id      uuid,
  notes             text check (char_length(notes) <= 10000),
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (id, organization_id),
  unique (opportunity_id, version),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id)
);
create index opportunity_evaluations_org_idx on public.opportunity_evaluations (organization_id, opportunity_id, version desc);

create table public.validation_experiments (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  opportunity_id       uuid not null,
  experiment_type      text not null check (experiment_type in (
                         'customer_discovery', 'competitor_analysis', 'landing_page', 'waitlist',
                         'outreach', 'pricing_test', 'concierge_mvp', 'paid_pilot')),
  title                text not null check (char_length(title) between 3 and 200),
  hypothesis           text not null check (char_length(hypothesis) between 5 and 2000),
  target_audience      text not null check (char_length(target_audience) <= 1000),
  method               jsonb not null default '[]'::jsonb check (jsonb_typeof(method) = 'array'),
  resources            jsonb not null default '[]'::jsonb check (jsonb_typeof(resources) = 'array'),
  est_cost_min_usd     numeric(12, 2) not null default 0 check (est_cost_min_usd >= 0),
  est_cost_max_usd     numeric(12, 2) not null default 0 check (est_cost_max_usd >= 0),
  duration_days        integer check (duration_days between 1 and 365),
  success_criteria     text not null check (char_length(success_criteria) <= 2000),
  failure_criteria     text not null check (char_length(failure_criteria) <= 2000),
  expected_learning    text check (char_length(expected_learning) <= 2000),
  next_decision        text check (char_length(next_decision) <= 2000),
  targets_criteria     text[] not null default '{}',
  needs_external_contact boolean not null default false,
  needs_spending       boolean not null default false,
  status               text not null default 'planned' check (status in ('planned', 'approved', 'running', 'completed', 'cancelled')),
  approval_id          uuid,
  outcome              text check (outcome in ('supported', 'refuted', 'inconclusive')),
  results              text check (char_length(results) <= 10000),
  results_recorded_by  uuid references public.users (id) on delete set null,
  results_recorded_at  timestamptz,
  source               text not null default 'human' check (source in ('rule_based', 'human', 'agent_live')),
  agent_run_id         uuid,
  started_at           timestamptz,
  completed_at         timestamptz,
  created_by           uuid references public.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  check (est_cost_min_usd <= est_cost_max_usd),
  check (needs_spending or est_cost_max_usd = 0),
  check (outcome is null or status = 'completed'),
  check (status <> 'completed' or (outcome is not null and results is not null and results_recorded_by is not null)),
  check ((results is null) or status in ('running', 'completed')),
  check ((results_recorded_at is null) = (results_recorded_by is null))
);
create index validation_experiments_org_idx on public.validation_experiments (organization_id, opportunity_id, status);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger validation_experiments_touch_updated_at before update on public.validation_experiments
  for each row execute function app.touch_updated_at();

-- Evaluations are append-only versions; model drafts only from the trusted runtime.
create or replace function app.guard_opportunity_evaluation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if new.source = 'agent_live' then
      raise exception 'model-drafted evaluations can only be recorded by the agent runtime' using errcode = '42501';
    end if;
    if new.created_by is distinct from auth.uid() then
      raise exception 'evaluations are recorded as the signed-in user' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger opportunity_evaluations_guard before insert on public.opportunity_evaluations
  for each row execute function app.guard_opportunity_evaluation();

create or replace function app.guard_validation_experiment() returns trigger
language plpgsql set search_path = '' as $$
declare
  ok boolean;
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-proposed experiments can only be recorded by the agent runtime' using errcode = '42501';
  end if;

  -- Never insert an experiment that already "ran": it must be planned first.
  if tg_op = 'INSERT' and new.status not in ('planned', 'approved', 'cancelled') then
    raise exception 'new experiments start as planned; record running/completed only after it actually happens' using errcode = '42501';
  end if;

  -- Contacting people or spending money needs an approved approval before it may run.
  if new.status in ('approved', 'running', 'completed')
     and (new.needs_external_contact or new.needs_spending)
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.approval_id is distinct from new.approval_id
          or old.needs_spending is distinct from new.needs_spending or old.needs_external_contact is distinct from new.needs_external_contact) then
    select exists (
      select 1 from public.approvals a
       where a.id = new.approval_id and a.organization_id = new.organization_id and a.status = 'approved'
         and a.opportunity_id = new.opportunity_id
         and (case when new.needs_spending then a.approval_type in ('external_spending', 'budget_allocation')
                   else a.approval_type in ('external_spending', 'budget_allocation', 'other') end)
    ) into ok;
    if not ok then
      raise exception 'this experiment contacts people or spends money: link an APPROVED approval before marking it approved, running or completed' using errcode = '42501';
    end if;
  end if;

  -- Results are a person's record of what happened.
  if new.results_recorded_by is not null
     and (tg_op = 'INSERT' or new.results_recorded_by is distinct from old.results_recorded_by
          or new.results is distinct from old.results or new.outcome is distinct from old.outcome)
     and app.is_end_user_context() and new.results_recorded_by is distinct from auth.uid() then
    raise exception 'experiment results can only be recorded by the signed-in user' using errcode = '42501';
  end if;
  if not app.is_end_user_context() and new.results is not null
     and (tg_op = 'INSERT' or new.results is distinct from old.results) then
    raise exception 'experiment results can only be recorded by a signed-in person' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger validation_experiments_guard before insert or update on public.validation_experiments
  for each row execute function app.guard_validation_experiment();

-- -----------------------------------------------------------------------------
-- Grants (Supabase grants ALL on new tables by default — narrow them)
-- -----------------------------------------------------------------------------
revoke all on public.opportunity_evaluations, public.validation_experiments from anon;
grant select, insert, update, delete on public.opportunity_evaluations, public.validation_experiments to authenticated;
revoke truncate, references, trigger on public.opportunity_evaluations, public.validation_experiments from authenticated;
-- Evaluations are versioned: no in-place edits by users.
revoke update on public.opportunity_evaluations from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
--   opportunity_evaluations : read member; insert analyst+; delete admin+
--   validation_experiments  : read member; write analyst+; delete admin+
-- -----------------------------------------------------------------------------
alter table public.opportunity_evaluations enable row level security;
alter table public.validation_experiments enable row level security;

create policy opportunity_evaluations_select on public.opportunity_evaluations for select to authenticated using (app.is_member(organization_id));
create policy opportunity_evaluations_insert on public.opportunity_evaluations for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy opportunity_evaluations_delete on public.opportunity_evaluations for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy validation_experiments_select on public.validation_experiments for select to authenticated using (app.is_member(organization_id));
create policy validation_experiments_insert on public.validation_experiments for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy validation_experiments_update on public.validation_experiments for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy validation_experiments_delete on public.validation_experiments for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
