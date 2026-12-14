-- =============================================================================
-- VentureOS — Migration 20261216000100: Venture Creation & Execution (additive)
-- =============================================================================
-- Adds nine venture-scoped tables and five agent registry rows. Changes no
-- existing table definition, row or policy.
--
--   venture_blueprints     immutable, versioned blueprint snapshots (+ the human inputs used)
--   venture_deliverables   versioned product-development and operations documents
--   venture_projects       one MVP workspace per venture (implementation plan)
--   project_tasks          implementation tasks with dependencies
--   project_artifacts      generated text artifacts (immutable, secret-scanned, path-checked)
--   project_check_runs     static check reports and human-recorded external test runs
--   launch_attestations    append-only human attestations for launch items
--   launch_assessments     immutable launch-readiness snapshots
--   agent_jobs             orchestrated agent jobs (state, dependencies, retries, approvals)
--   agent_job_events       append-only execution history of agent jobs
--
-- Guard rails enforced by the database:
--   * Blueprints, artifacts, check runs, assessments, attestations and job
--     events cannot be edited by end users (deleted only with their venture).
--   * Deliverable content is immutable; only a signed-in person can accept one.
--   * Artifacts must be "clean" (no secret findings), within 200 KB, with a
--     safe relative path.
--   * External test results and launch attestations are recorded only by the
--     signed-in user, in their own name.
--   * A task can be marked done only by a signed-in person, after its
--     dependencies are done.
--   * A launch assessment can say launch-ready only with an APPROVED
--     product_launch approval for the same venture.
--   * A job that requires approval cannot run without an APPROVED approval for
--     the same venture; live-model jobs can never run (paid AI disabled).
--   * 'agent_live' content can only be written by the trusted runtime.
--
-- NOT included in supabase/bundle (frozen at 20261213000300). Apply with
--   npm run db:migrate
-- =============================================================================

-- Append-only for end users, except deletes cascading from the parent venture.
create or replace function app.forbid_mutation_except_cascade() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and not (tg_op = 'DELETE' and pg_trigger_depth() > 1) then
    raise exception '% is append-only', tg_table_name using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create or replace function app.guard_live_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-generated content can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  return new;
end
$$;

create table public.venture_blueprints (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  venture_id        uuid not null,
  version           integer not null check (version >= 1),
  inputs            jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object'),
  content           jsonb not null check (jsonb_typeof(content) = 'object'),
  completeness      numeric(4, 3) not null check (completeness between 0 and 1),
  source            text not null default 'rule_based' check (source in ('rule_based', 'human', 'agent_live')),
  agent_run_id      uuid,
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id, version),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id)
);
create index venture_blueprints_org_idx on public.venture_blueprints (organization_id, venture_id, version desc);

create table public.venture_deliverables (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  venture_id        uuid not null,
  blueprint_id      uuid,
  category          text not null check (category in ('product', 'operations')),
  kind              text not null check (kind in (
                      'prd', 'functional_requirements', 'user_stories', 'acceptance_criteria', 'user_journeys',
                      'database_schema', 'api_spec', 'architecture', 'ui_spec', 'task_breakdown', 'testing_strategy',
                      'sop', 'onboarding_workflow', 'support_procedures', 'operating_checklists', 'sales_process',
                      'partnership_process', 'knowledge_base')),
  version           integer not null check (version >= 1),
  title             text not null check (char_length(title) between 2 and 200),
  content           jsonb not null check (jsonb_typeof(content) = 'object'),
  body_md           text not null check (char_length(body_md) <= 400000),
  missing_count     integer not null default 0 check (missing_count >= 0),
  status            text not null default 'draft' check (status in ('draft', 'accepted', 'superseded')),
  accepted_by       uuid references public.users (id) on delete set null,
  accepted_at       timestamptz,
  source            text not null default 'rule_based' check (source in ('rule_based', 'human', 'agent_live')),
  agent_run_id      uuid,
  created_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id, kind, version),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (blueprint_id, organization_id) references public.venture_blueprints (id, organization_id) on delete set null (blueprint_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  check ((status = 'accepted') = (accepted_by is not null and accepted_at is not null) or status = 'superseded'),
  check ((category = 'product') = (kind in ('prd', 'functional_requirements', 'user_stories', 'acceptance_criteria', 'user_journeys',
                      'database_schema', 'api_spec', 'architecture', 'ui_spec', 'task_breakdown', 'testing_strategy')))
);
create index venture_deliverables_org_idx on public.venture_deliverables (organization_id, venture_id, kind, version desc);

create table public.venture_projects (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  name               text not null check (char_length(name) between 2 and 200),
  status             text not null default 'planning' check (status in ('planning', 'building', 'on_hold', 'ready_for_review')),
  plan               jsonb not null default '{}'::jsonb check (jsonb_typeof(plan) = 'object'),
  deliverable_set    jsonb not null default '{}'::jsonb check (jsonb_typeof(deliverable_set) = 'object'),
  build_number       integer not null default 0 check (build_number >= 0),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);

create table public.project_tasks (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  project_id         uuid not null,
  venture_id         uuid not null,
  key                text not null check (key ~ '^T-[a-z0-9-]{1,60}$'),
  title              text not null check (char_length(title) between 2 and 200),
  kind               text not null check (kind in ('setup', 'database', 'auth', 'api', 'ui', 'feature', 'billing', 'analytics', 'testing', 'readiness')),
  description        text not null check (char_length(description) <= 4000),
  depends_on         text[] not null default '{}',
  requirement_ids    text[] not null default '{}',
  status             text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'done', 'cancelled')),
  blocked_reason     text check (char_length(blocked_reason) <= 2000),
  assignee_id        uuid references public.users (id) on delete set null,
  completed_by       uuid references public.users (id) on delete set null,
  completed_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (project_id, key),
  foreign key (project_id, organization_id) references public.venture_projects (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  check ((status = 'done') = (completed_by is not null and completed_at is not null)),
  check (status <> 'blocked' or blocked_reason is not null)
);
create index project_tasks_org_idx on public.project_tasks (organization_id, venture_id, status);

create table public.project_artifacts (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  project_id         uuid not null,
  venture_id         uuid not null,
  build_number       integer not null check (build_number >= 1),
  path               text not null check (
                       char_length(path) between 1 and 200 and path ~ '^[A-Za-z0-9._/-]+$'
                       and left(path, 1) <> '/' and path !~ '(^|/)\.\.?(/|$)' and path !~ '//'),
  kind               text not null check (kind in ('plan', 'migration', 'api_spec', 'test_spec', 'instructions', 'config_template', 'code', 'report')),
  content            text not null check (octet_length(content) <= 200000),
  sha256             text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes              integer not null check (bytes between 0 and 200000),
  -- Only artifacts that passed the secret scan are stored.
  scan_status        text not null default 'clean' check (scan_status = 'clean'),
  traces             text[] not null default '{}',
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (project_id, build_number, path),
  foreign key (project_id, organization_id) references public.venture_projects (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create index project_artifacts_org_idx on public.project_artifacts (organization_id, project_id, build_number);

create table public.project_check_runs (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  project_id         uuid not null,
  venture_id         uuid not null,
  build_number       integer not null check (build_number >= 1),
  run_type           text not null check (run_type in ('static', 'external')),
  status             text not null check (status in ('passed', 'failed', 'passed_with_warnings')),
  report             jsonb not null default '{}'::jsonb check (jsonb_typeof(report) = 'object'),
  external_ref       text check (external_ref ~* '^https://' and char_length(external_ref) <= 500),
  notes              text check (char_length(notes) <= 4000),
  recorded_by        uuid references public.users (id) on delete set null,
  agent_run_id       uuid,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (project_id, organization_id) references public.venture_projects (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  check (run_type = 'static' or (recorded_by is not null and status <> 'passed_with_warnings'))
);
create index project_check_runs_org_idx on public.project_check_runs (organization_id, project_id, created_at desc);

create table public.launch_attestations (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  item_key           text not null check (item_key ~ '^[a-z_]{2,60}$'),
  status             text not null check (status in ('completed', 'not_applicable')),
  note               text not null check (char_length(note) between 3 and 2000),
  evidence_url       text check (evidence_url ~* '^https://' and char_length(evidence_url) <= 500),
  attested_by        uuid not null references public.users (id) on delete restrict,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create index launch_attestations_org_idx on public.launch_attestations (organization_id, venture_id, item_key, created_at desc);

create table public.launch_assessments (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  version            integer not null check (version >= 1),
  content            jsonb not null check (jsonb_typeof(content) = 'object'),
  score              numeric(4, 3) not null check (score between 0 and 1),
  launch_ready       boolean not null default false,
  approval_id        uuid,
  agent_run_id       uuid,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id, version),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id)
);

create table public.agent_jobs (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  pipeline_id        uuid not null,
  step_key           text not null check (step_key ~ '^[a-z_]{2,60}$'),
  agent_key          text not null check (agent_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  label              text not null check (char_length(label) between 2 and 200),
  depends_on         text[] not null default '{}',
  state              text not null default 'pending' check (state in (
                       'pending', 'ready', 'awaiting_approval', 'running', 'succeeded', 'failed', 'retry_scheduled', 'blocked', 'cancelled')),
  executor           text not null default 'rule_based' check (executor in ('rule_based', 'live_model')),
  requires_approval  boolean not null default false,
  approval_id        uuid,
  attempts           integer not null default 0 check (attempts >= 0),
  max_attempts       integer not null default 3 check (max_attempts between 1 and 10),
  next_attempt_at    timestamptz,
  last_error         text check (char_length(last_error) <= 4000),
  output             jsonb not null default '{}'::jsonb check (jsonb_typeof(output) = 'object'),
  agent_run_id       uuid,
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (pipeline_id, step_key),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id)
);
create index agent_jobs_org_idx on public.agent_jobs (organization_id, venture_id, created_at desc);

create table public.agent_job_events (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  job_id             uuid not null,
  venture_id         uuid not null,
  from_state         text,
  to_state           text not null,
  message            text not null check (char_length(message) <= 4000),
  data               jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  actor_id           uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default clock_timestamp(),
  foreign key (job_id, organization_id) references public.agent_jobs (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create index agent_job_events_job_idx on public.agent_job_events (job_id, created_at);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger venture_deliverables_touch_updated_at before update on public.venture_deliverables for each row execute function app.touch_updated_at();
create trigger venture_projects_touch_updated_at before update on public.venture_projects for each row execute function app.touch_updated_at();
create trigger project_tasks_touch_updated_at before update on public.project_tasks for each row execute function app.touch_updated_at();
create trigger agent_jobs_touch_updated_at before update on public.agent_jobs for each row execute function app.touch_updated_at();

create trigger venture_blueprints_immutable before update or delete on public.venture_blueprints for each row execute function app.forbid_mutation_except_cascade();
create trigger project_artifacts_immutable before update or delete on public.project_artifacts for each row execute function app.forbid_mutation_except_cascade();
create trigger project_check_runs_immutable before update or delete on public.project_check_runs for each row execute function app.forbid_mutation_except_cascade();
create trigger launch_attestations_append_only before update or delete on public.launch_attestations for each row execute function app.forbid_mutation_except_cascade();
create trigger launch_assessments_immutable before update or delete on public.launch_assessments for each row execute function app.forbid_mutation_except_cascade();
create trigger agent_job_events_append_only before update or delete on public.agent_job_events for each row execute function app.forbid_mutation_except_cascade();

create trigger venture_blueprints_source before insert on public.venture_blueprints for each row execute function app.guard_live_source();

create or replace function app.guard_deliverable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-generated deliverables can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.status <> 'draft' then
    raise exception 'deliverables start as drafts' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.content is distinct from old.content or new.body_md is distinct from old.body_md
       or new.kind is distinct from old.kind or new.version is distinct from old.version or new.venture_id is distinct from old.venture_id
       or new.blueprint_id is distinct from old.blueprint_id and new.blueprint_id is not null) then
    raise exception 'deliverable content is immutable: generate a new version instead' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.status = 'accepted' and old.status is distinct from 'accepted' then
    if not app.is_end_user_context() or new.accepted_by is distinct from auth.uid() then
      raise exception 'a deliverable can only be accepted by the signed-in user' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'UPDATE' and old.status = 'superseded' and new.status <> 'superseded' then
    raise exception 'a superseded deliverable cannot be reopened' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger venture_deliverables_guard before insert or update on public.venture_deliverables for each row execute function app.guard_deliverable();

create or replace function app.guard_project_task() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_open integer;
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status is distinct from 'done') then
    if not app.is_end_user_context() or new.completed_by is distinct from auth.uid() then
      raise exception 'a task can only be marked done by the signed-in user' using errcode = '42501';
    end if;
    select count(*) into v_open from public.project_tasks t
     where t.project_id = new.project_id and t.key = any (new.depends_on) and t.status not in ('done', 'cancelled');
    if v_open > 0 then
      raise exception 'finish the tasks this one depends on first' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'UPDATE' and (new.depends_on is distinct from old.depends_on or new.key is distinct from old.key or new.project_id is distinct from old.project_id) then
    raise exception 'task keys and dependencies are fixed by the implementation plan' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger project_tasks_guard before insert or update on public.project_tasks for each row execute function app.guard_project_task();

create or replace function app.guard_check_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.run_type = 'external' and (not app.is_end_user_context() or new.recorded_by is distinct from auth.uid()) then
    raise exception 'external test results can only be recorded by the signed-in user' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger project_check_runs_guard before insert on public.project_check_runs for each row execute function app.guard_check_run();

create or replace function app.guard_launch_attestation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app.is_end_user_context() or new.attested_by is distinct from auth.uid() then
    raise exception 'launch items can only be attested by the signed-in user, in their own name' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger launch_attestations_guard before insert on public.launch_attestations for each row execute function app.guard_launch_attestation();

create or replace function app.guard_launch_assessment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.launch_ready and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id, array['product_launch']) then
    raise exception 'launch-ready needs an APPROVED product_launch approval for this venture' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger launch_assessments_guard before insert on public.launch_assessments for each row execute function app.guard_launch_assessment();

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
       or (old.requires_approval and not new.requires_approval)) then
    raise exception 'job definition is fixed once queued' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger agent_jobs_guard before insert or update on public.agent_jobs for each row execute function app.guard_agent_job();

-- -----------------------------------------------------------------------------
-- Grants (Supabase grants ALL on new tables by default — narrow them)
-- -----------------------------------------------------------------------------
revoke all on public.venture_blueprints, public.venture_deliverables, public.venture_projects, public.project_tasks, public.project_artifacts,
  public.project_check_runs, public.launch_attestations, public.launch_assessments, public.agent_jobs, public.agent_job_events from anon;
grant select, insert on public.venture_blueprints, public.project_artifacts, public.project_check_runs, public.launch_attestations,
  public.launch_assessments, public.agent_job_events to authenticated;
grant select, insert, update, delete on public.venture_deliverables, public.venture_projects, public.project_tasks, public.agent_jobs to authenticated;
revoke truncate, references, trigger on public.venture_blueprints, public.venture_deliverables, public.venture_projects, public.project_tasks,
  public.project_artifacts, public.project_check_runs, public.launch_attestations, public.launch_assessments, public.agent_jobs,
  public.agent_job_events from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security: read member; write analyst+; delete admin+ (mutable tables only)
-- -----------------------------------------------------------------------------
alter table public.venture_blueprints enable row level security;
alter table public.project_artifacts enable row level security;
alter table public.project_check_runs enable row level security;
alter table public.launch_attestations enable row level security;
alter table public.launch_assessments enable row level security;
alter table public.agent_job_events enable row level security;
alter table public.venture_deliverables enable row level security;
alter table public.venture_projects enable row level security;
alter table public.project_tasks enable row level security;
alter table public.agent_jobs enable row level security;

create policy venture_blueprints_select on public.venture_blueprints for select to authenticated using (app.is_member(organization_id));
create policy venture_blueprints_insert on public.venture_blueprints for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy project_artifacts_select on public.project_artifacts for select to authenticated using (app.is_member(organization_id));
create policy project_artifacts_insert on public.project_artifacts for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy project_check_runs_select on public.project_check_runs for select to authenticated using (app.is_member(organization_id));
create policy project_check_runs_insert on public.project_check_runs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy launch_attestations_select on public.launch_attestations for select to authenticated using (app.is_member(organization_id));
create policy launch_attestations_insert on public.launch_attestations for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy launch_assessments_select on public.launch_assessments for select to authenticated using (app.is_member(organization_id));
create policy launch_assessments_insert on public.launch_assessments for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy agent_job_events_select on public.agent_job_events for select to authenticated using (app.is_member(organization_id));
create policy agent_job_events_insert on public.agent_job_events for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));

create policy venture_deliverables_select on public.venture_deliverables for select to authenticated using (app.is_member(organization_id));
create policy venture_deliverables_insert on public.venture_deliverables for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy venture_deliverables_update on public.venture_deliverables for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy venture_deliverables_delete on public.venture_deliverables for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy venture_projects_select on public.venture_projects for select to authenticated using (app.is_member(organization_id));
create policy venture_projects_insert on public.venture_projects for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy venture_projects_update on public.venture_projects for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy venture_projects_delete on public.venture_projects for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy project_tasks_select on public.project_tasks for select to authenticated using (app.is_member(organization_id));
create policy project_tasks_insert on public.project_tasks for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy project_tasks_update on public.project_tasks for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy project_tasks_delete on public.project_tasks for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy agent_jobs_select on public.agent_jobs for select to authenticated using (app.is_member(organization_id));
create policy agent_jobs_insert on public.agent_jobs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy agent_jobs_update on public.agent_jobs for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy agent_jobs_delete on public.agent_jobs for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

-- -----------------------------------------------------------------------------
-- Agent registry: five execution agents (disabled, not implemented as live
-- agents; they run in rule-based mode only). Inserts skip existing rows.
-- -----------------------------------------------------------------------------
insert into public.agents (organization_id, key, name, category, description, responsibilities)
select o.id, a.key, a.name, a.category, a.description, a.responsibilities
  from public.organizations o
 cross join (values
   ('venture_blueprint', 'Venture Blueprint Agent', 'product_strategy', 'Assembles a 16-section venture blueprint from approved-opportunity intelligence, GTM records and human inputs.', 'Reuse existing records; keep missing information explicitly missing; never invent facts.'),
   ('product_development', 'Product Development Agent', 'product_strategy', 'Turns a blueprint into PRD, requirements, stories, acceptance criteria, journeys, schema, API, architecture, UI spec, tasks and test strategy.', 'Derive deliverables only from blueprint content; version every deliverable; flag missing inputs.'),
   ('mvp_factory', 'MVP Factory Agent', 'product_strategy', 'Builds a structured implementation package (migration, OpenAPI, Gherkin tests, task instructions) and runs static checks.', 'Never claim code was compiled, run or deployed; block secrets; record failed checks.'),
   ('business_operations', 'Business Operations Agent', 'other', 'Drafts SOPs, onboarding, support, checklists, sales, partnership processes and a knowledge base.', 'Draft documents for review; never contact anyone or commit to terms.'),
   ('launch_readiness', 'Launch Readiness Agent', 'other', 'Assesses launch readiness across 11 areas from records and human attestations.', 'Never mark items complete from documentation alone; launch-ready requires an approved product_launch approval.')
 ) as a(key, name, category, description, responsibilities)
on conflict (organization_id, key) do nothing;

-- New organizations get the same registry (function body = 20261215000100 + five rows).
create or replace function public.create_organization(p_name text, p_slug text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.users where id = v_uid) then
    raise exception 'user profile missing' using errcode = '42501';
  end if;

  insert into public.organizations (name, slug) values (trim(p_name), lower(trim(p_slug))) returning id into v_org;
  insert into public.user_roles (organization_id, user_id, role) values (v_org, v_uid, 'owner');

  insert into public.opportunity_score_dimensions (organization_id, key, name, description, scoring_guidance, weight, sort_order) values
    (v_org, 'problem_severity', 'Problem severity', 'How painful the problem is for the target customer.', '1 = minor inconvenience · 10 = critical, costly, urgent pain', 1.5, 10),
    (v_org, 'problem_frequency', 'Problem frequency', 'How often the customer experiences the problem.', '1 = rarely (yearly) · 10 = constantly (daily or more)', 1.0, 20),
    (v_org, 'willingness_to_pay', 'Willingness to pay', 'Evidence that customers pay, or would pay, to solve it.', '1 = no evidence of spend · 10 = customers already pay meaningful sums for inferior solutions', 1.5, 30),
    (v_org, 'market_opportunity', 'Market opportunity', 'Size and growth of the addressable market.', '1 = tiny or shrinking · 10 = large and growing', 1.0, 40),
    (v_org, 'competition', 'Competition & saturation', 'Room to win against existing solutions. Higher = less saturated.', '1 = crowded, entrenched leaders · 10 = few credible alternatives', 1.0, 50),
    (v_org, 'ease_of_development', 'Ease of product development', 'Technical and operational simplicity of building the product. Higher = easier.', '1 = very complex / R&D heavy · 10 = straightforward with known tools', 1.0, 60),
    (v_org, 'speed_to_launch', 'Speed to launch', 'How quickly a sellable first version can ship.', '1 = 12+ months · 10 = under 4 weeks', 1.0, 70),
    (v_org, 'distribution_feasibility', 'Distribution feasibility', 'Ability to reach customers cost-effectively.', '1 = no clear channel · 10 = proven, accessible channel', 1.25, 80),
    (v_org, 'revenue_potential', 'Revenue potential', 'Achievable revenue scale.', '1 = side-income scale · 10 = large recurring revenue potential', 1.0, 90),
    (v_org, 'profitability_potential', 'Profitability potential', 'Expected gross margin and unit economics.', '1 = thin or negative margins · 10 = high margins', 1.0, 100),
    (v_org, 'capital_efficiency', 'Capital efficiency', 'Capital required to reach profitability. Higher = less capital.', '1 = heavy capital needs · 10 = can be bootstrapped', 1.0, 110),
    (v_org, 'defensibility', 'Long-term defensibility', 'Durable advantages: data, network effects, switching costs, brand.', '1 = easily copied · 10 = strong compounding moat', 0.75, 120);

  insert into public.agents (organization_id, key, name, category, description, responsibilities) values
    (v_org, 'market_research', 'Market Research Agent', 'market_research', 'Gathers market structure, size and trend information for an opportunity.', 'Collect market-size inputs and sources; summarise industry reports; flag data gaps.'),
    (v_org, 'problem_detection', 'Problem Detection Agent', 'problem_detection', 'Surfaces recurring customer problems from public discussions and reviews.', 'Monitor communities and reviews; cluster complaints; propose candidate opportunities to the Inbox.'),
    (v_org, 'opportunity_validation', 'Opportunity Validation Agent', 'opportunity_validation', 'Designs and tracks validation experiments for assumptions.', 'Turn assumptions into testable hypotheses; propose validation methods; summarise results.'),
    (v_org, 'competitor_intelligence', 'Competitor Intelligence Agent', 'competitor_intelligence', 'Maps competitors, pricing and positioning.', 'Identify direct/indirect competitors; capture pricing pages; summarise strengths and weaknesses.'),
    (v_org, 'opportunity_scoring', 'Opportunity Scoring Agent', 'opportunity_scoring', 'Drafts dimension scores with rationale for human review.', 'Propose 1-10 scores per dimension citing evidence; never finalise scores without human review.'),
    (v_org, 'product_strategy', 'Product Strategy Agent', 'product_strategy', 'Drafts product concepts and MVP scope for approved opportunities.', 'Draft MVP scope, positioning and feature priorities.'),
    (v_org, 'gtm_research', 'GTM Research Agent', 'gtm_research', 'Researches go-to-market channels and messaging.', 'Identify channels, communities and messaging angles; estimate acquisition costs from sources.'),
    (v_org, 'financial_analysis', 'Financial Analysis Agent', 'financial_analysis', 'Builds unit-economics and budget analyses.', 'Draft unit economics, cost forecasts and break-even analysis from stated assumptions.'),
    (v_org, 'customer_intelligence', 'Customer Intelligence Agent', 'gtm_research', 'Defines ICP, segments, personas, buying stakeholders, pains, triggers, willingness to pay, objections and alternatives.', 'Draft customer profiles from recorded evidence; separate research-backed findings from assumptions; never invent prices.'),
    (v_org, 'gtm_strategy', 'GTM Strategy Agent', 'gtm_research', 'Drafts positioning, messaging, pricing, launch, retention and expansion strategy per business model.', 'Assemble GTM strategy drafts for human review; fill empty sections only.'),
    (v_org, 'growth_experiments', 'Growth Experiment Planning Agent', 'gtm_research', 'Proposes low-cost, fast, measurable growth experiments per channel.', 'Plan experiments with success and failure criteria; never execute them; external execution needs approval.'),
    (v_org, 'venture_blueprint', 'Venture Blueprint Agent', 'product_strategy', 'Assembles a 16-section venture blueprint from approved-opportunity intelligence, GTM records and human inputs.', 'Reuse existing records; keep missing information explicitly missing; never invent facts.'),
    (v_org, 'product_development', 'Product Development Agent', 'product_strategy', 'Turns a blueprint into PRD, requirements, stories, acceptance criteria, journeys, schema, API, architecture, UI spec, tasks and test strategy.', 'Derive deliverables only from blueprint content; version every deliverable; flag missing inputs.'),
    (v_org, 'mvp_factory', 'MVP Factory Agent', 'product_strategy', 'Builds a structured implementation package (migration, OpenAPI, Gherkin tests, task instructions) and runs static checks.', 'Never claim code was compiled, run or deployed; block secrets; record failed checks.'),
    (v_org, 'business_operations', 'Business Operations Agent', 'other', 'Drafts SOPs, onboarding, support, checklists, sales, partnership processes and a knowledge base.', 'Draft documents for review; never contact anyone or commit to terms.'),
    (v_org, 'launch_readiness', 'Launch Readiness Agent', 'other', 'Assesses launch readiness across 11 areas from records and human attestations.', 'Never mark items complete from documentation alone; launch-ready requires an approved product_launch approval.');

  insert into public.spending_limits (organization_id, scope, limit_usd, alert_threshold_pct, is_hard_limit)
  values (v_org, 'organization', 1000, 80, false);

  insert into public.system_settings (organization_id, key, value) values
    (v_org, 'approvals.allow_self_approval', 'true'::jsonb),
    (v_org, 'currency', '"USD"'::jsonb);

  insert into public.integrations (organization_id, provider) values
    (v_org, 'supabase'), (v_org, 'openai'), (v_org, 'anthropic'), (v_org, 'langgraph'), (v_org, 'n8n'), (v_org, 'langfuse');

  return v_org;
end
$$;
