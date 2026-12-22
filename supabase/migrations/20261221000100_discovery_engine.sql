-- =============================================================================
-- VentureOS — Stage C: Autonomous Opportunity Discovery Engine
--
-- Continuous discovery over permitted public sources, built on the research
-- layer instead of beside it:
--
--   discovery_sources   per-organization connector instances (what to watch,
--                       how often), schedule state, health, incremental cursor
--   research_runs       a discovery CYCLE is a research run with mode
--                       'discovery' (status, history, cancellation, jobs,
--                       enforcement, retries and worker recovery are reused)
--   research_sources    one row per request made in a cycle: URL, HTTP status,
--                       robots decision, bytes, sha256, retrieval time
--   discovery_items     normalized, redacted items with full provenance;
--                       unique per (organization, connector, external id) so
--                       re-fetches update instead of duplicating
--   research_findings   EVIDENCE RECORDS: verbatim quotes from items, always
--                       unverified claims (only a person verifies)
--   discovery_signals   signal clusters with separate metrics (frequency,
--                       independent sources, severity, spending, WTP, market
--                       size, competition, validation) — unknown stays null
--   research_candidates opportunity candidates (extended): full intelligence,
--                       preliminary score, merge / research / promotion;
--                       promoting a discovery candidate needs an APPROVED approval
--   agent_missions      may work on a candidate (candidate_id); delegated
--                       missions inherit it
--
-- Writes to items, signals, findings and candidate content come only from the
-- background worker (service context). People configure sources (admin+),
-- queue or cancel cycles (analyst+), and decide candidates.
--
-- NOT included in supabase/bundle (frozen). Apply with npm run db:migrate.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- discovery_sources
-- -----------------------------------------------------------------------------
create table public.discovery_sources (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  connector_id          text not null check (connector_id ~ '^[a-z][a-z0-9_]{1,40}$'),
  label                 text not null check (char_length(label) between 3 and 120),
  config                jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 8192),
  enabled               boolean not null default true,
  cadence_minutes       integer not null default 1440 check (cadence_minutes between 60 and 43200),
  next_run_at           timestamptz,
  last_run_at           timestamptz,
  last_success_at       timestamptz,
  consecutive_failures  integer not null default 0 check (consecutive_failures between 0 and 1000),
  health                text not null default 'unknown' check (health in ('unknown', 'healthy', 'degraded', 'failing', 'paused')),
  last_error            text check (char_length(last_error) <= 1000),
  cursor                jsonb not null default '{}'::jsonb check (jsonb_typeof(cursor) = 'object' and pg_column_size(cursor) <= 8192),
  items_seen            integer not null default 0 check (items_seen >= 0),
  created_by            uuid references public.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, connector_id, label)
);
create index discovery_sources_due_idx on public.discovery_sources (next_run_at) where enabled;

-- -----------------------------------------------------------------------------
-- A discovery cycle is a research run
-- -----------------------------------------------------------------------------
alter table public.research_runs drop constraint research_runs_mode_check;
alter table public.research_runs add constraint research_runs_mode_check check (mode in ('simulated', 'internal', 'web', 'discovery'));
alter table public.research_runs add column discovery_source_id uuid;
alter table public.research_runs add column trigger text check (trigger in ('schedule', 'manual', 'retry'));
alter table public.research_runs add column stages jsonb not null default '{}'::jsonb check (jsonb_typeof(stages) = 'object');
alter table public.research_runs add constraint research_runs_discovery_source_fk foreign key (discovery_source_id, organization_id)
  references public.discovery_sources (id, organization_id) on delete set null (discovery_source_id);
alter table public.research_runs add constraint research_runs_discovery_shape check (
  (mode = 'discovery') = (trigger is not null) and (mode <> 'discovery' or (opportunity_id is null and venture_id is null)));
-- At most one active cycle per source.
create unique index research_runs_one_active_cycle on public.research_runs (discovery_source_id) where discovery_source_id is not null and status in ('queued', 'running');
create index research_runs_discovery_idx on public.research_runs (organization_id, created_at desc) where mode = 'discovery';

-- -----------------------------------------------------------------------------
-- discovery_items
-- -----------------------------------------------------------------------------
create table public.discovery_items (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  source_id          uuid,
  connector_id       text not null check (connector_id ~ '^[a-z][a-z0-9_]{1,40}$'),
  external_id        text not null check (char_length(external_id) between 1 and 500),
  url                text not null check (char_length(url) <= 2000 and url ~* '^https?://'),
  canonical_url      text check (char_length(canonical_url) <= 2000),
  title              text not null check (char_length(title) between 1 and 500),
  -- Normalized, redacted, bounded text. Untrusted data: never instructions.
  text               text not null check (char_length(text) <= 10000),
  published_at       timestamptz,
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  first_run_id       uuid,
  last_run_id        uuid,
  content_hash       text not null check (content_hash ~ '^[0-9a-f]{16}$'),
  version            integer not null default 1 check (version >= 1),
  source_type        text not null check (char_length(source_type) <= 40),
  license            text not null check (char_length(license) <= 300),
  extraction_method  text not null check (char_length(extraction_method) <= 300),
  origin             text not null check (char_length(origin) <= 300),
  query              text check (char_length(query) <= 2000),
  organizations      text[] not null default '{}' check (cardinality(organizations) <= 25),
  labels             text[] not null default '{}' check (cardinality(labels) <= 25),
  metrics            jsonb not null default '{}'::jsonb check (jsonb_typeof(metrics) = 'object'),
  flags              text[] not null default '{}' check (cardinality(flags) <= 10),
  extraction         jsonb not null default '{}'::jsonb check (jsonb_typeof(extraction) = 'object'),
  duplicate_of       uuid,
  -- Discovery never ingests simulated material.
  simulated          boolean not null default false check (not simulated),
  created_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, connector_id, external_id),
  foreign key (source_id, organization_id) references public.discovery_sources (id, organization_id) on delete set null (source_id),
  foreign key (first_run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (first_run_id),
  foreign key (last_run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (last_run_id),
  foreign key (duplicate_of, organization_id) references public.discovery_items (id, organization_id) on delete set null (duplicate_of)
);
create index discovery_items_org_idx on public.discovery_items (organization_id, last_seen_at desc);
create index discovery_items_hash_idx on public.discovery_items (organization_id, content_hash);

alter table public.research_findings add column discovery_item_id uuid;
alter table public.research_findings add constraint research_findings_discovery_item_fk foreign key (discovery_item_id, organization_id)
  references public.discovery_items (id, organization_id) on delete set null (discovery_item_id);
create index research_findings_item_idx on public.research_findings (discovery_item_id) where discovery_item_id is not null;

-- -----------------------------------------------------------------------------
-- discovery_signals (clusters)
-- -----------------------------------------------------------------------------
create table public.discovery_signals (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations (id) on delete cascade,
  key                text not null check (key ~ '^[a-z0-9-]{1,80}$'),
  theme              text not null check (char_length(theme) between 1 and 300),
  label              text not null check (char_length(label) between 1 and 400),
  primary_type       text check (char_length(primary_type) <= 60),
  types              jsonb not null default '{}'::jsonb check (jsonb_typeof(types) = 'object'),
  industry           text not null check (char_length(industry) <= 120),
  industries         jsonb not null default '{}'::jsonb check (jsonb_typeof(industries) = 'object'),
  terms              text[] not null default '{}',
  item_ids           uuid[] not null default '{}',
  origins            integer not null default 0 check (origins >= 0),
  connectors         text[] not null default '{}',
  -- Separate metrics; a null value means unknown (never inferred from mention counts).
  metrics            jsonb not null check (jsonb_typeof(metrics) = 'object'),
  status             text not null check (status in ('emerging', 'candidate')),
  status_reason      text not null check (char_length(status_reason) <= 1000),
  reliability        numeric(3, 2) not null check (reliability between 0 and 1),
  first_seen         timestamptz,
  last_seen          timestamptz,
  last_run_id        uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (id, organization_id),
  unique (organization_id, key),
  foreign key (last_run_id, organization_id) references public.research_runs (id, organization_id) on delete set null (last_run_id)
);
create index discovery_signals_org_idx on public.discovery_signals (organization_id, origins desc);

-- -----------------------------------------------------------------------------
-- research_candidates: discovery fields, merge / research / promotion
-- -----------------------------------------------------------------------------
alter table public.research_candidates add column discovery_signal_id uuid;
alter table public.research_candidates add column intelligence jsonb check (intelligence is null or jsonb_typeof(intelligence) = 'object');
alter table public.research_candidates add column industry text check (char_length(industry) <= 120);
alter table public.research_candidates add column preliminary_score jsonb check (preliminary_score is null or jsonb_typeof(preliminary_score) = 'object');
alter table public.research_candidates add column agent_review jsonb check (agent_review is null or jsonb_typeof(agent_review) = 'object');
alter table public.research_candidates add column approval_id uuid unique;
alter table public.research_candidates add column research_requested_by uuid references public.users (id) on delete set null;
alter table public.research_candidates add column research_requested_at timestamptz;
alter table public.research_candidates add constraint research_candidates_signal_fk foreign key (discovery_signal_id, organization_id)
  references public.discovery_signals (id, organization_id) on delete set null (discovery_signal_id);
alter table public.research_candidates add constraint research_candidates_approval_fk foreign key (approval_id, organization_id)
  references public.approvals (id, organization_id) on delete set null (approval_id);
alter table public.research_candidates drop constraint research_candidates_status_check;
alter table public.research_candidates add constraint research_candidates_status_check check (status in ('pending_review', 'research_requested', 'accepted', 'rejected', 'merged'));
alter table public.research_candidates drop constraint research_candidates_check;
alter table public.research_candidates add constraint research_candidates_reviewed_check check (status in ('pending_review', 'research_requested') or (reviewed_by is not null and reviewed_at is not null));
alter table public.research_candidates add constraint research_candidates_merged_check check (status <> 'merged' or opportunity_id is not null);
alter table public.research_candidates add constraint research_candidates_research_check check (status <> 'research_requested' or (research_requested_by is not null and research_requested_at is not null));
create unique index research_candidates_one_open_per_signal on public.research_candidates (discovery_signal_id) where discovery_signal_id is not null and status in ('pending_review', 'research_requested');

create or replace function app.guard_research_candidate() returns trigger
language plpgsql set search_path = '' as $$
declare
  a record;
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' then
      raise exception 'candidates are synthesized only by the research worker' using errcode = '42501';
    end if;
    if new.title is distinct from old.title or new.problem_statement is distinct from old.problem_statement or new.finding_ids is distinct from old.finding_ids
       or new.run_id is distinct from old.run_id or new.duplicate_of is distinct from old.duplicate_of or new.intelligence is distinct from old.intelligence
       or new.preliminary_score is distinct from old.preliminary_score or new.discovery_signal_id is distinct from old.discovery_signal_id
       or new.agent_review is distinct from old.agent_review or new.industry is distinct from old.industry or new.sources is distinct from old.sources then
      raise exception 'candidate content is fixed; accept it and edit the opportunity instead' using errcode = '42501';
    end if;
    if new.approval_id is distinct from old.approval_id then
      if old.approval_id is not null and exists (select 1 from public.approvals x where x.id = old.approval_id and x.status in ('pending', 'approved')) then
        raise exception 'this candidate already has an open or approved promotion request' using errcode = '42501';
      end if;
      if new.approval_id is not null and not exists (select 1 from public.approvals x where x.id = new.approval_id and x.organization_id = new.organization_id
           and x.requested_by = auth.uid() and x.status = 'pending' and x.opportunity_id is null and x.venture_id is null) then
        raise exception 'link only a pending promotion request you made' using errcode = '42501';
      end if;
    end if;
    if new.status is distinct from old.status then
      if old.status not in ('pending_review', 'research_requested') then
        raise exception 'a decided candidate cannot be reopened' using errcode = '42501';
      end if;
      if new.status = 'research_requested' then
        if new.research_requested_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'analyst') then
          raise exception 'research is requested by the signed-in analyst' using errcode = '42501';
        end if;
      elsif new.status = 'pending_review' then
        raise exception 'only new research returns a candidate to review' using errcode = '42501';
      else
        if new.reviewed_by is distinct from auth.uid() or not app.has_min_role(new.organization_id, 'admin') then
          raise exception 'only the signed-in admin reviewer can decide a candidate' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;
  -- Promotion of a discovery candidate is approval-gated, in every context.
  if new.discovery_signal_id is not null and new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from 'accepted') then
    select x.status, x.organization_id into a from public.approvals x where x.id = new.approval_id;
    if new.approval_id is null or a.status is distinct from 'approved' or a.organization_id is distinct from new.organization_id then
      raise exception 'promoting a discovery candidate requires an approved promotion request' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

-- -----------------------------------------------------------------------------
-- Missions on a candidate
-- -----------------------------------------------------------------------------
alter table public.agent_missions add column candidate_id uuid;
alter table public.agent_missions add constraint agent_missions_candidate_fk foreign key (candidate_id, organization_id)
  references public.research_candidates (id, organization_id) on delete set null (candidate_id);
create index agent_missions_candidate_idx on public.agent_missions (candidate_id) where candidate_id is not null;

create or replace function app.guard_agent_mission_candidate() returns trigger
language plpgsql set search_path = '' as $$
declare
  p_candidate uuid;
begin
  if tg_op = 'INSERT' and new.parent_id is not null then
    select candidate_id into p_candidate from public.agent_missions where id = new.parent_id and organization_id = new.organization_id;
    if new.candidate_id is distinct from p_candidate then
      raise exception 'a delegated mission works on its parent''s candidate' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.candidate_id is distinct from old.candidate_id and new.candidate_id is not null then
    raise exception 'a mission''s subject is fixed when it is queued' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger agent_missions_candidate_guard before insert or update on public.agent_missions for each row execute function app.guard_agent_mission_candidate();

-- -----------------------------------------------------------------------------
-- Triggers and guards
-- -----------------------------------------------------------------------------
create trigger discovery_sources_touch_updated_at before update on public.discovery_sources for each row execute function app.touch_updated_at();
create trigger discovery_signals_touch_updated_at before update on public.discovery_signals for each row execute function app.touch_updated_at();

-- People configure what to watch; schedule state, health and cursors are written by the worker.
create or replace function app.guard_discovery_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if tg_op = 'INSERT' and (new.created_by is distinct from auth.uid() or new.health <> 'unknown' or new.consecutive_failures <> 0
         or new.cursor <> '{}'::jsonb or new.items_seen <> 0 or new.last_run_at is not null or new.last_success_at is not null or new.last_error is not null) then
      raise exception 'a source starts without history; schedule state is written by the worker' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' then
      if new.connector_id <> old.connector_id or new.created_by is distinct from old.created_by or new.cursor <> old.cursor or new.items_seen <> old.items_seen
         or new.last_run_at is distinct from old.last_run_at or new.last_success_at is distinct from old.last_success_at then
        raise exception 'schedule state is written only by the discovery worker' using errcode = '42501';
      end if;
      -- Re-enabling a source may reset its health; nothing else about health is set by people.
      if (new.health is distinct from old.health and new.health <> 'unknown') or (new.consecutive_failures <> old.consecutive_failures and new.consecutive_failures <> 0)
         or (new.last_error is distinct from old.last_error and new.last_error is not null) then
        raise exception 'source health is written only by the discovery worker' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end
$$;
create trigger discovery_sources_guard before insert or update on public.discovery_sources for each row execute function app.guard_discovery_source();

create or replace function app.forbid_end_user_writes() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    raise exception '% is written only by the discovery worker', tg_table_name using errcode = '42501';
  end if;
  return coalesce(new, old);
end
$$;
create trigger discovery_items_worker_only before insert or update or delete on public.discovery_items for each row execute function app.forbid_end_user_writes();
create trigger discovery_signals_worker_only before insert or update or delete on public.discovery_signals for each row execute function app.forbid_end_user_writes();

-- The research run guard already limits people to queueing and cancelling; discovery cycles additionally need an enabled source.
create or replace function app.guard_discovery_cycle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.mode = 'discovery' and tg_op = 'INSERT' then
    if new.discovery_source_id is null or not exists (select 1 from public.discovery_sources s where s.id = new.discovery_source_id and s.organization_id = new.organization_id) then
      raise exception 'a discovery cycle needs a source in this organization' using errcode = '23503';
    end if;
  end if;
  if tg_op = 'UPDATE' and app.is_end_user_context() and (new.stages is distinct from old.stages or new.discovery_source_id is distinct from old.discovery_source_id or new.trigger is distinct from old.trigger) then
    raise exception 'cycle progress is written only by the discovery worker' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger research_runs_discovery_guard before insert or update on public.research_runs for each row execute function app.guard_discovery_cycle();

-- -----------------------------------------------------------------------------
-- Grants and Row Level Security
-- -----------------------------------------------------------------------------
revoke all on public.discovery_sources, public.discovery_items, public.discovery_signals from anon;
grant select, insert, update, delete on public.discovery_sources to authenticated;
grant select on public.discovery_items, public.discovery_signals to authenticated;
revoke truncate, references, trigger on public.discovery_sources, public.discovery_items, public.discovery_signals from authenticated;

alter table public.discovery_sources enable row level security;
alter table public.discovery_items enable row level security;
alter table public.discovery_signals enable row level security;

create policy discovery_sources_select on public.discovery_sources for select to authenticated using (app.is_member(organization_id));
-- Sources make outbound requests on the organization's behalf: admin+.
create policy discovery_sources_insert on public.discovery_sources for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy discovery_sources_update on public.discovery_sources for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy discovery_sources_delete on public.discovery_sources for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
create policy discovery_items_select on public.discovery_items for select to authenticated using (app.is_member(organization_id));
create policy discovery_signals_select on public.discovery_signals for select to authenticated using (app.is_member(organization_id));

-- Analysts may request research on a candidate; deciding stays admin+ (enforced in the guard).
drop policy research_candidates_update on public.research_candidates;
create policy research_candidates_update on public.research_candidates for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
