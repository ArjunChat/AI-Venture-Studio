# ADR-009: Model legal entities explicitly; assume no corporate structure

**Status:** Accepted · 2026-12-13

## Context
VentureOS is not incorporated. A future holding company with independently managed portfolio companies is possible, but it does not exist. Grant eligibility depends on the actual applicant's ownership, location, control and legal status.

## Decision
- The organization is a configurable **workspace** that holds many ventures. Finances are kept separate per venture through `venture_id` on cost events.
- A `legal_entities` table records applicants. Each one can be an unincorporated individual, an LLC, a corporation, a planned entity and so on, with status, jurisdiction, ownership/control and verification.
- Ventures optionally reference their applicant entity. "Not decided" is valid.
- No entity is ever created or registered by the software. No tax IDs or bank details are stored.
- A future holding structure is just more rows. Eligibility never inherits from a planned entity, because verified eligibility requires a verified applicant.

## Consequences
- The schema supports holding-company and portfolio-company setups without a migration when they become real.
- Assessments made today will often say "ineligible" or "requires confirmation". That is the intended, honest outcome.
