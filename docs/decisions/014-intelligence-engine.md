# ADR-014: Intelligence engine — provider-independent research, evidence honesty, advisory decisions

**Status:** Accepted · 2026-12-14

## Context
Phase 4 asks for an opportunity intelligence engine and an autonomous decision engine. Discovery must cover any industry across 10 research dimensions. Every finding needs provenance and limitations. There are recommendations, portfolio intelligence and institutional learning. The constraints still hold:
- $0 AI and no paid API calls;
- no deployment and no live migrations;
- no contact with customers or third parties, and no external accounts;
- the 8 phone SQL parts stay frozen;
- **simulated research must never be used as real evidence**, and the system must not pretend that live web research happened.

## Decision
1. **Separate stages behind interfaces** (`src/lib/research`):
   - `SearchProvider` → `PageRetriever` → `ContentExtractor` → `ResearchAnalyzer` → `EvidenceValidator` → `synthesize`.
   - Any stage can be replaced without touching the others.
2. **Three provider modes, labelled everywhere:**
   - **`simulated`.** A fictional fixture corpus on a reserved `.invalid` host. DB CHECKs tie `simulated = true` to that host. Simulated findings can never be promoted, never produce candidates and are ignored by the decision engine (counted as `simulatedIgnored`). The UI badges them "SIMULATED — not real research".
   - **`internal`.** The organization's own recorded, sourced evidence (optionally one opportunity's).
   - **`web`.** Fetches **only URLs a person lists**, and only when an admin enabled `research.web_retrieval`. The retriever:
     - honours robots.txt: a disallowed URL is skipped without fetching it, the decision is stored, and when robots.txt cannot be checked the page is not fetched either (retryable);
     - enforces a 2 s per-host minimum interval, a 10 s timeout, a 1 MB cap, HTML or plain-text content only, and at most 3 redirects;
     - refuses private, loopback and link-local addresses, re-checked after DNS resolution and on every redirect;
     - identifies itself with a `VentureOS-Research` user agent.
   - **No search API is called.** External search and model analysis are listed as `not_configured`; activating them needs explicit authorization.
3. **Classification is conservative.**
   - Research can only produce `claim`, `assumption` or `hypothesis`, at confidence `low` or `medium`, never `verified_fact`. A DB CHECK requires a claim to have a source URL.
   - Promoting a finding creates `opportunity_evidence` with status **`unverified_claim`** and confidence `low`; verifying it remains a person's step.
   - The validator rejects findings whose source was not actually retrieved in the run.
4. **Long work runs only on the worker.**
   - A run is `research_runs` plus three `agent_jobs` (`research_collect` → `research_synthesize` → `research_assess`, executor `rule_based`, dispatch `worker`).
   - The jobs reuse Phase 3.5 claiming, leases, retries with backoff, dead letters, cancellation and enforcement (`execution_decisions.action = 'research_step'`; it needs `agent.run` and `research.write`).
   - `agent_jobs.venture_id` became nullable, with a `research_run_id` column and a CHECK that exactly one of the two is set; research jobs carry no approval.
   - Runs are idempotent per `(organization, idempotency_key)`. Each step deletes and rewrites its own outputs, so retries are idempotent too.
5. **Integrate, don't duplicate.**
   - Competitors: `competitor_profiles` is one profile per organization, linked to many opportunities and ventures through `competitor_links`. The Phase 1 `competitors` table is backfilled and kept in sync by a trigger.
   - Observed facts (`competitor_observations.kind = 'observed'`, source required, never simulated) are stored apart from analysis.
   - Scoring reuses the 14-criteria `opportunity_evaluations`, and the portfolio reuses its criteria. Experiments reuse `validation_experiments`, and approvals reuse `approvals`.
6. **Recommendations are advisory.**
   - `recommendDecision` is a pure, ordered rule set that returns:
     - one of: advance, research more, run experiment, build MVP, pivot, pause, abandon;
     - an explanation (supporting, contradicting, assumptions, missing, risks, next action, limitations, rules fired);
     - its basis.
   - Recommendations are stored `pending_review`, and a new one supersedes the subject's previous pending one.
   - Only an admin accepts or rejects. **Advance, build MVP, pivot and abandon** also need an **approved** approval for the same subject. The service and a DB trigger both enforce this.
   - Accepting records a decision and executes nothing. Recommendation approvals use type `other`, so approving one does not move an opportunity's stage by itself.
7. **No false precision.**
   - Portfolio dimensions come from scored criteria. An unscored dimension is `null`.
   - The risk-adjusted score is weighted score × confidence factor, and is `null` without both.
   - Strategic fit is a person's 1–10 input or `null`.
   - Allocation suggestions are advisory.
8. **Learning is scoped.**
   - Lessons start as drafts. Only validated lessons reach the decision engine, and only where their scope fits:
     - `this_venture_only`: the same subject;
     - `similar_context`: overlapping tags;
     - `general`: needs a validated lesson with at least 2 cases (DB CHECK).
   - Validation is recorded as the signed-in user.

## Consequences
- Without an admin enabling web retrieval and a person listing URLs, the engine has no external data. Most organizations will see simulated or internal-only results, and the UI says so.
- Rule-based extraction (sentence cues for pain, workaround, spend, frequency, competitors) is shallow. Its limitations are recorded on every run and finding.
- Adding a search API or model analysis later means implementing a `SearchProvider` or `ResearchAnalyzer`, plus explicit authorization and budget. No schema change is needed.
