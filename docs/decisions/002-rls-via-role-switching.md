# ADR-002: RLS on every request via role switching

**Status:** Accepted · 2026-12-12

## Context
Server-side code connects to Postgres with a privileged connection. If authorization lived only in application code, a single missed check would expose or corrupt another tenant's data, or bypass the human approval gate.

## Decision
- Every user-initiated database operation runs inside `db.withUser(claims, fn)`:
  - It opens a transaction.
  - It sets `request.jwt.claims` with Supabase's claim shape, so `auth.uid()` works the same way.
  - It runs `SET LOCAL ROLE authenticated`.
- RLS policies, security-definer helpers in the private `app` schema, and guard triggers then enforce:
  - tenancy
  - role minimums
  - the approval gate
  - append-only logs
- `withService` (which bypasses RLS) is limited to authentication, migrations and health checks.
- Services still call `authorize()` first, so users get clear messages. RLS is the backstop.

## Consequences
- Defence in depth. Integration tests check that the DB rejects forbidden operations even when the service check is bypassed.
- Every request costs a transaction plus two `set` statements, which is negligible at this scale.
- Domain writes and their audit records share a transaction, so audit is atomic.
