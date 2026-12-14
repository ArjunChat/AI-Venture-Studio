# GTM agents (Phase 2.1)

Five agents cover commercialization. All five run today in **rule-based mode**: no model call, no web research, nothing executed outside VentureOS, $0. Runs are stored as `agent_runs` with `mode = 'dry_run'`, `output.kind = 'rule_based_gtm'`, 0 tokens and $0, with run events and an audit entry. In the database the agents stay disabled and `not_implemented`, because no live (model-backed) mode is available while the paid AI budget is $0.

Run them from a venture's **GTM & revenue** tab, or `POST /api/v1/ventures/{id}/gtm/agents/{key}` (optional `{ "persist": false }` to preview).

| Key | Name | Rule-based now | Needs sources / a model (not available) | Writes |
|---|---|---|---|---|
| `customer_intelligence` | Customer Intelligence | ICP and segments from recorded venture/opportunity fields; buying-stakeholder map by business model (hypotheses); pains from sourced customer evidence (research-backed, citing evidence ids); gap review and segment ranking | mining reviews, communities and interviews; persona synthesis | empty customer-profile sections only |
| `gtm_strategy` | GTM Strategy | business-model playbook; strategy sections drafted from the profile; validation | messaging copy variants | empty strategy sections, pricing approach and primary channels if unset; default funnel and KPIs |
| `gtm_research` | Distribution Research | channel fit by business model; unscored `idea` assessments for suggested channels; commission maths | finding partners; CAC benchmarks | channel assessments in status `idea` (no scores) |
| `financial_analysis` | Revenue Modeling | unit economics and scenarios from entered inputs; missing-input checklist | benchmark inputs from cited sources | nothing (report only) |
| `growth_experiments` | Growth Experiment Planning | templates per channel; priority by impact, cost, speed and measurability; approval requirement | campaign copy | `planned` experiments for top channels without an open experiment |

## Rules (enforced in code and tests)
- Never present an assumption as a research finding; research-backed needs a retrieved source.
- Never invent prices, volumes, churn, margins, CAC or costs; report them as missing.
- Never overwrite human work; fill empty slots only.
- Never contact anyone, publish, advertise, buy or commit to payments. External execution needs an approved approval and is done by people.

## Turning on a live mode later
Requires the owner to authorize a provider and pricing, raise the paid AI budget above $0 (unless a $0-priced local model is used), and choose research sources and their terms. Live outputs would pass the same validation (basis normalisation, no invented numbers) and the AI pre-flight check before every model call.
