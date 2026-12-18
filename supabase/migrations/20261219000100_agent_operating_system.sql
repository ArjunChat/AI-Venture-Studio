-- =============================================================================
-- VentureOS — Migration 20261219000100: Agent operating system (additive)
-- =============================================================================
-- New tables (no existing row is changed or removed):
--
--   agent_missions          one unit of agent work under the standard execution
--                           contract: objective, subject, granted tools
--                           (permissions), budget, completion criteria, result,
--                           evaluation, report, follow-ups and escalation.
--                           Delegated work is a child mission (parent_id).
--   agent_mission_steps     append-only trace of every contract step and tool
--                           call (observability and evidence)
--   agent_config_versions   immutable snapshots of an agent's configuration;
--                           a new version is written on every change
--
-- Changed (additive): agent_jobs may belong to an agent mission (exactly one of
-- venture / research run / mission); execution_decisions accepts the
-- 'agent_mission' action. Existing rows satisfy the new checks.
--
-- Guard rails enforced by the database:
--   * The AI budget of every mission is $0 (max_cost_usd = 0, cost_usd = 0).
--   * Tool calls and children never exceed the mission's budget (CHECKs; the
--     parent's child counter is incremented by a trigger).
--   * Delegation narrows, never widens: a child's tools are a subset of its
--     parent's, its budget is no larger, depth is at most 3, and an agent may
--     not be handed the same objective again by its own descendants (no loops).
--   * People queue root missions and may cancel them; results, steps and
--     children are written only by the background worker.
-- =============================================================================

create table public.agent_missions (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  parent_id            uuid,
  root_id              uuid,
  depth                integer not null default 0 check (depth between 0 and 3),
  agent_key            text not null check (agent_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  runtime_version      integer not null default 1 check (runtime_version >= 1),
  config_version       integer not null default 0 check (config_version >= 0),
  objective            text not null check (char_length(objective) between 10 and 2000),
  opportunity_id       uuid,
  venture_id           uuid,
  status               text not null default 'queued' check (status in (
                         'queued', 'running', 'awaiting_children', 'succeeded', 'failed', 'escalated', 'cancelled')),
  permissions          text[] not null default '{}' check (cardinality(permissions) <= 20),
  completion_criteria  jsonb not null default '[]'::jsonb check (jsonb_typeof(completion_criteria) = 'array'),
  max_tool_calls       integer not null default 10 check (max_tool_calls between 1 and 50),
  max_children         integer not null default 0 check (max_children between 0 and 5),
  max_cost_usd         numeric(10,4) not null default 0 check (max_cost_usd = 0),
  tool_calls_used      integer not null default 0 check (tool_calls_used >= 0 and tool_calls_used <= max_tool_calls),
  children_spawned     integer not null default 0 check (children_spawned >= 0 and children_spawned <= max_children),
  cost_usd             numeric(10,4) not null default 0 check (cost_usd = 0),
  plan                 jsonb not null default '[]'::jsonb check (jsonb_typeof(plan) = 'array'),
  result               jsonb not null default '{}'::jsonb check (jsonb_typeof(result) = 'object'),
  evaluation           jsonb not null default '{}'::jsonb check (jsonb_typeof(evaluation) = 'object'),
  follow_ups           jsonb not null default '[]'::jsonb check (jsonb_typeof(follow_ups) = 'array'),
  report               text check (char_length(report) <= 8000),
  escalation_reason    text check (char_length(escalation_reason) <= 2000),
  error                text check (char_length(error) <= 4000),
  idempotency_key      text check (idempotency_key ~ '^[A-Za-z0-9._:-]{8,120}$'),
  created_by           uuid references public.users (id) on delete set null,
  started_at           timestamptz,
  finished_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, idempotency_key),
  check ((parent_id is null) = (depth = 0)),
  check ((parent_id is null) = (root_id is null)),
  check (status <> 'escalated' or escalation_reason is not null),
  foreign key (parent_id, organization_id) references public.agent_missions (id, organization_id) on delete cascade,
  foreign key (root_id, organization_id) references public.agent_missions (id, organization_id) on delete cascade,
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id)
);
create index agent_missions_org_idx on public.agent_missions (organization_id, created_at desc);
create index agent_missions_parent_idx on public.agent_missions (parent_id) where parent_id is not null;
create index agent_missions_status_idx on public.agent_missions (organization_id, status);

create table public.agent_mission_steps (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  mission_id         uuid not null,
  attempt            integer not null default 1 check (attempt >= 1),
  seq                integer not null check (seq >= 0),
  step               text not null check (step in (
                       'objective', 'context', 'history', 'tools', 'permission', 'plan', 'execute', 'tool_call',
                       'delegate', 'evaluate', 'evidence', 'records', 'report', 'follow_ups', 'escalate')),
  status             text not null check (status in ('ok', 'skipped', 'refused', 'failed')),
  tool_key           text check (tool_key ~ '^[a-z][a-z0-9_.]{1,62}$'),
  summary            text not null check (char_length(summary) between 1 and 1000),
  detail             jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at         timestamptz not null default clock_timestamp(),
  unique (mission_id, attempt, seq),
  foreign key (mission_id, organization_id) references public.agent_missions (id, organization_id) on delete cascade
);
create index agent_mission_steps_mission_idx on public.agent_mission_steps (mission_id, attempt, seq);

create table public.agent_config_versions (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  agent_id           uuid not null,
  version            integer not null check (version >= 1),
  config             jsonb not null check (jsonb_typeof(config) = 'object'),
  change_summary     text check (char_length(change_summary) <= 1000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  unique (agent_id, version),
  foreign key (agent_id, organization_id) references public.agents (id, organization_id) on delete cascade
);

-- -----------------------------------------------------------------------------
-- Jobs can belong to an agent mission
-- -----------------------------------------------------------------------------
alter table public.agent_jobs add column agent_mission_id uuid;
alter table public.agent_jobs add constraint agent_jobs_agent_mission_fk foreign key (agent_mission_id, organization_id)
  references public.agent_missions (id, organization_id) on delete cascade;
alter table public.agent_jobs drop constraint agent_jobs_one_subject;
alter table public.agent_jobs add constraint agent_jobs_one_subject check (num_nonnulls(venture_id, research_run_id, agent_mission_id) = 1);
-- Missions read and draft only: they never take (or skip) a venture approval.
alter table public.agent_jobs add constraint agent_jobs_mission_no_approval check (agent_mission_id is null or (not requires_approval and approval_id is null));
create index agent_jobs_mission_idx on public.agent_jobs (agent_mission_id) where agent_mission_id is not null;

alter table public.execution_decisions drop constraint execution_decisions_action_check;
alter table public.execution_decisions add constraint execution_decisions_action_check check (action in ('pipeline_step', 'sandbox_build', 'research_step', 'agent_mission'));

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------
create trigger agent_missions_touch_updated_at before update on public.agent_missions for each row execute function app.touch_updated_at();
create trigger agent_mission_steps_append_only before update or delete on public.agent_mission_steps for each row execute function app.forbid_mutation_except_cascade();
create trigger agent_config_versions_immutable before update or delete on public.agent_config_versions for each row execute function app.forbid_mutation_except_cascade();

create or replace function app.guard_agent_mission() returns trigger
language plpgsql set search_path = '' as $$
declare
  p public.agent_missions%rowtype;
begin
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
create trigger agent_missions_guard before insert or update on public.agent_missions for each row execute function app.guard_agent_mission();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.agent_missions enable row level security;
alter table public.agent_mission_steps enable row level security;
alter table public.agent_config_versions enable row level security;

create policy agent_missions_select on public.agent_missions for select to authenticated using (app.is_member(organization_id));
create policy agent_missions_insert on public.agent_missions for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy agent_missions_update on public.agent_missions for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));

create policy agent_mission_steps_select on public.agent_mission_steps for select to authenticated using (app.is_member(organization_id));

create policy agent_config_versions_select on public.agent_config_versions for select to authenticated using (app.is_member(organization_id));
create policy agent_config_versions_insert on public.agent_config_versions for insert to authenticated
  with check (app.has_min_role(organization_id, 'admin') and created_by = auth.uid());

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on public.agent_missions, public.agent_mission_steps, public.agent_config_versions from anon;
grant select, insert, update on public.agent_missions to authenticated;
grant select on public.agent_mission_steps to authenticated;
grant select, insert on public.agent_config_versions to authenticated;
revoke truncate, references, trigger on public.agent_missions, public.agent_mission_steps, public.agent_config_versions from authenticated;
