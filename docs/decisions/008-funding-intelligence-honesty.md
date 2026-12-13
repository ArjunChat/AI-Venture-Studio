# ADR-008: Funding Intelligence records verified facts only, and never applies

**Status:** Accepted · 2026-12-13

## Context
The owner requires:
- never claiming funding is available without verifying the official source;
- distinguishing verified, potential, ineligible and confirmation-required eligibility;
- evaluating eligibility on the actual venture and applicant;
- never submitting applications or making legal representations.

## Decision
- Store programs as stated by their official sources. Mark a program `verified` only with an https URL, stamped with the signed-in user and the time. Changing a verified program's terms without re-verifying marks it `outdated`.
- Assess eligibility per program × venture/applicant entity. `verified_eligible` requires a verified source, a verified applicant entity and a written basis. Lapses downgrade automatically.
- `submitted_externally` / `awarded` require an approved `funding_application` approval. The approval authorizes a person to act outside the system.
- Enforce all of this with DB triggers as well as services, because Supabase's Data API makes direct writes possible.
- Seed no programs.

## Consequences
- The module can be wrong only where a human records something wrong, and it records who did so.
- Research automation added later must create unverified leads only.
