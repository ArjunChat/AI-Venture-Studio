-- =============================================================================
-- VentureOS — Migration 0300: Supabase hardening (additive, non-destructive)
-- =============================================================================
-- Findings from the Phase 1.5 Supabase review:
--   1. Supabase grants ALL privileges (incl. TRUNCATE, which bypasses RLS and
--      row triggers) on new public tables to anon/authenticated by default.
--   2. Supabase exposes the public schema through the Data API (PostgREST).
--      Any signed-in user can therefore write rows directly, bypassing the
--      service layer. RLS already confines them to their own organization;
--      the guards below stop them forging *who* did something.
--   3. Projects that already had auth users before these migrations need
--      public.users profiles back-filled.
-- Every statement here is idempotent and safe to run on PGlite and Supabase.
-- =============================================================================

-- 1. Least-privilege table grants -------------------------------------------
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- 2. Append-only tables also reject TRUNCATE --------------------------------
drop trigger if exists audit_logs_no_truncate on public.audit_logs;
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function app.forbid_mutation();
drop trigger if exists approval_history_no_truncate on public.approval_history;
create trigger approval_history_no_truncate before truncate on public.approval_history
  for each statement execute function app.forbid_mutation();

-- 3. Attribution integrity for direct (Data API) writes ----------------------
-- A user may only record *themselves* as the verifier of evidence.
create or replace function app.guard_evidence_verifier() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context()
     and new.verified_by is not null
     and (tg_op = 'INSERT' or new.verified_by is distinct from old.verified_by)
     and new.verified_by is distinct from auth.uid() then
    raise exception 'evidence can only be verified by the signed-in user' using errcode = '42501';
  end if;
  return new;
end
$$;
drop trigger if exists opportunity_evidence_guard_verifier on public.opportunity_evidence;
create trigger opportunity_evidence_guard_verifier before insert or update on public.opportunity_evidence
  for each row execute function app.guard_evidence_verifier();

-- Approvals: created pending, and only on the requester's own behalf.
create or replace function app.guard_approval_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_end_user_context() then
    if new.status <> 'pending' or new.decided_by is not null or new.decided_at is not null then
      raise exception 'approvals must be created as pending' using errcode = '42501';
    end if;
    if new.requested_by is distinct from auth.uid() then
      raise exception 'approvals can only be requested on your own behalf' using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

-- 4. Back-fill profiles for pre-existing auth users --------------------------
insert into public.users (id, email, full_name)
select u.id, lower(u.email), nullif(trim(u.raw_user_meta_data ->> 'full_name'), '')
  from auth.users u
 where u.email is not null
   and not exists (select 1 from public.users p where p.id = u.id or p.email = lower(u.email));
