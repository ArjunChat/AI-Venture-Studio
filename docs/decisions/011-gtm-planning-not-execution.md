# ADR-011: GTM & revenue intelligence plans; people execute

**Status:** Accepted · 2026-12-14

## Context
Phase 2.1 adds commercialization: customer intelligence, GTM strategy, distribution channels and partners (including commissions and revenue share), revenue models and growth experiments. The owner requires that VentureOS does not contact partners, run campaigns, buy ads or commit to payments; that financial inputs are never invented; that projections are never shown as results; that research-backed findings are kept apart from assumptions; and that the phone SQL bundle stays unchanged.

## Decision
1. **Basis on every finding.** Customer-profile items and strategy sections carry `research_backed`, `assumption` or `hypothesis` and optional sources. An item marked research-backed without an http(s) URL or evidence id is displayed and counted as an assumption.
2. **Business model selects the playbook.** Required profile shape, extra strategy sections, pricing approaches, channel weights and fit, funnel and KPIs depend on the business model. There is no single GTM template.
3. **Revenue metrics are computed, not stored.** `revenue_models` stores inputs only (base, conservative, optimistic). Metrics are recomputed on read, each with its formula and the inputs it is missing. No projection is built while a required input is missing. Every view carries "Projection computed from the inputs shown. These are not actual results."
4. **Approval gates in the database.** Activating a channel, contacting a partner, recording a partner agreement (contract_commitment only) and starting an externally executed or spending growth experiment each need an **approved** approval for the **same venture** of an accepted type. The service checks first for clear errors; triggers using `app.has_venture_approval` are the backstop.
5. **Commission terms are drafts.** Compensation is stored as a structured draft; proposals begin "DRAFT — FOR INTERNAL REVIEW. NOT AN OFFER." Nothing is sent or paid.
6. **Rule-based GTM agents** (ADR-010 pattern): five agents, `dry_run` runs with `output.kind = "rule_based_gtm"`, 0 tokens, $0. They fill empty sections only and never write financial inputs.
7. **Runner-only migration.** `20261215000100_gtm_revenue` is applied with `npm run db:migrate` after the 8 phone parts; the parts are unchanged.

## Consequences
- The plan is useful at $0 and cannot be mistaken for research or results.
- A missing number is visible as a task, not hidden behind a guess.
- External actions stay human, with an audit trail and an approval for each.
- One more runner step is needed on Supabase after the phone parts.
