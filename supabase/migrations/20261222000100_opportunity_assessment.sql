-- =============================================================================
-- VentureOS — Stage D: Autonomous Opportunity Intelligence & Validation
--
-- Extends discovery and research instead of adding a parallel system:
--
--   research_runs          an ASSESSMENT is a research run (mode 'assessment')
--                          on one discovery candidate: queued jobs, history,
--                          cancellation, retries, worker recovery and the
--                          per-request log (research_sources) are reused
--   market_statistics      published public statistics the worker retrieved
--                          (Census CBP, USAspending, SEC, Federal Register),
--                          each with its provenance; organization-scoped so
--                          what one organization looks up is never visible
--                          to another
--   opportunity_assessments append-only, versioned assessment of a candidate:
--                          market, demand, competition, sizing, commercial
--                          score, tier, validation pack, the ten questions
--   research_candidates    latest tier / bands / assessment, and assumptions
--                          a person entered (labelled as theirs everywhere)
--   candidate_outcomes     append-only real outcomes (approved, validated,
--                          rejected, abandoned) with a snapshot for learning
--   ranking_calibrations   proposed weight changes with their backtest; only
--                          an admin applies one, and the impact is recorded
--
-- Assessments, statistics and tiers are written only by the background
-- worker. Nothing here approves a venture: promotion stays approval-gated.
--
-- NOT included in supabase/bundle (frozen). Apply with npm run db:migrate.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Assessment runs
-- -----------------------------------------------------------------------------
alter table public.research_runs drop constraint research_runs_mode_check;
alter table public.research_runs add constraint research_runs_mode_check check (mode in ('simulated', 'internal', 'web', 'discovery', 'assessment'));
alter table public.research_runs drop constraint research_runs_trigger_check;
alter table public.research_runs add constraint research_runs_trigger_check check (trigger in ('schedule', 'manual', 'retry', 'discovery', 'follow_up'));
alter table public.research_runs add column candidate_id uuid;
alter table public.research_runs add constraint research_runs_candidate_fk foreign key (candidate_id, organization_id)
  references public.research_candidates (id, organization_id) on delete cascade
  deferrable initially deferred; -- runs ↔ candidates is a cycle (research_candidates.run_id); checked at commit
alter table public.research_runs drop constraint research_runs_discovery_shape;
alter table public.research_runs add constraint research_runs_discovery_shape check (
  (mode in ('discovery', 'assessment')) = (trigger is not null)
  and (mode not in ('discovery', 'assessment') or (opportunity_id is null and venture_id is null))
  and ((mode = 'assessment') = (candidate_id is not null))
  and (mode <> 'assessment' or discovery_source_id is null));
create unique index research_runs_one_active_assessment on public.research_runs (candidate_id) where candidate_id is not null and status in ('queued', 'running');
create index research_runs_candidate_idx on public.research_runs (candidate_id, created_at desc) where candidate_id is not null;

create or replace function app.guard_assessment_run() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mode = 'assessment' and tg_op = 'INSERT' then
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
create trigger research_runs_assessment_guard before insert or update on public.research_runs for each row execute function app.guard_assessment_run();

-- -----------------------------------------------------------------------------
-- market_statistics
-- -----------------------------------------------------------------------------
create table public.market_statistics (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  dataset          text not null check (dataset in ('census_cbp', 'census_naics_titles', 'usaspending_naics', 'sec_company_tickers', 'sec_company_revenue', 'federal_register_count')),
  -- NAICS code, phrase, CIK or "all"; never personal data.
  subject          text not null check (char_length(subject) between 1 and 200),
  vintage          text not null check (char_length(vintage) between 1 and 40),
  value            jsonb not null check (pg_column_size(value) <= 1500000),
  provenance       jsonb not null check (jsonb_typeof(provenance) = 'object' and provenance ? 'url' and provenance ? 'publisher' and provenance ? 'license'),
  run_id           uuid,
  retrieved_at     timestamptz not null,
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, dataset, subject, vintage),
  check (expires_at > retrieved_at),
  foreign key (run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (run_id)
);
create index market_statistics_lookup_idx on public.market_statistics (organization_id, dataset, subject);

-- -----------------------------------------------------------------------------
-- opportunity_assessments (append-only, versioned)
-- -----------------------------------------------------------------------------
create table public.opportunity_assessments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  candidate_id     uuid not null,
  version          integer not null check (version >= 1),
  run_id           uuid,
  profile          text not null check (profile in ('b2b_saas', 'vertical_saas', 'ai_automation', 'marketplace', 'service_business', 'data_product', 'consumer_software')),
  tier             text not null check (tier in ('high_potential_strong_evidence', 'high_potential_insufficient_evidence', 'moderate', 'weak', 'insufficient_information', 'rejected')),
  commercial_band  text not null check (commercial_band in ('strong', 'promising', 'mixed', 'weak', 'insufficient')),
  demand_band      text not null check (demand_band in ('none', 'anecdotal', 'weak', 'emerging', 'moderate', 'strong')),
  assessment       jsonb not null check (jsonb_typeof(assessment) = 'object' and pg_column_size(assessment) <= 1000000),
  -- What the assessment was computed from (dataset vintages, assumptions, counts): reproducibility.
  inputs           jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object'),
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  unique (candidate_id, version),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade,
  foreign key (run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (run_id)
);
create index opportunity_assessments_candidate_idx on public.opportunity_assessments (candidate_id, version desc);

-- -----------------------------------------------------------------------------
-- research_candidates: latest assessment, tier and assumptions
-- -----------------------------------------------------------------------------
alter table public.research_candidates add column tier text check (tier in ('high_potential_strong_evidence', 'high_potential_insufficient_evidence', 'moderate', 'weak', 'insufficient_information', 'rejected'));
alter table public.research_candidates add column commercial_band text check (commercial_band in ('strong', 'promising', 'mixed', 'weak', 'insufficient'));
alter table public.research_candidates add column demand_band text check (demand_band in ('none', 'anecdotal', 'weak', 'emerging', 'moderate', 'strong'));
alter table public.research_candidates add column latest_assessment_id uuid;
alter table public.research_candidates add column assessed_at timestamptz;
alter table public.research_candidates add column follow_up_at timestamptz;
alter table public.research_candidates add column assumptions jsonb not null default '{}'::jsonb check (jsonb_typeof(assumptions) = 'object' and pg_column_size(assumptions) <= 4096);
alter table public.research_candidates add column assumptions_updated_by uuid references public.users (id) on delete set null;
alter table public.research_candidates add column assumptions_updated_at timestamptz;
alter table public.research_candidates add constraint research_candidates_assessment_fk foreign key (latest_assessment_id, organization_id)
  references public.opportunity_assessments (id, organization_id) on delete set null (latest_assessment_id)
  -- Deferrable: candidate ↔ assessment is a cycle; an organization import inserts both in one transaction.
  deferrable initially deferred;
create index research_candidates_tier_idx on public.research_candidates (organization_id, tier) where discovery_signal_id is not null;

-- Tier, bands and the latest assessment come only from the worker; assumptions are a person's (analyst+), as themselves.
create or replace function app.guard_candidate_assessment() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and tg_op = 'UPDATE' then
    if new.tier is distinct from old.tier or new.commercial_band is distinct from old.commercial_band or new.demand_band is distinct from old.demand_band
       or new.latest_assessment_id is distinct from old.latest_assessment_id or new.assessed_at is distinct from old.assessed_at or new.follow_up_at is distinct from old.follow_up_at then
      raise exception 'assessments are written only by the background worker' using errcode = '42501';
    end if;
    if new.assumptions is distinct from old.assumptions and (new.assumptions_updated_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'analyst')) then
      raise exception 'assumptions are entered by the signed-in analyst' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger research_candidates_assessment_guard before update on public.research_candidates for each row execute function app.guard_candidate_assessment();

-- -----------------------------------------------------------------------------
-- candidate_outcomes (append-only)
-- -----------------------------------------------------------------------------
create table public.candidate_outcomes (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  candidate_id     uuid not null,
  outcome          text not null check (outcome in ('approved', 'validated', 'rejected', 'abandoned')),
  source           text not null check (source in ('decision', 'experiment', 'manual')),
  reason           text check (char_length(reason) <= 2000),
  -- The assessment as it stood (tier, dimensions, connectors): what learning uses.
  snapshot         jsonb not null check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 32768),
  assessment_id    uuid,
  recorded_by      uuid references public.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (candidate_id, organization_id) references public.research_candidates (id, organization_id) on delete cascade,
  foreign key (assessment_id, organization_id) references public.opportunity_assessments (id, organization_id) on delete set null (assessment_id)
);
create index candidate_outcomes_org_idx on public.candidate_outcomes (organization_id, created_at desc);

create or replace function app.guard_candidate_outcome() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() and (new.recorded_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'admin')) then
    raise exception 'an outcome is recorded by the signed-in admin' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger candidate_outcomes_guard before insert on public.candidate_outcomes for each row execute function app.guard_candidate_outcome();
create trigger candidate_outcomes_immutable before update or delete on public.candidate_outcomes for each row execute function app.forbid_mutation_except_cascade();

-- -----------------------------------------------------------------------------
-- ranking_calibrations
-- -----------------------------------------------------------------------------
create table public.ranking_calibrations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id) on delete cascade,
  status           text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'superseded')),
  -- Dimension weight overrides per profile: {"b2b_saas": {"customer_demand": 1.75}}.
  weights          jsonb not null check (jsonb_typeof(weights) = 'object' and pg_column_size(weights) <= 8192),
  proposal         jsonb not null check (jsonb_typeof(proposal) = 'object' and pg_column_size(proposal) <= 65536),
  outcomes_count   integer not null check (outcomes_count >= 0),
  impact           jsonb check (impact is null or jsonb_typeof(impact) = 'object'),
  note             text check (char_length(note) <= 2000),
  proposed_by      uuid references public.users (id) on delete set null,
  decided_by       uuid references public.users (id) on delete set null,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  unique (id, organization_id),
  check (status = 'proposed' or decided_at is not null)
);
create unique index ranking_calibrations_one_applied on public.ranking_calibrations (organization_id) where status = 'applied';

create or replace function app.guard_ranking_calibration() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' and (new.status <> 'proposed' or new.proposed_by is distinct from auth.uid() or new.decided_by is not null or new.impact is not null) then
      raise exception 'a calibration starts as a proposal by the signed-in admin' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      if new.weights is distinct from old.weights or new.proposal is distinct from old.proposal or new.outcomes_count <> old.outcomes_count or new.proposed_by is distinct from old.proposed_by then
        raise exception 'a calibration proposal is fixed; propose a new one' using errcode = '42501';
      end if;
      if not ((old.status = 'proposed' and new.status in ('applied', 'rejected') and new.decided_by = auth.uid())
              or (old.status = 'applied' and new.status = 'superseded')) then
        raise exception 'calibrations move proposed → applied/rejected (by the signed-in admin) or applied → superseded' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end
$$;
create trigger ranking_calibrations_guard before insert or update on public.ranking_calibrations for each row execute function app.guard_ranking_calibration();

-- -----------------------------------------------------------------------------
-- Worker-only tables, touch triggers
-- -----------------------------------------------------------------------------
create trigger market_statistics_worker_only before insert or update or delete on public.market_statistics for each row execute function app.forbid_end_user_writes();
create trigger opportunity_assessments_worker_only before insert or update or delete on public.opportunity_assessments for each row execute function app.forbid_end_user_writes();
-- Assessments are versions: never rewritten, by anyone.
create or replace function app.forbid_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end
$$;
create trigger opportunity_assessments_no_update before update on public.opportunity_assessments for each row execute function app.forbid_update();
create trigger market_statistics_touch_updated_at before update on public.market_statistics for each row execute function app.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Grants and Row Level Security
-- -----------------------------------------------------------------------------
revoke all on public.market_statistics, public.opportunity_assessments, public.candidate_outcomes, public.ranking_calibrations from anon;
grant select on public.market_statistics, public.opportunity_assessments to authenticated;
grant select, insert on public.candidate_outcomes to authenticated;
grant select, insert, update on public.ranking_calibrations to authenticated;
revoke truncate, references, trigger on public.market_statistics, public.opportunity_assessments, public.candidate_outcomes, public.ranking_calibrations from authenticated;

alter table public.market_statistics enable row level security;
alter table public.opportunity_assessments enable row level security;
alter table public.candidate_outcomes enable row level security;
alter table public.ranking_calibrations enable row level security;

create policy market_statistics_select on public.market_statistics for select to authenticated using (app.is_member(organization_id));
create policy opportunity_assessments_select on public.opportunity_assessments for select to authenticated using (app.is_member(organization_id));
create policy candidate_outcomes_select on public.candidate_outcomes for select to authenticated using (app.is_member(organization_id));
create policy candidate_outcomes_insert on public.candidate_outcomes for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy ranking_calibrations_select on public.ranking_calibrations for select to authenticated using (app.is_member(organization_id));
create policy ranking_calibrations_insert on public.ranking_calibrations for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy ranking_calibrations_update on public.ranking_calibrations for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));

-- -----------------------------------------------------------------------------
-- The Opportunity analyst delegates to six specialists (market research,
-- customer problem, competitor mapper, financial analyst, evidence auditor,
-- decision analyst). Child missions still cannot delegate further.
-- -----------------------------------------------------------------------------
alter table public.agent_missions drop constraint agent_missions_max_children_check;
alter table public.agent_missions add constraint agent_missions_max_children_check check (max_children between 0 and 6);
