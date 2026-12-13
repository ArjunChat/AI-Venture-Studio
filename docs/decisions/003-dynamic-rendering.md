# ADR-003: Dynamic rendering for authenticated pages; `cacheComponents` off

**Status:** Accepted · 2026-12-12

## Context
Next.js 16 offers Cache Components and partial prerendering. Almost every VentureOS page is per-user, per-organization and permission-dependent. Caching mistakes would leak data between tenants, and stale numbers would contradict the requirement that "metrics come only from real stored data".

## Decision
- Keep `cacheComponents` disabled.
- Session resolution reads request cookies **before** anything else, so every authenticated route is dynamic.
- The auth layout calls `connection()` so that the runtime auth mode is never baked in at build time.
- Mutations call `revalidatePath('/', 'layout')`.

## Consequences
- Correctness and isolation over raw speed. Pages render per request. The build shows all user routes as dynamic (`ƒ`).
- Caching can be added later, selectively, for org-scoped data that is safe to cache, keyed by organization.
