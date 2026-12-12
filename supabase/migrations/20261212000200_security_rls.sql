-- =============================================================================
-- VentureOS — Migration 0200: security (RLS, grants, integrity guards)
-- =============================================================================
-- Role model (per organization), ascending privilege:
--   viewer  < analyst < admin < owner
--   viewer  : read-only
--   analyst : research work — opportunities, evidence, scores, notes, approval requests
--   admin   : configuration, ventures, approval decisions, budgets, agents
--   owner   : membership & role management
--
-- The application connects as a privileged role but executes every user
-- request inside a transaction that does
--     set_config('request.jwt.claims', '{"sub": <user id>, ...}', true)
--     set local role authenticated
-- so these policies apply to all user-initiated reads and writes in both
-- Supabase and local (PGlite) mode.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions (SECURITY DEFINER to avoid RLS recursion on user_roles)
-- -----------------------------------------------------------------------------
create or replace function app.role_rank(p_role text) returns integer
language sql immutable set search_path = '' as $$
  select case p_role when 'viewer' then 1 when 'analyst' then 2 when 'admin' then 3 when 'owner' then 4 else 0 end
$$;

create or replace function app.current_org_role(p_org uuid) returns text
language sql stable security definer set search_path = '' as $$
  select ur.role from public.user_roles ur
  where ur.organization_id = p_org and ur.user_id = auth.uid()
$$;

create or replace function app.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles ur
    where ur.organization_id = p_org and ur.user_id = auth.uid()
  )
$$;

create or replace function app.has_min_role(p_org uuid, p_min text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_rank(app.current_org_role(p_org)) >= app.role_rank(p_min), false)
$$;

create or replace function app.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_roles a
    join public.user_roles b on a.organization_id = b.organization_id
    where a.user_id = auth.uid() and b.user_id = p_user
  )
$$;

-- True when the transaction carries an end-user JWT (role claim authenticated/anon),
-- exactly as Supabase's PostgREST and the VentureOS server set it. Trusted server
-- contexts (migrations, service jobs) carry no such claim and are exempt from
-- the app-level guards below. Uses the claim rather than current_user because
-- current_user is the function owner inside SECURITY DEFINER triggers.
create or replace function app.is_end_user_context() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.role(), '') in ('authenticated', 'anon') or current_user in ('authenticated', 'anon')
$$;

-- -----------------------------------------------------------------------------
-- New auth user -> public.users profile
-- -----------------------------------------------------------------------------
create or replace function app.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.users (id, email, full_name)
  values (new.id, lower(new.email), nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''))
  on conflict (id) do nothing;
  return new;
end
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_auth_user();

-- -----------------------------------------------------------------------------
-- Organization bootstrap: creates org, owner membership and default config.
-- Defaults are configuration (scoring framework, agent registry, budget), not
-- business data. Agents are registered as NOT IMPLEMENTED and DISABLED.
-- -----------------------------------------------------------------------------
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
    (v_org, 'financial_analysis', 'Financial Analysis Agent', 'financial_analysis', 'Builds unit-economics and budget analyses.', 'Draft unit economics, cost forecasts and break-even analysis from stated assumptions.');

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

-- -----------------------------------------------------------------------------
-- Integrity guards
-- -----------------------------------------------------------------------------

-- Audit log and approval history are append-only for end users.
create or replace function app.forbid_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    raise exception '% is append-only', tg_table_name using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function app.forbid_mutation();
create trigger approval_history_append_only before update or delete on public.approval_history
  for each row execute function app.forbid_mutation();

-- An organization must always keep at least one owner.
create or replace function app.protect_last_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    if not exists (
      select 1 from public.user_roles
      where organization_id = old.organization_id and role = 'owner' and id <> old.id
    ) then
      raise exception 'an organization must keep at least one owner' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end
$$;

create trigger user_roles_protect_last_owner before update or delete on public.user_roles
  for each row execute function app.protect_last_owner();

-- Approval decisions require admin+ (defence in depth behind the service layer)
-- and the self-approval setting is respected.
create or replace function app.guard_approval_decision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_allow_self boolean;
begin
  if not app.is_end_user_context() then
    return new;
  end if;
  if new.status is distinct from old.status and new.status in ('approved', 'rejected', 'changes_requested') then
    if not app.has_min_role(new.organization_id, 'admin') then
      raise exception 'only admins or owners can decide approvals' using errcode = '42501';
    end if;
    if old.status <> 'pending' then
      raise exception 'only pending approvals can be decided' using errcode = '23514';
    end if;
    select coalesce((value)::text::boolean, true) into v_allow_self
      from public.system_settings where organization_id = new.organization_id and key = 'approvals.allow_self_approval';
    if coalesce(v_allow_self, true) = false and old.requested_by = auth.uid() then
      raise exception 'self-approval is disabled for this organization' using errcode = '42501';
    end if;
  end if;
  -- Decision fields cannot be forged on non-decision updates.
  if new.status = old.status and (new.decided_by is distinct from old.decided_by or new.decided_at is distinct from old.decided_at) then
    raise exception 'decision fields are managed by the decision workflow' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger approvals_guard_decision before update on public.approvals
  for each row execute function app.guard_approval_decision();

create or replace function app.guard_approval_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and (new.status <> 'pending' or new.decided_by is not null or new.decided_at is not null) then
    raise exception 'approvals must be created as pending' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger approvals_guard_insert before insert on public.approvals
  for each row execute function app.guard_approval_insert();

-- Human gate: an opportunity can only enter "approved" / "venture_creation"
-- when an approved approval request exists for it.
create or replace function app.guard_opportunity_stage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_end_user_context() then
    return new;
  end if;
  if new.stage in ('approved', 'venture_creation')
     and (tg_op = 'INSERT' or new.stage is distinct from old.stage) then
    if not exists (
      select 1 from public.approvals a
      where a.opportunity_id = new.id
        and a.organization_id = new.organization_id
        and a.status = 'approved'
        and a.approval_type in ('opportunity_approval', 'venture_creation')
    ) then
      raise exception 'opportunity stage "%" requires an approved human approval', new.stage using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

create trigger opportunities_guard_stage before insert or update on public.opportunities
  for each row execute function app.guard_opportunity_stage();

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
grant usage on schema public, app to authenticated;
grant execute on all functions in schema app to authenticated;
grant execute on function public.create_organization(text, text) to authenticated;
revoke execute on function public.create_organization(text, text) from anon, public;

grant select, insert, update, delete on all tables in schema public to authenticated;
revoke update, delete on public.audit_logs, public.approval_history from authenticated;
revoke all on all tables in schema public from anon;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'organizations', 'users', 'user_roles', 'opportunity_categories', 'opportunities', 'opportunity_tags',
    'opportunity_tag_links', 'opportunity_notes', 'opportunity_assumptions', 'competitors',
    'opportunity_evidence', 'research_documents', 'opportunity_score_dimensions', 'opportunity_scores',
    'opportunity_score_evidence', 'ventures', 'documents', 'agents', 'agent_runs', 'agent_run_events',
    'agent_tasks', 'approvals', 'approval_evidence', 'approval_history', 'model_pricing', 'cost_events',
    'spending_limits', 'audit_logs', 'integrations', 'system_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;

-- organizations
create policy organizations_select on public.organizations for select to authenticated
  using (app.is_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (app.has_min_role(id, 'admin')) with check (app.has_min_role(id, 'admin'));

-- users: self, plus colleagues in a shared organization
create policy users_select on public.users for select to authenticated
  using (id = auth.uid() or app.shares_org_with(id));
create policy users_update_self on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- user_roles: members read; owners manage
create policy user_roles_select on public.user_roles for select to authenticated
  using (app.is_member(organization_id));
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (app.has_min_role(organization_id, 'owner'));
create policy user_roles_update on public.user_roles for update to authenticated
  using (app.has_min_role(organization_id, 'owner')) with check (app.has_min_role(organization_id, 'owner'));
create policy user_roles_delete on public.user_roles for delete to authenticated
  using (app.has_min_role(organization_id, 'owner'));

-- Generic policy sets
--   research tables : read = member, write = analyst+, delete = analyst+ (where deletable)
--   config tables   : read = member, write = admin+
do $$
declare
  t text;
  research_tables text[] := array[
    'opportunity_categories', 'opportunities', 'opportunity_tags', 'opportunity_assumptions',
    'competitors', 'opportunity_evidence', 'research_documents', 'opportunity_scores',
    'agent_runs', 'agent_tasks', 'approvals', 'cost_events', 'documents'];
  research_deletable text[] := array[
    'opportunity_tag_links', 'opportunity_notes', 'opportunity_assumptions', 'competitors',
    'opportunity_score_evidence', 'approval_evidence', 'documents', 'research_documents'];
  link_tables text[] := array[
    'opportunity_tag_links', 'opportunity_notes', 'opportunity_score_evidence', 'approval_evidence', 'agent_run_events'];
  config_tables text[] := array[
    'opportunity_score_dimensions', 'agents', 'model_pricing', 'spending_limits', 'integrations',
    'system_settings', 'ventures'];
begin
  foreach t in array research_tables || link_tables loop
    execute format('create policy %I on public.%I for select to authenticated using (app.is_member(organization_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (app.has_min_role(organization_id, ''analyst''))', t || '_insert', t);
  end loop;
  foreach t in array research_tables loop
    execute format('create policy %I on public.%I for update to authenticated using (app.has_min_role(organization_id, ''analyst'')) with check (app.has_min_role(organization_id, ''analyst''))', t || '_update', t);
  end loop;
  -- notes are editable by analysts too
  execute 'create policy opportunity_notes_update on public.opportunity_notes for update to authenticated using (app.has_min_role(organization_id, ''analyst'') and author_id = auth.uid()) with check (app.has_min_role(organization_id, ''analyst''))';
  foreach t in array research_deletable loop
    execute format('create policy %I on public.%I for delete to authenticated using (app.has_min_role(organization_id, ''analyst''))', t || '_delete', t);
  end loop;
  foreach t in array config_tables loop
    execute format('create policy %I on public.%I for select to authenticated using (app.is_member(organization_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (app.has_min_role(organization_id, ''admin''))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (app.has_min_role(organization_id, ''admin'')) with check (app.has_min_role(organization_id, ''admin''))', t || '_update', t);
  end loop;
  execute 'create policy model_pricing_delete on public.model_pricing for delete to authenticated using (app.has_min_role(organization_id, ''admin''))';
  execute 'create policy spending_limits_delete on public.spending_limits for delete to authenticated using (app.has_min_role(organization_id, ''admin''))';
end
$$;

-- approval_history: append-only; actor must be the current user
create policy approval_history_select on public.approval_history for select to authenticated
  using (app.is_member(organization_id));
create policy approval_history_insert on public.approval_history for insert to authenticated
  with check (app.is_member(organization_id) and actor_id = auth.uid());

-- audit_logs: append-only; any member may record their own actions
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (app.is_member(organization_id));
create policy audit_logs_insert on public.audit_logs for insert to authenticated
  with check (app.is_member(organization_id) and (actor_id = auth.uid() or (actor_id is null and actor_type <> 'user')));
