# ADR-018: Opportunity intelligence and validation from published public data

**Status:** Accepted · 2026-12-22

## Context
Stage C finds problem signals and turns them into candidates. Stage D asks the system to investigate each candidate and recommend what to build. For every opportunity it must answer ten questions: who has the problem, how serious it is, how many customers exist, what they pay now, who already solves it, what is missing, how we would distribute, what it could realistically earn, what it would cost to build and run, and what evidence would justify investing.

The constraints are unchanged:
- the AI budget is $0;
- no paid API, subscription, deployment, customer contact or advertising;
- no market statistic is invented;
- unknowns stay blank;
- no venture is created without a person's approval.

## Decision
1. **Market data comes from free published datasets, each with its provenance** (`src/lib/market/datasets.ts`).

   | Dataset | What it gives | Access |
   |---|---|---|
   | Census County Business Patterns | Establishments and employees by NAICS code and size class | National ZIP file per vintage (2022, 2021); no key. Only the codes a candidate needs are stored |
   | Census NAICS 2017 titles | Industry names | Text file |
   | USAspending | Federal contract obligations by NAICS code, last complete fiscal year | Public API (POST) |
   | Federal Register | Count and newest rules, proposed rules and notices for the problem phrase, last 24 months | Public API |
   | SEC EDGAR | Company ticker list (exact name match only), then reported annual revenue (XBRL) | `www.sec.gov`, `data.sec.gov`, declared User-Agent |

   Every statistic is stored in `market_statistics` with these fields:
   - the dataset, subject and vintage;
   - the value;
   - the provenance: URL, publisher, licence, retrieval time and SHA-256;
   - an expiry taken from the dataset's refresh cadence.

   Statistics are org-scoped, so one organization's subjects never leak to another.

   Data sources that need keys or prohibit automated access stay out:
   - the BLS API needs a key, and BLS robots.txt disallows `/`;
   - CBP's API needs a key, so the downloadable file is used instead.

   Every request, failed or not, is logged to `research_sources`. A 404 for an XBRL concept a company does not report is logged as an answer, not a failure.

2. **Market facts carry a label.** Each figure is `externally_sourced`, `deterministic`, `assumption`, `heuristic` or `unknown`, and carries its basis and sources.
   - The segment → NAICS mapping is an assumption, and its fit (direct, partial or cross_industry) is stated.
   - Segments that are not businesses have no mapping, so their customer count stays unknown.

3. **Sizing is bottom-up and refuses to guess** (`sizing.ts`).
   - Customers come from published establishment counts in a size range. The range is a stated assumption a person can change.
   - The ACV comes, in order of preference, from an observed competitor price, then a price mentioned in the evidence, then a person's assumption. If none exists the ACV is blank, and so are TAM, SAM and SOM.
   - Dollar figures are rounded to two significant figures.
   - The obtainable-revenue scenarios (conservative, base, optimistic shares) are always labelled `assumption`.
   - Gross margin is a planning range by business type, labelled as a rule of thumb.
   - Acquisition difficulty, time to first revenue, capital and operational complexity are qualitative bands with reasons, never numbers.

4. **Demand is scored on evidence tiers, not on volume** (`demand.ts`).
   - Complaints are counted separately from buying intent.
   - The tiers are: independent origins, severity, workarounds, current spend, willingness-to-pay statements, buyer identity, verified evidence, and validation results.
   - Without verified evidence or a real experiment result, the score is capped at "moderate".
   - Interviews, surveys and willingness-to-pay results are never fabricated: those tiers stay unmet until real data exists.

5. **Competition** (`competition.ts`) joins three sources:
   - competitor profiles and their sourced observations;
   - competitors named in the evidence;
   - SEC revenue for exact-name public companies.

   Few visible competitors are reported as *low visibility*, never as an attractive market.

6. **A commercial score across 14 dimensions, with business-type profiles** (`profiles.ts`, `commercial.ts`).
   - There are seven profiles: B2B SaaS, Vertical SaaS, AI automation, Marketplace, Service business, Data product and Consumer software.
   - Each dimension states its basis (evidence, published data, heuristic, assumption or unscored) and its reasons.
   - The result is a band. An indicative score is rounded to the half point and shown only with that band.

7. **Prioritization into six tiers, each with reasons** (`prioritize.ts`).
   - The tiers: high potential with strong evidence, high potential with insufficient evidence, moderate, insufficient information, weak, rejected.
   - Each tier gives: why it deserves attention, why it may fail, what is missing, the next experiment, what would justify advancing, and what would justify rejecting.
   - Advancing always includes "a person approves promotion".
   - The portfolio ranks open candidates by tier, then demand evidence, then commercial indication, and hides duplicates. Weak and rejected tiers are hidden unless asked for.

8. **Validation preparation is plans only** (`experiments.ts`).
   - The plans cover hypotheses with pass and fail thresholds, an interview plan, a landing-page draft, a waitlist, a pricing experiment, prototype requirements and a competitor comparison.
   - Anything external is marked `requiresApproval: external_communication`.
   - Nothing is sent or published.

9. **The assessment runs on the worker as a research run** (`mode = 'assessment'`, two chained jobs: `assessment_retrieve` → `assessment_compute`).
   - Discovery queues one assessment per new or refreshed candidate.
   - The compute step writes a new immutable `opportunity_assessments` version, sets the candidate's tier and bands, and then queues the Opportunity Analyst mission.
   - The mission delegates to six specialists, including the new Financial Analyst. A specialist that needs more evidence can request a follow-up assessment, at most once per 24 hours per candidate.
   - Analysts can re-assess, and set assumptions, which are labelled as theirs and versioned.
   - The emergency stop refuses new assessments.

10. **Feedback never changes weights by itself** (`feedback.ts`).
    - Outcomes (approved, rejected, validated, abandoned) are append-only, and each snapshots the tier, profile, dimensions and sources.
    - Promote and reject record outcomes automatically. Admins record real experiment results.
    - An admin can propose a calibration once there are at least 10 outcomes, with at least 4 on each side. It moves a weight by ±0.25 at most, and is stored only if its backtest (ranking concordance on recorded outcomes) improves.
    - Applying a calibration records its impact and supersedes the previous one. The database enforces proposal → applied / rejected and applied → superseded.

## Consequences
- **Customer count:** a candidate whose segment maps to NAICS gets a published count with its source. Others get "unknown" and a data request in the missing list.
- **Market size:** revenue figures exist only when a price is observed or assumed, and are labelled that way. Most early candidates will show "no price known" until a competitor price is recorded.
- **Ranking:** the ranking separates evidence strength from attractiveness, so a large market with thin evidence shows as "insufficient evidence".
- **Schema:** migration `20261222000100_opportunity_assessment` is new and local only. The candidate ↔ assessment and run ↔ candidate keys are `deferrable initially deferred`, so the organization export and import can order tables. The 8-part bundle is unchanged.

## Rejected alternatives
- **Top-down sizing from analyst reports:** there is no free, licensable source, and it invites invented numbers.
- **Auto-tuning weights from outcomes:** with small samples this overfits, and the spec forbids changing weights untested.
- **Model-written market estimates:** the budget is $0, and estimates would not be verifiable.
