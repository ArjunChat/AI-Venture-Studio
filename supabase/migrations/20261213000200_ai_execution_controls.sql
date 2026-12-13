-- =============================================================================
-- VentureOS — Migration 20261213000200: AI execution & spending controls (additive)
-- =============================================================================
-- One policy row per organization. When no row exists the application applies
-- the same fail-closed defaults (paid AI budget $0, approval required), so a
-- missing row can never widen what is allowed.
-- =============================================================================

create table public.ai_execution_policies (
  organization_id                  uuid primary key references public.organizations (id) on delete cascade,
  -- Emergency stop: blocks every live (model-calling) execution immediately.
  emergency_stop                   boolean not null default false,
  emergency_stop_reason            text check (char_length(emergency_stop_reason) <= 500),
  -- Monthly budget for PAID model usage. $0 until the owner authorizes more.
  paid_monthly_budget_usd          numeric(12, 2) not null default 0 check (paid_monthly_budget_usd >= 0),
  -- Paid calls estimated above the threshold need an approved approval request.
  require_approval_for_paid_calls  boolean not null default true,
  approval_threshold_usd           numeric(12, 4) not null default 0 check (approval_threshold_usd >= 0),
  -- Volume caps for live runs (all agents combined).
  daily_run_limit                  integer not null default 20 check (daily_run_limit between 0 and 100000),
  max_tokens_per_run               integer not null default 8000 check (max_tokens_per_run between 1 and 2000000),
  updated_by                       uuid references public.users (id) on delete set null,
  created_at                       timestamptz not null default now(),
  updated_at                       timestamptz not null default now()
);

create trigger ai_execution_policies_touch_updated_at before update on public.ai_execution_policies
  for each row execute function app.touch_updated_at();

-- Per-agent caps (NULL = inherit the organization policy).
alter table public.agents
  add column if not exists max_runs_per_day   integer check (max_runs_per_day between 0 and 100000),
  add column if not exists max_tokens_per_run integer check (max_tokens_per_run between 1 and 2000000);

-- Index for daily live-run counting.
create index if not exists agent_runs_org_mode_created_idx on public.agent_runs (organization_id, mode, created_at);

-- Grants (Supabase grants ALL on new tables by default — narrow them).
revoke all on public.ai_execution_policies from anon;
grant select, insert, update on public.ai_execution_policies to authenticated;
revoke delete, truncate, references, trigger on public.ai_execution_policies from authenticated;

alter table public.ai_execution_policies enable row level security;
create policy ai_execution_policies_select on public.ai_execution_policies for select to authenticated
  using (app.is_member(organization_id));
create policy ai_execution_policies_insert on public.ai_execution_policies for insert to authenticated
  with check (app.has_min_role(organization_id, 'admin'));
create policy ai_execution_policies_update on public.ai_execution_policies for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));

-- Loosening controls is owner-only (admins may tighten them or engage the stop).
create or replace function app.guard_ai_policy_change() returns trigger
language plpgsql set search_path = '' as $$
declare
  o public.ai_execution_policies;
  loosening boolean;
begin
  if not app.is_end_user_context() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Compare against the fail-closed defaults a missing row stands for.
    o := row(new.organization_id, false, null, 0, true, 0, 20, 8000, null, now(), now())::public.ai_execution_policies;
  else
    o := old;
  end if;
  loosening :=
       (o.emergency_stop and not new.emergency_stop)
    or new.paid_monthly_budget_usd > o.paid_monthly_budget_usd
    or (o.require_approval_for_paid_calls and not new.require_approval_for_paid_calls)
    or new.approval_threshold_usd > o.approval_threshold_usd
    or new.daily_run_limit > o.daily_run_limit
    or new.max_tokens_per_run > o.max_tokens_per_run;
  if loosening and not app.has_min_role(new.organization_id, 'owner') then
    raise exception 'only an owner can raise AI budgets or limits, relax approvals or release the emergency stop' using errcode = '42501';
  end if;
  new.updated_by := auth.uid();
  return new;
end
$$;

create trigger ai_execution_policies_guard before insert or update on public.ai_execution_policies
  for each row execute function app.guard_ai_policy_change();
