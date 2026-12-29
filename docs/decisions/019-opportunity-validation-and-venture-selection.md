# ADR-019: Opportunity validation and venture selection

**Status:** Accepted · 2026-12-29

## Context
Stage D ranks discovery candidates from published statistics and public discussion. That ranking says a market exists and that people talk about a problem. It does not show that customers have the problem, would pay, or would commit. Stage E must turn ranked candidates into a defensible shortlist of three and at most one pilot recommendation, or say plainly that none is ready.

The constraints are unchanged:
- the AI budget is $0;
- no paid API, model, data, infrastructure or trial;
- no contact with customers or third parties;
- no publishing, spending, invoices, payments or commitments;
- no live migration and no change to the frozen 8-part SQL bundle.

## Decision
1. **Public evidence never validates a candidate.** The evidence register (`src/lib/customer-validation/evidence-register.ts`) does the following:
   - It classifies every claim as one of seven classes: verified fact, independently corroborated, single-source claim, user-provided, reasonable assumption, hypothesis, or unknown.
   - It counts sources by independent origin, so copies of one source count once.
   - It flags duplicates, conflicts (blocking or not), stale items and unsupported claims.
   - "Target customers confirm the problem" stays a hypothesis until a person records interviews. Only interviews, recorded commercial evidence and completed experiments count as first-hand evidence.

2. **Customer validation is prepared, never executed.** The programme (`programme.ts`) contains:
   - an ICP in which every field is a fact (with its source), an assumption (with how to validate it) or unknown;
   - eight untested problem hypotheses;
   - 19 non-leading interview questions;
   - a structured capture template that marks personal fields;
   - a sample size of 12 interviews across at least 8 accounts.

   Programme versions are kept.

   Interviews are recorded by a signed-in person and are append-only. Corrections are new rows. The database refuses inserts from the worker.

   Contact details live in `interview_contacts`. An admin may record them, and only with the interviewee's consent. RLS restricts reads to admins, every read is audited, and an admin can delete them while keeping the anonymous interview.

3. **Payment evidence is a ladder, never merged.** The rungs, weakest first, are survey interest, interview interest, stated willingness to pay, letter of intent, signed agreement, deposit and revenue.
   - Only an admin, with a document reference, may record the four commitment rungs.
   - Deposits and revenue count as money received only once an admin verifies them.
   - Stated interest never satisfies the commitment gate.
   - Nothing is invoiced or charged.

4. **Competition covers seven categories:** direct, indirect, manual workflow, internal build, substitute, open source and emerging. A price may be stored only with its https source. Unknown fields are listed, never filled in.

5. **Experiments.** There are ten types (`experiments.ts`). Each is built with:
   - a hypothesis, method, audience and sample;
   - success and failure thresholds;
   - a duration and a cost, $0 by default;
   - approval gates.

   The gates are external communication, publishing, spending, commercial commitment and personal data. They map to the existing `validation_experiments.needs_*` columns.

   A database guard refuses `running` or `completed` unless an approval of the matching type has been approved. The precedence is spending, then contract commitment, then publishing, then external communication, then data collection. An approval of type "other" is not enough. Only a signed-in person records results. Three approval types were added: `external_communication`, `publishing` and `data_collection`.

6. **Selection uses 17 criteria and six gates, and may choose none** (`selection.ts`).
   - Each criterion is scored 1–5, or left unknown. Each score records its source: first-hand, public evidence, published statistic or heuristic.
   - Weights depend on the business-model profile. No weighted score is shown with fewer than 9 criteria scored.
   - A pilot is recommended only when all six gates are met:
     - at least 8 accounts interviewed;
     - the problem clearly confirmed by at least 60% of accounts and at least 5 ("partially" never counts);
     - spend or budget in at least 3 accounts;
     - written commitments (LOI or stronger) from at least 2 accounts;
     - at least one supported experiment;
     - no blocking evidence conflict.
   - The score orders the shortlist but never qualifies a candidate.
   - Otherwise the outcome is `none_ready`, with the reason and the next gate to work on.
   - A run is stored as a proposal. Only an admin accepts it; an accepted run selects the candidate for a pilot. A trigger refuses a `select_for_pilot` decision without an accepted run. Creating a venture keeps its own approval.

7. **Agents.** The Opportunity analyst gains a validation mode: an objective that starts with "Validate" delegates to seven specialists on the existing runtime:
   - customer discovery;
   - customer research;
   - willingness-to-pay analyst;
   - competitive validation;
   - experiment design;
   - commercial due diligence;
   - venture selection.

   The specialists use seven read or draft `validation.*` tools. They never read contact details and never write evidence. They report conflicts, which escalate. For example, commercial due diligence flags stated prices under a third of the assessed contract value, and the analyst flags "ready" with weak willingness to pay or a blocking conflict.

   Missions run deterministically at $0. Model reasoning goes through the existing gateway and preflight, which refuses paid calls under a $0 budget.

8. **Learning.** Validation outcomes come in ten kinds and are stored in `candidate_outcomes` with `source = 'validation'` and a snapshot of the 17 scores. Stage D's ranking calibration excludes them. A selection-weight proposal:
   - needs at least 12 outcomes, with at least 4 on each side;
   - moves any weight by at most ±0.25, within the range 0.25–2.5;
   - must improve concordance on the whole sample and on a chronological holdout (the latest third).

   Proposals are versioned in `selection_weights`. Only a settings manager can propose or apply them. Agents never change weights.

9. **Migration.** `supabase/migrations/20261229000100_validation_selection.sql` is new and independent. It adds the following tables:
   - `validation_programmes`
   - `validation_decisions`
   - `customer_interviews`
   - `interview_contacts`
   - `commercial_evidence`
   - `competitor_entries`
   - `selection_weights`
   - `selection_runs`

   It also extends `validation_experiments`, `approvals` (with `candidate_id`) and `candidate_outcomes`. Every table has org RLS and append-only or field-freeze guards.

   For export and import, `app.is_restoring()`, a transaction-local flag that only the service context can set, lets the import replay history past insert-time guards. It also adds restore bypasses to the Stage A mission guard and the Stage D assessment guard, re-created in this migration; the earlier migrations are untouched. The import inserts rows of self-referencing tables parents first.

## Consequences
- Every new screen shows the honest answer, "none ready", until first-hand evidence exists. The live demo on real public data ends there.
- The workflow is slower than a score-and-pick ranking, by design. Every outward step waits for a person's approval.
- Simulated evidence is possible only as explicitly labelled test or demo input (`npm run validation:demo -- --simulate`). It is never imported from public sources.
