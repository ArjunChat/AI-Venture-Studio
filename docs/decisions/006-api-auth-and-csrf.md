# ADR-006: API authentication and CSRF protection

**Status:** Accepted · 2026-12-12

## Context
Scripts and the future Python runtime need programmatic access. Browser same-origin calls should work with the session cookie, but cookie authentication is exposed to CSRF.

## Decision
- **Bearer tokens.**
  - In local mode, `POST /api/v1/auth/token` issues a 1-hour JWT with audience `ventureos-api`, distinct from the web session's `ventureos-web`. Neither token can be replayed as the other.
  - In Supabase mode, a Supabase access token is accepted instead.
- **Cookie authentication on the API.** Requests other than GET must carry an `Origin` header whose host equals `Host`; otherwise they get 403. GET handlers have no side effects.
- **Organization selection:** the `X-Organization-Id` header, then the cookie, then the first membership. Membership is always verified.
- **Rate limits:** 300/min per user; token exchange 10 per 15 min per IP.
- **Input:** JSON only, 256 KB maximum.

## Consequences
- Simple, stateless tokens. Revocation happens through expiry. A token-revocation list or long-lived service tokens with scopes are on the roadmap.
- The rate limiter is per process, which is fine for a single instance. Use a shared store when scaling out.
