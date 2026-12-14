-- =============================================================================
-- VentureOS — Migration 20261215000100: GTM & Revenue Intelligence (additive)
-- =============================================================================
-- Adds five venture-scoped tables and three agent registry rows. Changes no
-- existing table definition, row or policy.
--
--   gtm_plans               one GTM workspace per venture: customer profile,
--                           strategy, funnel and commercial KPIs (jsonb)
--   channel_assessments     per-channel scores (1–5 × 8 criteria) and any
--                           proposed performance-based compensation
--   distribution_partners   candidate partners and the proposed terms
--   revenue_models          revenue model inputs per scenario (projections are
--                           computed by the application, never stored as facts)
--   growth_experiments      planned / approved / run growth experiments
--
-- Guard rails enforced by the database:
--   * Activating a channel (approved/active) needs an APPROVED approval for
--     the same venture.
--   * Contacting a partner (moving to approved_to_contact/in_discussion)
--     needs an APPROVED approval for the same venture; recording an agreement
--     signed outside VentureOS needs its own approved contract_commitment.
--   * A growth experiment that is executed externally or spends money can only
--     be approved, running or completed with an APPROVED approval for the same
--     venture (external_spending/budget_allocation when it spends money).
--   * Results are recorded only by the signed-in user.
--   * 'agent_live' content can only be written by the trusted runtime.
--
-- Agent registry: adds customer_intelligence, gtm_strategy and
-- growth_experiments (disabled, not_implemented) to every existing
-- organization and to create_organization. Existing agent rows are untouched.
--
-- NOT included in supabase/bundle (frozen at 20261213000300). Apply with
--   npm run db:migrate
-- =============================================================================

create table public.gtm_plans (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  venture_id        uuid not null,
  business_model    text check (business_model in (
                      'micro_saas', 'b2b_saas', 'workflow_automation', 'vertical_software',
                      'ai_enabled_service', 'service_business', 'marketplace', 'other')),
  customer          jsonb not null default '{}'::jsonb check (jsonb_typeof(customer) = 'object'),
  strategy          jsonb not null default '{}'::jsonb check (jsonb_typeof(strategy) = 'object'),
  funnel            jsonb check (funnel is null or jsonb_typeof(funnel) = 'object'),
  kpis              jsonb not null default '[]'::jsonb check (jsonb_typeof(kpis) = 'array'),
  source            text not null default 'human' check (source in ('rule_based', 'human', 'agent_live')),
  updated_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);

create table public.channel_assessments (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  venture_id         uuid not null,
  channel            text not null check (channel in (
                       'direct_sales', 'sales_reps', 'affiliate', 'creator_partnerships', 'influencer_partnerships',
                       'referral_program', 'strategic_partnerships', 'agencies_resellers', 'communities', 'seo_content',
                       'email_marketing', 'product_led_growth', 'paid_advertising')),
  -- {criterion: 1–5|null} for the 8 criteria — validated by the application.
  scores             jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'),
  rationale          text check (char_length(rationale) <= 4000),
  estimated_cac_usd  numeric(12, 2) check (estimated_cac_usd >= 0),
  -- Proposed performance-based compensation (draft for review), or null.
  compensation       jsonb check (compensation is null or jsonb_typeof(compensation) = 'object'),
  status             text not null default 'assessing' check (status in ('idea', 'assessing', 'shortlisted', 'approved', 'active', 'paused', 'rejected')),
  approval_id        uuid,
  source             text not null default 'human' check (source in ('rule_based', 'human', 'agent_live')),
  updated_by         uuid references public.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (venture_id, channel),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id)
);
create index channel_assessments_org_idx on public.channel_assessments (organization_id, venture_id);

create table public.distribution_partners (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id) on delete cascade,
  venture_id             uuid not null,
  name                   text not null check (char_length(name) between 2 and 160),
  partner_type           text not null check (partner_type in (
                           'affiliate', 'creator', 'influencer', 'referral_partner', 'strategic_partner',
                           'agency', 'reseller', 'sales_rep', 'community', 'other')),
  channel                text check (channel in (
                           'direct_sales', 'sales_reps', 'affiliate', 'creator_partnerships', 'influencer_partnerships',
                           'referral_program', 'strategic_partnerships', 'agencies_resellers', 'communities', 'seo_content',
                           'email_marketing', 'product_led_growth', 'paid_advertising')),
  website                text check (website ~* '^https?://'),
  audience_notes         text check (char_length(audience_notes) <= 4000),
  -- Proposed compensation (draft for review; not an offer), or null.
  proposed_compensation  jsonb check (proposed_compensation is null or jsonb_typeof(proposed_compensation) = 'object'),
  status                 text not null default 'identified' check (status in (
                           'identified', 'researching', 'proposal_drafted', 'approved_to_contact', 'in_discussion',
                           'agreement_signed_externally', 'declined', 'inactive')),
  approval_id            uuid,
  notes                  text check (char_length(notes) <= 4000),
  created_by             uuid references public.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id)
);
create index distribution_partners_org_idx on public.distribution_partners (organization_id, venture_id);

create table public.revenue_models (
  id                uuid primary key default gen_random_uuid(),
  organization_id   uuid not null references public.organizations (id) on delete cascade,
  venture_id        uuid not null,
  name              text not null check (char_length(name) between 2 and 160),
  model_type        text not null check (model_type in (
                      'subscription', 'one_time', 'usage_based', 'transaction_fee', 'marketplace_commission', 'service', 'hybrid')),
  horizon_months    integer not null default 24 check (horizon_months between 6 and 60),
  -- {base: {...}, conservative: {...}, optimistic: {...}}; null/absent = not entered.
  inputs            jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object'),
  is_primary        boolean not null default false,
  notes             text check (char_length(notes) <= 4000),
  updated_by        uuid references public.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade
);
create index revenue_models_org_idx on public.revenue_models (organization_id, venture_id);
create unique index revenue_models_one_primary on public.revenue_models (venture_id) where is_primary;

create table public.growth_experiments (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id) on delete cascade,
  venture_id               uuid not null,
  title                    text not null check (char_length(title) between 3 and 200),
  hypothesis               text not null check (char_length(hypothesis) between 10 and 2000),
  target_segment           text not null check (char_length(target_segment) between 2 and 500),
  channel                  text check (channel in (
                             'direct_sales', 'sales_reps', 'affiliate', 'creator_partnerships', 'influencer_partnerships',
                             'referral_program', 'strategic_partnerships', 'agencies_resellers', 'communities', 'seo_content',
                             'email_marketing', 'product_led_growth', 'paid_advertising')),
  design                   text not null check (char_length(design) between 10 and 5000),
  budget_usd_min           numeric(12, 2) not null default 0 check (budget_usd_min >= 0),
  budget_usd_max           numeric(12, 2) not null default 0 check (budget_usd_max >= 0),
  expected_outcome         text not null check (char_length(expected_outcome) <= 2000),
  success_metrics          jsonb not null default '[]'::jsonb check (jsonb_typeof(success_metrics) = 'array'),
  failure_criteria         text not null check (char_length(failure_criteria) <= 2000),
  measurement_days         integer not null check (measurement_days between 1 and 365),
  next_decision            text not null check (char_length(next_decision) <= 2000),
  impact                   integer check (impact between 1 and 5),
  needs_external_execution boolean not null default true,
  needs_spending           boolean not null default false,
  status                   text not null default 'planned' check (status in ('planned', 'approved', 'running', 'completed', 'cancelled')),
  approval_id              uuid,
  outcome                  text check (outcome in ('supported', 'refuted', 'inconclusive')),
  results                  text check (char_length(results) <= 10000),
  results_recorded_by      uuid references public.users (id) on delete set null,
  results_recorded_at      timestamptz,
  source                   text not null default 'human' check (source in ('rule_based', 'human', 'agent_live')),
  agent_run_id             uuid,
  started_at               timestamptz,
  completed_at             timestamptz,
  created_by               uuid references public.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete cascade,
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id),
  foreign key (agent_run_id, organization_id) references public.agent_runs (id, organization_id) on delete set null (agent_run_id),
  check (budget_usd_min <= budget_usd_max),
  check (needs_spending or budget_usd_max = 0),
  check (outcome is null or status = 'completed'),
  check (status <> 'completed' or (outcome is not null and results is not null and results_recorded_by is not null)),
  check ((results is null) or status in ('running', 'completed')),
  check ((results_recorded_at is null) = (results_recorded_by is null))
);
create index growth_experiments_org_idx on public.growth_experiments (organization_id, venture_id, status);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger gtm_plans_touch_updated_at before update on public.gtm_plans for each row execute function app.touch_updated_at();
create trigger channel_assessments_touch_updated_at before update on public.channel_assessments for each row execute function app.touch_updated_at();
create trigger distribution_partners_touch_updated_at before update on public.distribution_partners for each row execute function app.touch_updated_at();
create trigger revenue_models_touch_updated_at before update on public.revenue_models for each row execute function app.touch_updated_at();
create trigger growth_experiments_touch_updated_at before update on public.growth_experiments for each row execute function app.touch_updated_at();

-- True when an APPROVED approval of one of the given types exists for this venture.
create or replace function app.has_venture_approval(p_approval uuid, p_org uuid, p_venture uuid, p_types text[]) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.approvals a
     where a.id = p_approval and a.organization_id = p_org and a.venture_id = p_venture
       and a.status = 'approved' and a.approval_type = any (p_types))
$$;

create or replace function app.guard_gtm_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-generated GTM content can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger gtm_plans_guard before insert or update on public.gtm_plans for each row execute function app.guard_gtm_source();

create or replace function app.guard_channel_assessment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-generated assessments can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  if new.status in ('approved', 'active')
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.approval_id is distinct from new.approval_id)
     and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id,
                                      array['budget_allocation', 'external_spending', 'contract_commitment', 'other']) then
    raise exception 'activating a channel needs an APPROVED approval for this venture' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger channel_assessments_guard before insert or update on public.channel_assessments
  for each row execute function app.guard_channel_assessment();

create or replace function app.guard_distribution_partner() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Recording an agreement needs its own approved contract_commitment (contact approvals are not enough).
  if new.status = 'agreement_signed_externally'
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.approval_id is distinct from new.approval_id)
     and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id, array['contract_commitment']) then
    raise exception 'recording a partner agreement needs an APPROVED contract_commitment approval for this venture' using errcode = '42501';
  end if;
  -- Moving into contact needs an approved approval. (Linking a new, pending
  -- agreement approval while already in discussion is allowed.)
  if new.status in ('approved_to_contact', 'in_discussion')
     and (tg_op = 'INSERT' or old.status is distinct from new.status)
     and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id,
                                      array['contract_commitment', 'other', 'external_spending', 'budget_allocation']) then
    raise exception 'contacting a partner needs an APPROVED approval for this venture' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger distribution_partners_guard before insert or update on public.distribution_partners
  for each row execute function app.guard_distribution_partner();

create or replace function app.guard_growth_experiment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and new.source = 'agent_live'
     and (tg_op = 'INSERT' or old.source is distinct from 'agent_live') then
    raise exception 'model-proposed experiments can only be recorded by the agent runtime' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.status not in ('planned', 'approved', 'cancelled') then
    raise exception 'new experiments start as planned; record running/completed only after it actually happens' using errcode = '42501';
  end if;
  if new.status in ('approved', 'running', 'completed')
     and (new.needs_external_execution or new.needs_spending)
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.approval_id is distinct from new.approval_id
          or old.needs_spending is distinct from new.needs_spending or old.needs_external_execution is distinct from new.needs_external_execution)
     and not app.has_venture_approval(new.approval_id, new.organization_id, new.venture_id,
           case when new.needs_spending then array['external_spending', 'budget_allocation']
                else array['external_spending', 'budget_allocation', 'contract_commitment', 'other'] end) then
    raise exception 'this experiment is executed externally or spends money: link an APPROVED approval before marking it approved, running or completed' using errcode = '42501';
  end if;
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
create trigger growth_experiments_guard before insert or update on public.growth_experiments
  for each row execute function app.guard_growth_experiment();

-- -----------------------------------------------------------------------------
-- Grants (Supabase grants ALL on new tables by default — narrow them)
-- -----------------------------------------------------------------------------
revoke all on public.gtm_plans, public.channel_assessments, public.distribution_partners, public.revenue_models, public.growth_experiments from anon;
grant select, insert, update, delete on public.gtm_plans, public.channel_assessments, public.distribution_partners, public.revenue_models, public.growth_experiments to authenticated;
revoke truncate, references, trigger on public.gtm_plans, public.channel_assessments, public.distribution_partners, public.revenue_models, public.growth_experiments from authenticated;
revoke all on function app.has_venture_approval(uuid, uuid, uuid, text[]) from public, anon;
grant execute on function app.has_venture_approval(uuid, uuid, uuid, text[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security: read member; write analyst+; delete admin+
-- -----------------------------------------------------------------------------
alter table public.gtm_plans enable row level security;
alter table public.channel_assessments enable row level security;
alter table public.distribution_partners enable row level security;
alter table public.revenue_models enable row level security;
alter table public.growth_experiments enable row level security;

create policy gtm_plans_select on public.gtm_plans for select to authenticated using (app.is_member(organization_id));
create policy gtm_plans_insert on public.gtm_plans for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy gtm_plans_update on public.gtm_plans for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy gtm_plans_delete on public.gtm_plans for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy channel_assessments_select on public.channel_assessments for select to authenticated using (app.is_member(organization_id));
create policy channel_assessments_insert on public.channel_assessments for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy channel_assessments_update on public.channel_assessments for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy channel_assessments_delete on public.channel_assessments for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy distribution_partners_select on public.distribution_partners for select to authenticated using (app.is_member(organization_id));
create policy distribution_partners_insert on public.distribution_partners for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy distribution_partners_update on public.distribution_partners for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy distribution_partners_delete on public.distribution_partners for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy revenue_models_select on public.revenue_models for select to authenticated using (app.is_member(organization_id));
create policy revenue_models_insert on public.revenue_models for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy revenue_models_update on public.revenue_models for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy revenue_models_delete on public.revenue_models for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy growth_experiments_select on public.growth_experiments for select to authenticated using (app.is_member(organization_id));
create policy growth_experiments_insert on public.growth_experiments for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy growth_experiments_update on public.growth_experiments for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy growth_experiments_delete on public.growth_experiments for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

-- -----------------------------------------------------------------------------
-- Agent registry: three specialised GTM agents (disabled, not implemented).
-- Distribution Research and Revenue Modeling reuse gtm_research and
-- financial_analysis. Inserts skip rows that already exist.
-- -----------------------------------------------------------------------------
insert into public.agents (organization_id, key, name, category, description, responsibilities)
select o.id, a.key, a.name, a.category, a.description, a.responsibilities
  from public.organizations o
 cross join (values
   ('customer_intelligence', 'Customer Intelligence Agent', 'gtm_research', 'Defines ICP, segments, personas, buying stakeholders, pains, triggers, willingness to pay, objections and alternatives.', 'Draft customer profiles from recorded evidence; separate research-backed findings from assumptions; never invent prices.'),
   ('gtm_strategy', 'GTM Strategy Agent', 'gtm_research', 'Drafts positioning, messaging, pricing, launch, retention and expansion strategy per business model.', 'Assemble GTM strategy drafts for human review; fill empty sections only.'),
   ('growth_experiments', 'Growth Experiment Planning Agent', 'gtm_research', 'Proposes low-cost, fast, measurable growth experiments per channel.', 'Plan experiments with success and failure criteria; never execute them; external execution needs approval.')
 ) as a(key, name, category, description, responsibilities)
on conflict (organization_id, key) do nothing;

-- New organizations get the same registry (function body = 20261212000200 + three rows).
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
    (v_org, 'growth_experiments', 'Growth Experiment Planning Agent', 'gtm_research', 'Proposes low-cost, fast, measurable growth experiments per channel.', 'Plan experiments with success and failure criteria; never execute them; external execution needs approval.');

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
