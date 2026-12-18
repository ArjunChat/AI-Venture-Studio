-- =============================================================================
-- VentureOS — Migration 20261220000100: AI intelligence and model orchestration
-- (additive; no existing row is changed or removed)
-- =============================================================================
--   ai_models            admin-managed model catalog: provider, model name,
--                        tier, capabilities, context window, latency, local
--                        flag, enabled. Prices stay in model_pricing (one
--                        source of truth); no price = unknown = blocked.
--   ai_routing_rules     per task type: preferred model and ordered fallbacks
--   ai_usage_limits      call / token / USD limits per organization, venture,
--                        agent or mission (daily, monthly or total)
--   ai_invocations       the ledger: one row per model call ATTEMPT, written
--                        before the call (reserved) and finished after it.
--                        Retries and fallbacks are new rows, so each passes
--                        the pre-flight and counts against the budget.
--   ai_evaluations       quality assessment of every model result (nine
--                        dimensions) and its human review. AI can never mark
--                        a result accepted: only a person, as themselves.
--
-- Changed (additive): agent_missions.reasoning_mode ('deterministic' default,
-- or 'model'), fixed when the mission is queued.
--
-- Guard rails enforced by the database:
--   * Invocations are written only by the server (service role); people read.
--     A finished invocation is immutable; costs are never negative, and an
--     unknown cost is NULL — never 0 by assumption.
--   * Evaluations are created 'pending_review' by the server; only an end user
--     (admin) may accept or reject, recorded as auth.uid(); decisions are final.
-- =============================================================================

create table public.ai_models (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  provider           text not null check (provider in ('openai', 'anthropic', 'openai_compatible')),
  model_name         text not null check (char_length(model_name) between 1 and 120 and model_name !~ '\s'),
  label              text not null check (char_length(label) between 2 and 120),
  tier               text not null check (tier in ('small', 'standard', 'large')),
  capabilities       text[] not null default '{json_output}' check (capabilities <@ array['json_output', 'tools', 'streaming', 'long_context', 'reasoning']::text[]),
  context_window     integer not null check (context_window between 1024 and 10000000),
  max_output_tokens  integer not null check (max_output_tokens between 64 and 1000000),
  latency            text not null default 'standard' check (latency in ('fast', 'standard', 'slow')),
  is_local           boolean not null default false,
  enabled            boolean not null default false,
  notes              text check (char_length(notes) <= 1000),
  created_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, provider, model_name)
);
create trigger ai_models_touch_updated_at before update on public.ai_models for each row execute function app.touch_updated_at();

create table public.ai_routing_rules (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations (id) on delete cascade,
  task_type           text not null check (task_type in ('classification', 'extraction', 'planning', 'synthesis', 'strategy', 'quality_review')),
  preferred_model_id  uuid,
  fallback_model_ids  uuid[] not null default '{}' check (cardinality(fallback_model_ids) <= 5),
  max_attempts        integer not null default 2 check (max_attempts between 1 and 4),
  timeout_ms          integer not null default 60000 check (timeout_ms between 1000 and 300000),
  max_output_tokens   integer not null default 2048 check (max_output_tokens between 64 and 32000),
  created_by          uuid references public.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (organization_id, task_type),
  foreign key (preferred_model_id, organization_id) references public.ai_models (id, organization_id) on delete set null (preferred_model_id)
);
create trigger ai_routing_rules_touch_updated_at before update on public.ai_routing_rules for each row execute function app.touch_updated_at();

create table public.ai_usage_limits (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  scope            text not null check (scope in ('organization', 'venture', 'agent', 'mission')),
  scope_id         uuid,
  period           text not null check (period in ('daily', 'monthly', 'total')),
  max_calls        integer check (max_calls >= 0),
  max_tokens       integer check (max_tokens >= 0),
  max_cost_usd     numeric(12, 4) check (max_cost_usd >= 0),
  created_by       uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check ((scope = 'organization') = (scope_id is null)),
  check (max_calls is not null or max_tokens is not null or max_cost_usd is not null)
);
create unique index ai_usage_limits_scope_uq on public.ai_usage_limits (organization_id, scope, coalesce(scope_id, '00000000-0000-0000-0000-000000000000'::uuid), period);
create trigger ai_usage_limits_touch_updated_at before update on public.ai_usage_limits for each row execute function app.touch_updated_at();

create table public.ai_invocations (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  status                 text not null check (status in ('reserved', 'succeeded', 'failed', 'refused', 'invalid_output')),
  task_type              text not null check (task_type in ('classification', 'extraction', 'planning', 'synthesis', 'strategy', 'quality_review')),
  purpose                text not null check (char_length(purpose) between 3 and 300),
  provider               text check (provider in ('openai', 'anthropic', 'openai_compatible')),
  model_id               uuid,
  model_name             text check (char_length(model_name) <= 120),
  served_model           text check (char_length(served_model) <= 120),
  attempt                integer not null default 1 check (attempt between 1 and 10),
  chain_id               uuid not null,
  agent_mission_id       uuid,
  agent_key              text check (agent_key ~ '^[a-z][a-z0-9_]{1,62}$'),
  venture_id             uuid,
  opportunity_id         uuid,
  input_tokens_estimate  integer check (input_tokens_estimate >= 0),
  max_output_tokens      integer check (max_output_tokens >= 0),
  input_tokens           integer check (input_tokens >= 0),
  output_tokens          integer check (output_tokens >= 0),
  estimated_cost_usd     numeric(14, 6) check (estimated_cost_usd >= 0),
  computed_cost_usd      numeric(14, 6) check (computed_cost_usd >= 0),
  actual_cost_usd        numeric(14, 6) check (actual_cost_usd >= 0),
  cost_status            text not null check (cost_status in ('none', 'estimated', 'computed', 'actual', 'unknown')),
  latency_ms             integer check (latency_ms >= 0),
  error_kind             text check (error_kind in ('preflight', 'limit', 'emergency_stop', 'timeout', 'rate_limited', 'unavailable', 'auth', 'bad_request', 'invalid_response', 'aborted', 'invalid_output', 'tool_violation')),
  error                  text check (char_length(error) <= 2000),
  preflight              jsonb not null default '{}'::jsonb check (jsonb_typeof(preflight) = 'object'),
  routing                jsonb not null default '{}'::jsonb check (jsonb_typeof(routing) = 'object'),
  output                 jsonb check (output is null or (jsonb_typeof(output) = 'object' and pg_column_size(output) <= 200000)),
  request_hash           text check (request_hash ~ '^[0-9a-f]{8,64}$'),
  created_by             uuid references public.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  finished_at            timestamptz,
  unique (id, organization_id),
  check ((status = 'reserved') = (finished_at is null)),
  check (status <> 'refused' or cost_status = 'none'),
  check (cost_status <> 'actual' or actual_cost_usd is not null),
  check (cost_status <> 'computed' or computed_cost_usd is not null),
  check (cost_status <> 'unknown' or (computed_cost_usd is null and actual_cost_usd is null)),
  foreign key (model_id, organization_id) references public.ai_models (id, organization_id) on delete set null (model_id),
  foreign key (agent_mission_id, organization_id) references public.agent_missions (id, organization_id) on delete set null (agent_mission_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  foreign key (opportunity_id, organization_id) references public.opportunities (id, organization_id) on delete set null (opportunity_id)
);
create index ai_invocations_org_idx on public.ai_invocations (organization_id, created_at desc);
create index ai_invocations_mission_idx on public.ai_invocations (agent_mission_id) where agent_mission_id is not null;
create index ai_invocations_open_idx on public.ai_invocations (organization_id) where status = 'reserved';

create or replace function app.guard_ai_invocation() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Foreign-key "set null" when a model, mission, venture or opportunity is deleted:
  -- only those references may become NULL, only if the referenced row is gone, nothing else changes.
  if tg_op = 'UPDATE'
     and (new.model_id is not distinct from old.model_id or (new.model_id is null and not exists (select 1 from public.ai_models where id = old.model_id)))
     and (new.agent_mission_id is not distinct from old.agent_mission_id or (new.agent_mission_id is null and not exists (select 1 from public.agent_missions where id = old.agent_mission_id)))
     and (new.venture_id is not distinct from old.venture_id or (new.venture_id is null and not exists (select 1 from public.ventures where id = old.venture_id)))
     and (new.opportunity_id is not distinct from old.opportunity_id or (new.opportunity_id is null and not exists (select 1 from public.opportunities where id = old.opportunity_id)))
     and (to_jsonb(new) - array['model_id', 'agent_mission_id', 'venture_id', 'opportunity_id']) = (to_jsonb(old) - array['model_id', 'agent_mission_id', 'venture_id', 'opportunity_id'])
     and to_jsonb(new) <> to_jsonb(old) then
    return new;
  end if;
  if app.is_end_user_context() then
    raise exception 'AI invocations are recorded by the server only' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'reserved' then
      raise exception 'a finished AI invocation is immutable' using errcode = '23514';
    end if;
    if new.organization_id <> old.organization_id or new.chain_id <> old.chain_id or new.attempt <> old.attempt
       or new.created_at <> old.created_at or new.model_id is distinct from old.model_id or new.agent_mission_id is distinct from old.agent_mission_id
       or new.estimated_cost_usd is distinct from old.estimated_cost_usd then
      raise exception 'an AI invocation''s identity and estimate are fixed when it is reserved' using errcode = '23514';
    end if;
  end if;
  return new;
end
$$;
create trigger ai_invocations_guard before insert or update on public.ai_invocations for each row execute function app.guard_ai_invocation();

create table public.ai_evaluations (
  id                   uuid primary key default gen_random_uuid(),
  organization_id      uuid not null references public.organizations (id) on delete cascade,
  invocation_id        uuid not null,
  agent_mission_id     uuid,
  verdict              text not null check (verdict in ('pass', 'warn', 'fail')),
  dimensions           jsonb not null check (jsonb_typeof(dimensions) = 'object'),
  grounding            jsonb not null default '{}'::jsonb check (jsonb_typeof(grounding) = 'object'),
  verification_status  text not null default 'pending_review' check (verification_status in ('pending_review', 'accepted', 'rejected')),
  reviewed_by          uuid references public.users (id) on delete set null,
  reviewed_at          timestamptz,
  review_note          text check (char_length(review_note) <= 2000),
  created_at           timestamptz not null default now(),
  unique (invocation_id),
  check ((verification_status = 'pending_review') = (reviewed_at is null)),
  check (verification_status <> 'rejected' or char_length(coalesce(review_note, '')) >= 3),
  foreign key (invocation_id, organization_id) references public.ai_invocations (id, organization_id) on delete cascade,
  foreign key (agent_mission_id, organization_id) references public.agent_missions (id, organization_id) on delete set null (agent_mission_id)
);
create index ai_evaluations_pending_idx on public.ai_evaluations (organization_id, created_at desc) where verification_status = 'pending_review';

create or replace function app.guard_ai_evaluation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if app.is_end_user_context() then
      raise exception 'AI evaluations are created by the server only' using errcode = '42501';
    end if;
    if new.verification_status <> 'pending_review' or new.reviewed_by is not null then
      raise exception 'AI cannot certify its own work: evaluations start pending human review' using errcode = '42501';
    end if;
    return new;
  end if;
  -- Foreign-key "set null" when the mission is deleted: nothing else may change.
  if new.agent_mission_id is null and old.agent_mission_id is not null
     and not exists (select 1 from public.agent_missions where id = old.agent_mission_id)
     and (to_jsonb(new) - 'agent_mission_id') = (to_jsonb(old) - 'agent_mission_id') then
    return new;
  end if;
  -- UPDATE: only a person records a review decision, once, as themselves.
  if not app.is_end_user_context() then
    raise exception 'only a person can review an AI result' using errcode = '42501';
  end if;
  if old.verification_status <> 'pending_review' then
    raise exception 'a review decision is final' using errcode = '23514';
  end if;
  if new.verification_status not in ('accepted', 'rejected') or new.reviewed_by is distinct from auth.uid()
     or new.verdict <> old.verdict or new.dimensions <> old.dimensions or new.grounding <> old.grounding
     or new.invocation_id <> old.invocation_id or new.agent_mission_id is distinct from old.agent_mission_id or new.organization_id <> old.organization_id then
    raise exception 'a review may only record accept or reject, by the reviewer themselves' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger ai_evaluations_guard before insert or update on public.ai_evaluations for each row execute function app.guard_ai_evaluation();

-- -----------------------------------------------------------------------------
-- agent_missions.reasoning_mode
-- -----------------------------------------------------------------------------
alter table public.agent_missions add column reasoning_mode text not null default 'deterministic' check (reasoning_mode in ('deterministic', 'model'));

create or replace function app.guard_agent_mission_reasoning() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.reasoning_mode <> old.reasoning_mode then
    raise exception 'a mission''s reasoning mode is fixed when it is queued' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger agent_missions_reasoning_fixed before update on public.agent_missions for each row execute function app.guard_agent_mission_reasoning();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.ai_models enable row level security;
alter table public.ai_routing_rules enable row level security;
alter table public.ai_usage_limits enable row level security;
alter table public.ai_invocations enable row level security;
alter table public.ai_evaluations enable row level security;

create policy ai_models_select on public.ai_models for select to authenticated using (app.is_member(organization_id));
create policy ai_models_insert on public.ai_models for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy ai_models_update on public.ai_models for update to authenticated using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy ai_models_delete on public.ai_models for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy ai_routing_rules_select on public.ai_routing_rules for select to authenticated using (app.is_member(organization_id));
create policy ai_routing_rules_insert on public.ai_routing_rules for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy ai_routing_rules_update on public.ai_routing_rules for update to authenticated using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy ai_routing_rules_delete on public.ai_routing_rules for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy ai_usage_limits_select on public.ai_usage_limits for select to authenticated using (app.is_member(organization_id));
create policy ai_usage_limits_insert on public.ai_usage_limits for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy ai_usage_limits_update on public.ai_usage_limits for update to authenticated using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy ai_usage_limits_delete on public.ai_usage_limits for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy ai_invocations_select on public.ai_invocations for select to authenticated using (app.is_member(organization_id));

create policy ai_evaluations_select on public.ai_evaluations for select to authenticated using (app.is_member(organization_id));
create policy ai_evaluations_review on public.ai_evaluations for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on public.ai_models, public.ai_routing_rules, public.ai_usage_limits, public.ai_invocations, public.ai_evaluations from anon;
grant select, insert, update, delete on public.ai_models, public.ai_routing_rules, public.ai_usage_limits to authenticated;
grant select on public.ai_invocations to authenticated;
grant select, update on public.ai_evaluations to authenticated;
revoke truncate, references, trigger on public.ai_models, public.ai_routing_rules, public.ai_usage_limits, public.ai_invocations, public.ai_evaluations from authenticated;

-- -----------------------------------------------------------------------------
-- agent_mission_steps: model reasoning is traced as its own step ('reasoning').
-- Widening only: every existing row still satisfies the new check.
-- -----------------------------------------------------------------------------
alter table public.agent_mission_steps drop constraint agent_mission_steps_step_check;
alter table public.agent_mission_steps add constraint agent_mission_steps_step_check check (step in (
  'objective', 'context', 'history', 'tools', 'permission', 'plan', 'execute', 'tool_call',
  'delegate', 'reasoning', 'evaluate', 'evidence', 'records', 'report', 'follow_ups', 'escalate'));
