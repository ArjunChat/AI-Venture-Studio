# ADR-004: Local authentication fallback

**Status:** Accepted · 2026-12-12

## Context
Supabase Auth is the target, but without credentials the app would be unusable locally. Stubbing auth or auto-logging users in would violate the security requirements.

## Decision
- When Supabase variables are absent, use local auth:
  - Passwords are hashed with scrypt and checked against a dummy hash for unknown emails, so timing does not reveal which accounts exist.
  - Users live in the shim's `auth.users`, so `auth.uid()` and the profile trigger behave as on Supabase.
  - Sessions are HS256 JWTs in an HttpOnly cookie.
- `SESSION_SECRET` is mandatory in production. In development, a random secret is generated once into `.data/`.
- When `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set, `@supabase/ssr` is used instead, and `DATABASE_URL` is required.

## Consequences
- The full auth flow works offline and in tests, using the same RLS model.
- Local mode has no password reset, email verification or MFA, because it cannot send email by design. Production deployments should use Supabase Auth.
- The Supabase path is implemented following the documented pattern but is **unverified** against a live project.
