# ADR-016: One AI gateway, provider-independent routing, grounded reasoning and human review

**Status:** Accepted · 2026-12-18

## Context
Stage B of the master transformation asks for:
- genuine model reasoning for agents, on a provider-independent layer (OpenAI-compatible, Anthropic, pluggable);
- routing by task and capability, with fallbacks;
- structured output, tool calling, timeouts, retries, rate limits and per-scope usage limits;
- auditable accounting, with unknown costs kept unknown;
- quality assurance on nine dimensions, with human review;
- agent contracts;
- Stage C discovery primitives;
- an AI Intelligence UI.

The financial rules are non-negotiable:
- the global AI budget stays $0 by default;
- no call may skip the existing pre-flight;
- no paid service may be activated;
- retries may not bypass budgets.

## Decision
1. **Layers, each in its own module (`src/lib/ai`):**

   | Layer | Where | What it holds |
   |---|---|---|
   | Configuration | `ai_models` catalog (admin) and server env keys | Model names are data, never code |
   | Routing | `router.ts`, pure | Task profiles; rejects disabled, unconfigured, open-circuit, incapable, too-small, too-slow and unpriced models; scores by tier fit, cost, latency and failures; pinned preferred/fallback first |
   | Execution | `adapters/*` | One call each, normalized response, normalized errors, **never retry** |
   | Validation | `validate.ts`, `grounding.ts`, `quality.ts` | Schema, tool calls, claim grounding, nine-dimension score |
   | Accounting | `services/ai-gateway.ts` | Pre-flight, reservation, ledger |

   - The Anthropic adapter uses the official SDK with SDK retries off.
   - The OpenAI-compatible adapter covers OpenAI and any compatible endpoint, for example a local server.
   - Nothing in the agent runtime imports a vendor.

2. **The gateway is the only path to a model.** Every attempt runs the same steps, and a retry or fallback is a **new invocation with its own pre-flight**:
   1. Lock the organization row.
   2. Run the existing `preflight()`, unchanged: emergency stop, agent enabled, no per-run approval, token and daily caps, known price, paid budget, hard limits.
   3. Check `ai_usage_limits` (organization, venture, agent or mission; daily, monthly or total).
   4. Check the mission's own budget.
   5. Reserve the call. In-flight reservations count at their worst-case estimate, so concurrent calls cannot overrun a limit.
   6. Call the provider with a timeout.
   7. Validate the output.
   8. Record it: tokens, computed cost (tokens × admin price), provider-reported cost, `cost_status`, latency and status. A paid cost also writes a `cost_events` row. Every attempt is audited.

   Two rules apply throughout:
   - An unpriced model is refused. A call that reached the provider but reported no usage is `unknown`, never $0.
   - A `needs_approval` pre-flight is treated as refused: agents never wait on spending approval.
3. **What this means at the default $0 budget:**
   - Only models explicitly priced at $0 can run (for example a local OpenAI-compatible model).
   - They run only for agents an admin enabled with per-run approval turned off.
   - The mission budget is still CHECKed to $0 by the database.
   - Paid providers stay unusable until an owner raises the paid budget and the mission budget model is extended.
4. **Model reasoning for missions is opt-in** (`agent_missions.reasoning_mode = 'model'`, fixed at queue time).
   - The model **plans**. Its proposed calls pass the same permission checks as a rule-based plan. If any call is refused, or the plan is empty, the rule-based plan runs and the trace says so.
   - The model **synthesizes**: summary, typed claims, hypotheses, research questions, gaps, contradictions, a recommendation with evidence references, and escalation. Records are passed as fenced data, never as instructions.
   - Then grounding runs:
     - `evidence_backed` claims without valid references become `unverified_claim`;
     - citations of simulated data are never valid;
     - unsupported market sizes, interviews and validation claims are flagged;
     - confidence is capped by claim type.
   - A failed quality verdict, or an escalation the model requests, escalates to a person.
   - If the model is unavailable, the mission keeps its rule-based result and says so.
5. **AI never certifies its own work.** Each model synthesis writes an `ai_evaluations` row that starts `pending_review`, enforced by a DB trigger. Only a person (admin, as themselves) accepts or rejects it, once. A rejection needs a reason, and every review is audited.
6. **Execution labels:** every execution is labelled deterministic, model-backed, externally researched, simulated or human-reviewed. Simulated results are never labelled as research.
7. **Agent contracts:** six profiles declare an objective, input contract, output schema, tools, escalation rules and quality criteria:
   - validation lead;
   - evidence auditor (covers Market Research);
   - competitor mapper;
   - decision analyst (covers Opportunity Evaluation);
   - product development lead;
   - GTM and revenue strategist.

   They collaborate through mission delegation.
8. **Stage C is prepared, not claimed.**
   - `src/lib/discovery` holds:
     - a connector registry with an honest status for each connector;
     - discovery job definitions with readiness checks;
     - provenance, canonical URLs, content hashing, dedupe, entity resolution, reliability scoring, clustering and refresh.
   - Web search, news, forum and registry connectors are `not_implemented`, and the web scan job is not runnable.

## Consequences
- Migration `20261220000100_ai_intelligence` adds:
  - `ai_models`, `ai_routing_rules` and `ai_usage_limits`;
  - `ai_invocations`, written by the server only; finished rows are immutable;
  - `ai_evaluations`, where only a person reviews;
  - `agent_missions.reasoning_mode`.
- The 8 phone SQL parts are unchanged.
- The legacy `agent_jobs` live-model path still refuses (its provider registry stays empty); the gateway is the single way in.
- Prompts are not stored, only a request hash. Keys stay in the server environment and are never returned by any API.
- Tests use mocked adapters only. No real model or paid API was called.
