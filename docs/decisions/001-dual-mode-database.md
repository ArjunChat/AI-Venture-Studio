# ADR-001: Dual-mode database (PGlite locally, Postgres/Supabase in deployment)

**Status:** Accepted · 2026-12-12

## Context
VentureOS targets Supabase, but no Supabase credentials exist in the build environment. The brief says it must "run locally and actually work" and must not pretend a live database exists. A JSON file or SQLite fallback would not exercise our most important controls: RLS, triggers and CHECK constraints.

## Decision
- A `Database` interface has two adapters:
  - **PGlite** (Postgres 17 compiled to WASM, persisted in `.data/pglite`), the default.
  - **postgres.js**, used when `DATABASE_URL` is set.
- Both run the **same** SQL migrations from `supabase/migrations`.
- A local-only shim (`db/local/000_supabase_compat.sql`) recreates the parts of Supabase the migrations rely on: the `auth` schema, `auth.uid()` and the roles. The shim is applied only to PGlite, or to vanilla Postgres when explicitly requested.
- Remote databases are migrated only on demand (`npm run db:migrate`), never on boot.

## Consequences
- Zero-config local runs and tests use real Postgres semantics, including RLS. Integration tests run against in-memory PGlite.
- PGlite is single-process. It is not meant for multi-instance production; use Supabase/Postgres there.
- Supabase-specific behaviour (GoTrue, its JWT format) is emulated, so it must be checked against a real project before launch. This is not done yet.
