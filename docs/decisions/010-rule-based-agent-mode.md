# ADR-010: A labelled rule-based agent mode, and a frozen phone bundle

**Status:** Accepted · 2026-12-14

## Context
Phase 2 asked for a fully developed Market Research Agent while the paid AI budget is $0, no provider is authorized, and the live Supabase project is still being set up from a phone with 8 pasted SQL parts. The owner requires that a simulated run is never presented as real AI research, and that nothing is fabricated.

## Decision
1. **Rule-based mode.** The agent's deterministic parts (research plan, hypotheses, draft evaluation, validation plan, gap analysis) run in the web app with no model and no web access. Runs are stored as `dry_run` with `output.kind = "rule_based_analysis"`, 0 tokens and $0, and every view labels them "Not an AI research run". The agent stays `not_implemented` in the database, because live execution is not available.
2. **Layered agent.** Instructions, retrieval, extraction, reasoning, scoring, orchestration, persistence and monitoring are separate, so the live mode reuses the same scoring and validation with a model-backed reasoner and an authorized source. Live findings are never `verified_fact`; unretrieved citations and unsourced figures are rejected.
3. **Frozen phone bundle.** `src/lib/db/bundle.ts` cuts the bundle at `20261213000300_entities_funding`, so the 8 parts the owner may be pasting stay byte-identical. New migrations are applied with `npm run db:migrate`, which works after the parts.

## Consequences
- The owner gets useful structure now at $0, and cannot mistake it for research.
- Turning on live research is configuration (provider, pricing, budget, source), not a rewrite.
- After the phone parts, one extra step from a computer applies Phase 2 tables.
