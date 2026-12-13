# Architecture Decision Records

| # | Decision | Status |
|---|---|---|
| [001](001-dual-mode-database.md) | Embedded PGlite locally, Supabase Postgres in deployment — same migrations | Accepted |
| [002](002-rls-via-role-switching.md) | Enforce RLS on every request by switching to the `authenticated` role with JWT claims | Accepted |
| [003](003-dynamic-rendering.md) | All authenticated pages render dynamically; `cacheComponents` off | Accepted |
| [004](004-local-auth-fallback.md) | Local email/password auth when Supabase Auth is not configured | Accepted |
| [005](005-agents-dry-run-only.md) | Agents are registered and dry-runnable only; no model calls in Phase 1 | Accepted |
| [006](006-api-auth-and-csrf.md) | API: bearer tokens with separate audience; Origin check for cookie writes | Accepted |
