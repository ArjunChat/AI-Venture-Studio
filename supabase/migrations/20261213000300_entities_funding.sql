-- =============================================================================
-- VentureOS — Migration 20261213000300: Legal entities & Funding Intelligence (additive)
-- =============================================================================
-- VentureOS is not incorporated. Nothing here assumes a parent company,
-- subsidiary or any legal structure: an organization (workspace) holds
-- ventures, and each venture may OPTIONALLY point at the legal entity that
-- would actually apply for funding (which can be an unincorporated
-- individual). Eligibility is assessed against that actual applicant.
--
-- Never stored: EINs, SSNs, tax IDs, bank details or other identifiers.
--
-- Funding guard rails enforced by the database:
--   * A program's official source can only be marked "verified" with an
--     https URL, by the signed-in user, with a timestamp.
--   * "verified_eligible" requires a verified program source, an applicant
--     entity whose details were verified, a written basis, and is recorded
--     by the signed-in user.
--   * "submitted_externally"/"awarded" require an APPROVED
--     funding_application approval. VentureOS never submits applications;
--     these statuses record what a human did outside the system.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Legal entities (applicants)
-- -----------------------------------------------------------------------------
create table public.legal_entities (
  id                    uuid primary key default gen_random_uuid(),
  organization_id       uuid not null references public.organizations (id) on delete cascade,
  name                  text not null check (char_length(name) between 2 and 200),
  entity_type           text not null default 'unincorporated_individual' check (entity_type in (
                          'unincorporated_individual', 'sole_proprietorship', 'general_partnership', 'llc',
                          'c_corporation', 's_corporation', 'nonprofit', 'university_or_institution', 'other')),
  status                text not null default 'unincorporated' check (status in (
                          'planned', 'unincorporated', 'forming', 'registered', 'dissolved')),
  jurisdiction_country  text check (char_length(jurisdiction_country) <= 80),
  jurisdiction_region   text check (char_length(jurisdiction_region) <= 120),
  principal_location    text check (char_length(principal_location) <= 200),
  formation_date        date,
  is_for_profit         boolean,
  -- Percentages are self-reported until verified; NULL = unknown.
  us_ownership_pct      numeric(5, 2) check (us_ownership_pct between 0 and 100),
  employee_count        integer check (employee_count >= 0),
  ownership_notes       text check (char_length(ownership_notes) <= 5000),
  control_notes         text check (char_length(control_notes) <= 5000),
  notes                 text check (char_length(notes) <= 10000),
  details_verified_by   uuid references public.users (id) on delete set null,
  details_verified_at   timestamptz,
  verification_basis    text check (char_length(verification_basis) <= 2000),
  created_by            uuid references public.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (id, organization_id),
  check ((details_verified_at is null) = (details_verified_by is null)),
  check (details_verified_at is null or verification_basis is not null)
);
create index legal_entities_org_idx on public.legal_entities (organization_id);

alter table public.ventures
  add column if not exists legal_entity_id uuid,
  add column if not exists ownership_notes text check (char_length(ownership_notes) <= 5000);
alter table public.ventures
  add constraint ventures_legal_entity_fk foreign key (legal_entity_id, organization_id)
  references public.legal_entities (id, organization_id) on delete set null (legal_entity_id);
create index if not exists ventures_legal_entity_idx on public.ventures (legal_entity_id);

-- -----------------------------------------------------------------------------
-- Funding programs (what exists, per the official source)
-- -----------------------------------------------------------------------------
create table public.funding_programs (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id) on delete cascade,
  name                     text not null check (char_length(name) between 2 and 200),
  sponsor                  text check (char_length(sponsor) <= 200),
  program_type             text not null check (program_type in (
                             'federal_grant', 'sbir_sttr', 'state_grant', 'university_partnership', 'competition',
                             'accelerator_non_equity', 'corporate_program', 'economic_incentive', 'paid_pilot',
                             'sponsored_research', 'cloud_software_credits', 'other')),
  official_url             text check (official_url ~* '^https://'),
  benefit_description      text check (char_length(benefit_description) <= 2000),
  amount_min_usd           numeric(14, 2) check (amount_min_usd >= 0),
  amount_max_usd           numeric(14, 2) check (amount_max_usd >= 0),
  takes_equity             boolean not null default false,
  deadline                 date,
  deadline_note            text check (char_length(deadline_note) <= 300),
  eligibility_rules        text check (char_length(eligibility_rules) <= 10000),
  entity_requirements      text check (char_length(entity_requirements) <= 5000),
  ownership_requirements   text check (char_length(ownership_requirements) <= 5000),
  geographic_restrictions  text check (char_length(geographic_restrictions) <= 2000),
  permitted_use_of_funds   text check (char_length(permitted_use_of_funds) <= 5000),
  matching_requirements    text check (char_length(matching_requirements) <= 2000),
  reporting_requirements   text check (char_length(reporting_requirements) <= 5000),
  source_status            text not null default 'unverified' check (source_status in ('unverified', 'verified', 'outdated')),
  source_verified_by       uuid references public.users (id) on delete set null,
  source_verified_at       timestamptz,
  source_note              text check (char_length(source_note) <= 1000),
  notes                    text check (char_length(notes) <= 10000),
  created_by               uuid references public.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (id, organization_id),
  check (amount_min_usd is null or amount_max_usd is null or amount_min_usd <= amount_max_usd),
  check (source_status <> 'verified' or (official_url is not null and source_verified_by is not null and source_verified_at is not null))
);
create index funding_programs_org_idx on public.funding_programs (organization_id, deadline);

-- -----------------------------------------------------------------------------
-- Funding assessments (fit of one program for one venture / applicant)
-- -----------------------------------------------------------------------------
create table public.funding_assessments (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations (id) on delete cascade,
  program_id               uuid not null,
  venture_id               uuid,
  legal_entity_id          uuid,
  eligibility_status       text not null default 'not_assessed' check (eligibility_status in (
                             'not_assessed', 'potentially_eligible', 'needs_confirmation', 'verified_eligible', 'ineligible')),
  eligibility_rationale    text check (char_length(eligibility_rationale) <= 10000),
  open_questions           text check (char_length(open_questions) <= 5000),
  eligibility_basis        text check (char_length(eligibility_basis) <= 5000),
  eligibility_verified_by  uuid references public.users (id) on delete set null,
  eligibility_verified_at  timestamptz,
  fit_notes                text check (char_length(fit_notes) <= 5000),
  priority                 text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  application_status       text not null default 'identified' check (application_status in (
                             'identified', 'researching', 'preparing', 'submitted_externally', 'awarded',
                             'rejected', 'withdrawn', 'not_pursuing')),
  approval_id              uuid,
  next_action              text check (char_length(next_action) <= 500),
  next_action_due          date,
  created_by               uuid references public.users (id) on delete set null,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (id, organization_id),
  foreign key (program_id, organization_id) references public.funding_programs (id, organization_id) on delete cascade,
  foreign key (venture_id, organization_id) references public.ventures (id, organization_id) on delete set null (venture_id),
  foreign key (legal_entity_id, organization_id) references public.legal_entities (id, organization_id) on delete set null (legal_entity_id),
  foreign key (approval_id, organization_id) references public.approvals (id, organization_id) on delete set null (approval_id),
  check (venture_id is not null or legal_entity_id is not null),
  check (eligibility_status <> 'verified_eligible' or (
    legal_entity_id is not null and eligibility_basis is not null
    and eligibility_verified_by is not null and eligibility_verified_at is not null))
);
create index funding_assessments_org_idx on public.funding_assessments (organization_id, application_status);
create index funding_assessments_program_idx on public.funding_assessments (program_id);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create trigger legal_entities_touch_updated_at before update on public.legal_entities
  for each row execute function app.touch_updated_at();
create trigger funding_programs_touch_updated_at before update on public.funding_programs
  for each row execute function app.touch_updated_at();
create trigger funding_assessments_touch_updated_at before update on public.funding_assessments
  for each row execute function app.touch_updated_at();

-- Verifiers are always the signed-in user (end-user context).
create or replace function app.guard_entity_verifier() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context()
     and new.details_verified_by is not null
     and (tg_op = 'INSERT' or new.details_verified_by is distinct from old.details_verified_by
          or new.details_verified_at is distinct from old.details_verified_at)
     and new.details_verified_by is distinct from auth.uid() then
    raise exception 'entity details can only be verified by the signed-in user' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger legal_entities_guard_verifier before insert or update on public.legal_entities
  for each row execute function app.guard_entity_verifier();

create or replace function app.guard_funding_program() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context()
     and new.source_verified_by is not null
     and (tg_op = 'INSERT' or new.source_verified_by is distinct from old.source_verified_by
          or new.source_verified_at is distinct from old.source_verified_at)
     and new.source_verified_by is distinct from auth.uid() then
    raise exception 'a funding source can only be verified by the signed-in user' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger funding_programs_guard before insert or update on public.funding_programs
  for each row execute function app.guard_funding_program();

create or replace function app.guard_funding_assessment() returns trigger
language plpgsql set search_path = '' as $$
declare
  ok boolean;
begin
  if new.eligibility_status = 'verified_eligible' then
    if app.is_end_user_context()
       and (tg_op = 'INSERT' or old.eligibility_status is distinct from 'verified_eligible'
            or new.eligibility_verified_by is distinct from old.eligibility_verified_by)
       and new.eligibility_verified_by is distinct from auth.uid() then
      raise exception 'eligibility can only be verified by the signed-in user' using errcode = '42501';
    end if;
    select exists (select 1 from public.funding_programs p
                    where p.id = new.program_id and p.organization_id = new.organization_id and p.source_status = 'verified')
      into ok;
    if not ok then
      raise exception 'verified eligibility requires the program''s official source to be verified first' using errcode = '42501';
    end if;
    select exists (select 1 from public.legal_entities e
                    where e.id = new.legal_entity_id and e.organization_id = new.organization_id and e.details_verified_at is not null)
      into ok;
    if not ok then
      raise exception 'verified eligibility requires a verified applicant legal entity' using errcode = '42501';
    end if;
  end if;
  if new.application_status in ('submitted_externally', 'awarded')
     and (tg_op = 'INSERT' or old.application_status is distinct from new.application_status) then
    select exists (select 1 from public.approvals a
                    where a.id = new.approval_id and a.organization_id = new.organization_id
                      and a.approval_type = 'funding_application' and a.status = 'approved')
      into ok;
    if not ok then
      raise exception 'recording a funding application as submitted requires an approved funding application approval' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger funding_assessments_guard before insert or update on public.funding_assessments
  for each row execute function app.guard_funding_assessment();

-- -----------------------------------------------------------------------------
-- Grants (Supabase grants ALL on new tables by default — narrow them)
-- -----------------------------------------------------------------------------
revoke all on public.legal_entities, public.funding_programs, public.funding_assessments from anon;
grant select, insert, update, delete on public.legal_entities, public.funding_programs, public.funding_assessments to authenticated;
revoke truncate, references, trigger on public.legal_entities, public.funding_programs, public.funding_assessments from authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
--   legal_entities      : read member; write/delete admin+ (ownership & legal data)
--   funding_programs    : read member; write analyst+; delete admin+
--   funding_assessments : read member; write analyst+; delete admin+
-- -----------------------------------------------------------------------------
alter table public.legal_entities enable row level security;
alter table public.funding_programs enable row level security;
alter table public.funding_assessments enable row level security;

create policy legal_entities_select on public.legal_entities for select to authenticated using (app.is_member(organization_id));
create policy legal_entities_insert on public.legal_entities for insert to authenticated with check (app.has_min_role(organization_id, 'admin'));
create policy legal_entities_update on public.legal_entities for update to authenticated
  using (app.has_min_role(organization_id, 'admin')) with check (app.has_min_role(organization_id, 'admin'));
create policy legal_entities_delete on public.legal_entities for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy funding_programs_select on public.funding_programs for select to authenticated using (app.is_member(organization_id));
create policy funding_programs_insert on public.funding_programs for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy funding_programs_update on public.funding_programs for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy funding_programs_delete on public.funding_programs for delete to authenticated using (app.has_min_role(organization_id, 'admin'));

create policy funding_assessments_select on public.funding_assessments for select to authenticated using (app.is_member(organization_id));
create policy funding_assessments_insert on public.funding_assessments for insert to authenticated with check (app.has_min_role(organization_id, 'analyst'));
create policy funding_assessments_update on public.funding_assessments for update to authenticated
  using (app.has_min_role(organization_id, 'analyst')) with check (app.has_min_role(organization_id, 'analyst'));
create policy funding_assessments_delete on public.funding_assessments for delete to authenticated using (app.has_min_role(organization_id, 'admin'));
