# Market Research Agent

_Version 2.0.0 · Phase 2 · key `market_research`_

The first fully developed VentureOS agent. It helps a person go from a problem to a validation plan. It **does not** decide whether to build a venture: a person does, through the approval workflow.

## Modes

| Mode | Status | What it does | Cost |
|---|---|---|---|
| **Rule-based** | Runs now, in the web app | Deterministic analysis of what is already recorded on the opportunity: a research plan, hypotheses, a draft evaluation, a validation plan and the list of capabilities it could not run. | $0, no model, no web research |
| **Live** | Built in `services/agent-runtime`; **blocked** | Retrieves documents from an authorized source, asks a model to extract findings, validates them, and reports them for human review. | Needs a provider, pricing, and a budget above $0 (or a $0-priced local model) |

Every rule-based run is stored as an `agent_runs` row with mode `dry_run`, `output.kind = "rule_based_analysis"`, 0 tokens, $0 and metadata `{ execution: "rule_based", modelCalled: false, webResearch: false }`. The UI labels it **"Not an AI research run"** wherever it appears (opportunity Intelligence tab, agent page, run page).

The agent row in the database stays `implementation_status = not_implemented`, because live execution is not available. The rule-based capability is computed in code.

## Capabilities

| Section | Capability | Mode |
|---|---|---|
| A. Problem discovery | Problem discovery playbook (where to look for 6 problem signals, what counts as evidence, red flags) | rule-based |
| | Structure problem observations into Inbox opportunities marked as hypotheses | rule-based |
| | Find problems in reviews, communities and job posts | needs a research source |
| B. Market research | Research plan and gap analysis (open questions per topic, from what is recorded) | rule-based |
| | Segments, personas, trends, market size (sizes only with cited data) | needs a model and sources |
| | Competitor and pricing mapping (recorded competitors are used today) | needs a research source |
| C. Commercial validation | Evidence quality grading per criterion | rule-based |
| | Commercial evaluation over 14 criteria (computed from human assessments) | rule-based |
| | Business model fit, under the chosen model's weight profile; never forces an AI model | rule-based |
| D. Opportunity definition | Testable hypotheses, from recorded fields only | rule-based |
| | Validation experiments targeting the weakest, least-evidenced criteria | rule-based |
| | Draft scores with rationale (a human must review before they count) | needs a model |

The authoritative list is `MARKET_RESEARCH_CAPABILITIES` in `src/lib/intelligence/market-research.ts`.

## Honesty rules (in the instructions of both modes)
1. Never present an unverified claim as a fact. Agent findings are at most `unverified_claim`; only a person can mark evidence verified.
2. Cite only documents that were actually retrieved; any other citation is dropped.
3. No figure (market size, revenue, price, count) without a retrieved source; such outputs are rejected by `validateResearchOutput` / `validate_findings`.
4. Never claim an experiment, interview or survey happened unless a person recorded its results.
5. Do not force an AI business model; judge each model on its own terms.

## Inputs and outputs
- **Input:** the opportunity (problem, customer, solution, business model), its evidence, assumptions, competitors and experiments.
- **Output (rule-based):** `research plan`, `hypotheses`, `evaluation` (draft, not saved as an evaluation until a person saves one), `validationPlan`, `capabilitiesNotRun`, `disclaimer`. With `persist` (default), new planned experiments are created (skipping types already active) and hypotheses are added as assumptions (deduplicated).
- **Output (live):** findings classified as `unverified_claim`, `assumption` or `hypothesis` with retrieved sources; `reviewRequired: true`.

## Approvals and cost
- Running the rule-based mode needs the analyst role and costs nothing.
- A live run calls `require_allowed()` (the pre-flight endpoint) before every model call; it is blocked while the paid budget is $0 (the default).
- Experiments that contact people or spend money need an approved approval before they can be marked approved, running or completed (DB trigger).
- Venture creation always needs an approved approval (existing stage guard).

## Turning on live research
See [ROADMAP.md](../../ROADMAP.md) task 3. The owner chooses a provider and source, enters pricing, and sets a budget. No code change is needed in the web app; the runtime reports runs through `POST /api/v1/agent-runs`.

## Tests
- `tests/unit/intelligence.test.ts`: rule-based report, output validation, evaluation, evidence, validation plans.
- `tests/integration/intelligence.test.ts`: persisted runs at $0, experiment approval guards, isolation.
- `services/agent-runtime/tests/test_market_research.py`: pre-flight before the model call, no sources → refusal, citation filtering, findings never verified.
