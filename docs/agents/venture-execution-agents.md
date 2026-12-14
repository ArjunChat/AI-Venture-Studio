# Venture execution agents (Phase 3)

Five agents, all **rule-based** ($0, no model, no web research, no external actions). See [ADR-012](../decisions/012-venture-execution-rule-based-and-gated.md).

| Key | Name | Reads | Writes |
|---|---|---|---|
| `venture_blueprint` | Venture Blueprint Agent | opportunity, latest evaluation, competitors, validation and growth experiments, GTM plan, revenue model, blueprint inputs | `venture_blueprints` (new version) |
| `product_development` | Product Development Agent | latest blueprint | 11 `venture_deliverables` (category `product`): PRD, functional requirements, user stories, acceptance criteria, user journeys, database schema, API spec, architecture, UI/UX spec, task breakdown, testing strategy |
| `mvp_factory` | MVP Factory Agent | product deliverables | `venture_projects`, `project_tasks`, `project_artifacts`, `project_check_runs` (static) |
| `business_operations` | Business Operations Agent | latest blueprint, partner count | 7 `venture_deliverables` (category `operations`): SOPs, onboarding, support, operating checklists, sales playbook, partnership playbook, knowledge base |
| `launch_readiness` | Launch Readiness Agent | tasks, checks, external test runs, deliverables, GTM records, attestations, launch approval | `launch_assessments` (new version) |

## Rules (enforced in code and, where marked, in the database)
- Reuse existing records; never invent facts, customers, prices or estimates. Missing stays missing.
- Never claim code was compiled, run, tested or deployed unless a person recorded it (`project_check_runs.run_type = external` — DB: only by the signed-in user).
- Never store secrets: artifacts with secret findings are refused (DB: `scan_status = 'clean'` only; path CHECK).
- Never deploy, publish, contact customers, purchase services or commit money.
- Never mark a launch item complete from documentation alone (DB: `launch_ready` needs an approved `product_launch`).

## Pipeline
```
blueprint → product_development → mvp_build → static_checks ─┐
        └→ business_operations ──────────────────────────────┴→ launch_assessment
```
Each step is an `agent_jobs` row. Any step can require an approval before it runs. Failures retry up to 3 times with exponential backoff; non-retryable failures (including any `live_model` job under the $0 limit) fail at once and block dependents.

## Python runtime
`services/agent-runtime/ventureos_agents/registry.py` lists the five agents with `rule_based=True` so the registry stays in sync with the database seed.
