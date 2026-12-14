-- =============================================================================
-- VentureOS — Migration 20261217000100: Autonomous Execution Infrastructure
-- =============================================================================
-- Additive. Changes no existing row and drops no table or column.
--
--   agent_jobs (extended)  dead_letter state; dispatch mode; lease/lock columns
--                          for background workers; timeout; started/finished
--   worker_registrations   background worker processes (service-only; no org)
--   job_attempts           one append-only row per finished attempt (duration,
--                          provider, tokens, cost — NULL cost means UNKNOWN)
--   execution_decisions    append-only pre-execution enforcement decisions
--   build_runs             sandboxed build/test runs of a project build
--   quality_evaluations    8-dimension evaluations + human review
--   project_env_vars       environment variable NAMES a project needs (no values)
--
-- Workers claim jobs with one atomic UPDATE ... WHERE state = 'ready' over a
-- FOR UPDATE SKIP LOCKED subquery, so two workers can never run the same job.
-- Lease, lock and result columns can only be written by the trusted server
-- (service) context; end users may only clear them.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- agent_jobs: new state + worker columns
-- -----------------------------------------------------------------------------
alter table public.agent_jobs drop constraint agent_jobs_state_check;
alter table public.agent_jobs add constraint agent_jobs_state_check check (state in (
  'pending', 'ready', 'awaiting_approval', 'running', 'succeeded', 'failed', 'retry_scheduled', 'blocked', 'cancelled', 'dead_letter'));

alter table public.agent_jobs
  add column dispatch           text not null default 'request' check (dispatch in ('request', 'worker')),
  add column priority           integer not null default 0 check (priority between -100 and 100),
  add column timeout_seconds    integer not null default 300 check (timeout_seconds between 10 and 3600),
  add column locked_by          text check (char_length(locked_by) <= 200),
  add column locked_at          timestamptz,
  add column lease_expires_at   timestamptz,
  add column heartbeat_at       timestamptz,
  add column started_at         timestamptz,
  add column finished_at        timestamptz,
  add column dead_letter_reason text check (char_length(dead_letter_reason) <= 4000);

create index agent_jobs_claim_idx on public.agent_jobs (dispatch, state, priority desc, created_at) where state in ('ready', 'retry_scheduled', 'running');

create or replace function app.guard_agent_job() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.state = 'running' and (tg_op = 'INSERT' or old.state is distinct from 'running') then
    if new.executor = 'live_model' then
      raise exception 'live-model jobs cannot run: paid AI execution is disabled' using errcode = '42501';
    end if;
    if new.requires_approval and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id,
           array['product_launch', 'budget_allocation', 'external_spending', 'contract_commitment', 'venture_creation', 'other']) then
      raise exception 'this job needs an APPROVED approval for this venture before it can run' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.executor is distinct from old.executor or new.depends_on is distinct from old.depends_on
       or new.step_key is distinct from old.step_key or new.pipeline_id is distinct from old.pipeline_id
       or new.dispatch is distinct from old.dispatch
       or (old.requires_approval and not new.requires_approval)) then
    raise exception 'job definition is fixed once queued' using errcode = '42501';
  end if;
  -- Leases belong to workers. End users can only release them (set NULL).
  if app.is_end_user_context() then
    if (new.locked_by is not null and new.locked_by is distinct from (case when tg_op = 'UPDATE' then old.locked_by end))
       or (new.lease_expires_at is not null and new.lease_expires_at is distinct from (case when tg_op = 'UPDATE' then old.lease_expires_at end))
       or (new.heartbeat_at is not null and new.heartbeat_at is distinct from (case when tg_op = 'UPDATE' then old.heartbeat_at end)) then
      raise exception 'job leases can only be taken by a background worker' using errcode = '42501';
    end if;
    if new.dispatch = 'worker' and new.state = 'running' and (tg_op = 'INSERT' or old.state is distinct from 'running') then
      raise exception 'background jobs are started by a worker, not a request' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

-- -----------------------------------------------------------------------------
-- worker_registrations (infrastructure; not organization data)
-- -----------------------------------------------------------------------------
create table public.worker_registrations (
  id                 text primary key check (id ~ '^[A-Za-z0-9._:-]{3,120}$'),
  hostname           text not null check (char_length(hostname) between 1 and 200),
  pid                integer not null check (pid > 0),
  version            text not null default 'dev' check (char_length(version) <= 60),
  status             text not null default 'starting' check (status in ('starting', 'active', 'draining', 'stopped', 'lost')),
  concurrency        integer not null check (concurrency between 1 and 16),
  capabilities       jsonb not null default '{}'::jsonb check (jsonb_typeof(capabilities) = 'object'),
  in_flight          integer not null default 0 check (in_flight >= 0),
  jobs_succeeded     integer not null default 0 check (jobs_succeeded >= 0),
  jobs_failed        integer not null default 0 check (jobs_failed >= 0),
  busy_ms            bigint not null default 0 check (busy_ms >= 0),
  started_at         timestamptz not null default now(),
  heartbeat_at       timestamptz not null default now(),
  stopped_at         timestamptz
);

-- -----------------------------------------------------------------------------
-- execution_decisions (append-only)
-- -----------------------------------------------------------------------------
create table public.execution_decisions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid,
  job_id             uuid,
  action             text not null check (action in ('pipeline_step', 'sandbox_build')),
  allowed            boolean not null,
  retryable          boolean not null default false,
  checks             jsonb not null default '[]'::jsonb check (jsonb_typeof(checks) = 'array'),
  reason             text not null check (char_length(reason) <= 4000),
  actor_id           uuid references public.users (id) on delete set null,
  decided_by         text not null check (decided_by ~ '^(request|worker:[A-Za-z0-9._:-]{3,120})$'),
  created_at         timestamptz not null default clock_timestamp(),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (job_id, organization_id) references public.agent_jobs (id, organization_id) on delete cascade
);
create index execution_decisions_org_idx on public.execution_decisions (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- job_attempts (append-only; one row per finished attempt)
-- -----------------------------------------------------------------------------
create table public.job_attempts (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  job_id             uuid not null,
  venture_id         uuid not null,
  attempt            integer not null check (attempt >= 1),
  worker_id          text check (char_length(worker_id) <= 200),
  outcome            text not null check (outcome in ('succeeded', 'failed', 'retry_scheduled', 'dead_letter', 'timed_out', 'refused', 'cancelled', 'lost')),
  error              text check (char_length(error) <= 4000),
  started_at         timestamptz not null,
  finished_at        timestamptz not null,
  duration_ms        integer not null check (duration_ms >= 0),
  provider           text not null default 'rule_based' check (provider ~ '^[a-z][a-z0-9_]{1,40}$'),
  model              text check (char_length(model) <= 120),
  tokens_in          integer check (tokens_in >= 0),
  tokens_out         integer check (tokens_out >= 0),
  -- NULL cost with cost_status 'unknown' means unknown — never read it as $0.
  cost_usd           numeric(12, 6) check (cost_usd >= 0),
  cost_status        text not null default 'no_model_call' check (cost_status in ('no_model_call', 'estimated', 'actual', 'unknown')),
  decision_id        uuid,
  created_at         timestamptz not null default clock_timestamp(),
  check (cost_status <> 'no_model_call' or (cost_usd is null or cost_usd = 0)),
  check (cost_status not in ('estimated', 'actual') or cost_usd is not null),
  check (finished_at >= started_at),
  foreign key (job_id, organization_id) references public.agent_jobs (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (decision_id, organization_id) references public.execution_decisions (id, organization_id) on delete set null (decision_id)
);
create index job_attempts_job_idx on public.job_attempts (job_id, attempt);
create index job_attempts_org_idx on public.job_attempts (organization_id, created_at desc);

-- -----------------------------------------------------------------------------
-- build_runs (sandboxed execution of a project build's code and tests)
-- -----------------------------------------------------------------------------
create table public.build_runs (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  project_id         uuid not null,
  build_number       integer not null check (build_number >= 1),
  job_id             uuid,
  status             text not null default 'queued' check (status in ('queued', 'running', 'passed', 'failed', 'timed_out', 'error', 'refused', 'cancelled')),
  -- executed = true only when a real sandbox provider ran the commands.
  executed           boolean not null default false,
  provider           text check (provider in ('namespace', 'docker', 'simulated')),
  network            text not null default 'none' check (network = 'none'),
  limits             jsonb not null default '{}'::jsonb check (jsonb_typeof(limits) = 'object'),
  commands           jsonb not null default '[]'::jsonb check (jsonb_typeof(commands) = 'array'),
  test_summary       jsonb check (test_summary is null or jsonb_typeof(test_summary) = 'object'),
  reason             text check (char_length(reason) <= 4000),
  workspace_sha256   text check (workspace_sha256 ~ '^[0-9a-f]{64}$'),
  files              integer check (files >= 0),
  worker_id          text check (char_length(worker_id) <= 200),
  requested_by       uuid references public.users (id) on delete set null,
  started_at         timestamptz,
  finished_at        timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (not executed or provider is not null),
  check (provider is distinct from 'simulated' or not executed),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (project_id, organization_id) references public.venture_projects (id, organization_id) on delete cascade,
  foreign key (job_id, organization_id) references public.agent_jobs (id, organization_id) on delete set null (job_id)
);
create index build_runs_venture_idx on public.build_runs (organization_id, venture_id, created_at desc);

-- -----------------------------------------------------------------------------
-- quality_evaluations
-- -----------------------------------------------------------------------------
create table public.quality_evaluations (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  subject_type       text not null check (subject_type in ('deliverable', 'blueprint', 'build_run')),
  subject_id         uuid not null,
  evaluator          text not null default 'rule_based' check (evaluator in ('rule_based', 'human', 'agent_live')),
  dimensions         jsonb not null default '[]'::jsonb check (jsonb_typeof(dimensions) = 'array'),
  overall            numeric(4, 2) check (overall between 0 and 1),
  verdict            text not null check (verdict in ('acceptable', 'needs_revision', 'insufficient_evidence')),
  review_status      text not null default 'pending_review' check (review_status in ('pending_review', 'accepted', 'needs_revision', 'rejected')),
  reviewed_by        uuid references public.users (id) on delete set null,
  reviewed_at        timestamptz,
  review_note        text check (char_length(review_note) <= 4000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (review_status = 'pending_review' or reviewed_at is not null),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create index quality_evaluations_subject_idx on public.quality_evaluations (organization_id, subject_type, subject_id, created_at desc);

-- -----------------------------------------------------------------------------
-- project_env_vars (names only — there is deliberately no value column)
-- -----------------------------------------------------------------------------
create table public.project_env_vars (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  project_id         uuid not null,
  name               text not null check (name ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  description        text not null default '' check (char_length(description) <= 500),
  required           boolean not null default true,
  is_secret          boolean not null default false,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (project_id, name),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (project_id, organization_id) references public.venture_projects (id, organization_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger build_runs_touch_updated_at before update on public.build_runs for each row execute function app.touch_updated_at();
create trigger quality_evaluations_touch_updated_at before update on public.quality_evaluations for each row execute function app.touch_updated_at();
create trigger project_env_vars_touch_updated_at before update on public.project_env_vars for each row execute function app.touch_updated_at();
create trigger job_attempts_append_only before update or delete on public.job_attempts for each row execute function app.forbid_mutation_except_cascade();
create trigger execution_decisions_append_only before update or delete on public.execution_decisions for each row execute function app.forbid_mutation_except_cascade();

-- Attempts recorded from a request are rule-based and cost nothing; anything
-- with a provider, model, tokens or cost can only come from the worker runtime.
create or replace function app.guard_job_attempt() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and (new.provider <> 'rule_based' or new.model is not null or new.tokens_in is not null
       or new.tokens_out is not null or new.cost_status <> 'no_model_call' or new.worker_id is not null) then
    raise exception 'model usage and worker attempts can only be recorded by the execution runtime' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger job_attempts_guard before insert on public.job_attempts for each row execute function app.guard_job_attempt();

create or replace function app.guard_execution_decision() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and (new.decided_by <> 'request' or new.actor_id is distinct from auth.uid()) then
    raise exception 'a request can only record its own execution decisions' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger execution_decisions_guard before insert on public.execution_decisions for each row execute function app.guard_execution_decision();

-- End users queue build runs and may cancel a queued one. Results are written
-- only by the worker (service context).
create or replace function app.guard_build_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' and (new.status <> 'queued' or new.executed or new.provider is not null or new.test_summary is not null
         or new.workspace_sha256 is not null or new.commands <> '[]'::jsonb or new.started_at is not null or new.finished_at is not null or new.worker_id is not null) then
      raise exception 'build runs are queued by people and executed only by the sandbox worker' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and not (old.status = 'queued' and new.status = 'cancelled'
         and new.executed = old.executed and new.provider is not distinct from old.provider and new.commands = old.commands
         and new.test_summary is not distinct from old.test_summary and new.workspace_sha256 is not distinct from old.workspace_sha256
         and new.build_number = old.build_number and new.project_id = old.project_id) then
      raise exception 'build run results can only be written by the sandbox worker' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.status in ('passed', 'failed', 'timed_out', 'error', 'refused', 'cancelled') then
    raise exception 'a finished build run is immutable' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger build_runs_guard before insert or update on public.build_runs for each row execute function app.guard_build_run();

-- Evaluations: scores are immutable once recorded; a review decision needs a
-- named person, and only that signed-in person can record it. Model-generated
-- evaluations can only come from the agent runtime and can never review.
create or replace function app.guard_quality_evaluation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.evaluator = 'agent_live' and (tg_op = 'INSERT' or old.evaluator <> 'agent_live') then
    raise exception 'model-generated evaluations can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.review_status <> 'pending_review' then
    raise exception 'evaluations start pending review' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.dimensions is distinct from old.dimensions or new.overall is distinct from old.overall
       or new.verdict is distinct from old.verdict or new.evaluator is distinct from old.evaluator
       or new.subject_id is distinct from old.subject_id or new.subject_type is distinct from old.subject_type) then
    raise exception 'evaluation scores are immutable: record a new evaluation instead' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.review_status is distinct from old.review_status and new.review_status <> 'pending_review' then
    if not app.is_end_user_context() or new.reviewed_by is null or new.reviewed_by is distinct from auth.uid() then
      raise exception 'only the signed-in reviewer can record a review decision' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger quality_evaluations_guard before insert or update on public.quality_evaluations for each row execute function app.guard_quality_evaluation();

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on public.worker_registrations, public.execution_decisions, public.job_attempts, public.build_runs,
  public.quality_evaluations, public.project_env_vars from anon;
-- worker_registrations is infrastructure: no end-user access at all.
revoke all on public.worker_registrations from authenticated;
grant select, insert on public.execution_decisions, public.job_attempts to authenticated;
grant select, insert, update on public.build_runs, public.quality_evaluations to authenticated;
grant select, insert, update, delete on public.project_env_vars to authenticated;
revoke truncate, references, trigger on public.execution_decisions, public.job_attempts, public.build_runs,
  public.quality_evaluations, public.project_env_vars from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.worker_registrations enable row level security;
alter table public.execution_decisions enable row level security;
alter table public.job_attempts enable row level security;
alter table public.build_runs enable row level security;
alter table public.quality_evaluations enable row level security;
alter table public.project_env_vars enable row level security;
-- worker_registrations: RLS on with no policy = deny for every end user.

create policy execution_decisions_select on public.execution_decisions for select to authenticated using (app.is_member(organization_id));
create policy execution_decisions_insert on public.execution_decisions for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy job_attempts_select on public.job_attempts for select to authenticated using (app.is_member(organization_id));
create policy job_attempts_insert on public.job_attempts for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy build_runs_select on public.build_runs for select to authenticated using (app.is_member(organization_id));
create policy build_runs_insert on public.build_runs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy build_runs_update on public.build_runs for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));

create policy quality_evaluations_select on public.quality_evaluations for select to authenticated using (app.is_member(organization_id));
create policy quality_evaluations_insert on public.quality_evaluations for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy quality_evaluations_update on public.quality_evaluations for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));

create policy project_env_vars_select on public.project_env_vars for select to authenticated using (app.is_member(organization_id));
create policy project_env_vars_insert on public.project_env_vars for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy project_env_vars_update on public.project_env_vars for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy project_env_vars_delete on public.project_env_vars for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
