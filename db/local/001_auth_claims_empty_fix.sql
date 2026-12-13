-- LOCAL DEVELOPMENT ONLY (never applied to Supabase).
-- After a transaction that set request.jwt.claims locally, the setting reads
-- back as '' (not NULL) in the same session, and ''::jsonb raises "invalid
-- input syntax for type json". Supabase's own definitions guard with nullif;
-- match them so service-context statements that fire auth.uid() work.

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ), ''
  )::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.role', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
    ), ''
  )::text
$$;
