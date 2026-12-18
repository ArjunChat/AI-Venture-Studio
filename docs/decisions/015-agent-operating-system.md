# ADR-015: Agent operating system — one runtime, a 13-step contract, narrowing delegation

**Status:** Accepted · 2026-12-18

## Context
The master transformation spec (Part 2) asks for an agent operating system:
- every agent works through one standard execution contract;
- a runtime with a tool registry, capability registry, context, memory retrieval, state, errors, timeouts, retries, versioned configs, agent permissions and health monitoring;
- multi-agent delegation with structured messages, dependency tracking and conflict resolution, without uncontrolled loops. Every delegation carries an objective, a budget, permissions and completion criteria.

The constraints still hold: $0 AI and no paid calls, no external actions, approvals preserved, no live migrations, the 8 phone SQL parts frozen.

## Decision
1. **One runtime, many configurations.**
   - `src/lib/agents/runtime.ts` is a pure executor of the 13 steps: objective → context → history → tools → permission → plan → execute → evaluate → evidence → records → report → follow-ups → escalate.
   - Agents are *profiles* in `src/lib/agents/registry.ts`. A profile holds:
     - the tools it may be granted;
     - the agents it may delegate to;
     - its subjects;
     - its default criteria and budget;
     - a rule-based planner and a synthesizer.
   - Adding an agent never adds an execution path. Four profiles ship:
     - the validation lead (a coordinator);
     - the evidence auditor;
     - the competitor mapper;
     - the decision analyst.
   - Each profile reuses an existing `agents.key`.
2. **Tools are registered, typed by effect and checked twice.**
   - Each tool has an effect: `read`, `draft` or `external`.
   - Implementations (`src/lib/agents/tools.ts`) are scoped database reads, plus the existing pure decision engine.
   - External tools are registered with no implementation: `email.send`, `payment.create`, `deploy.production` and `ads.launch`.
     - The service refuses to grant them (422).
     - The runtime escalates any plan that needs one.
   - Every call is checked against three things:
     - the mission's grants;
     - the profile's capabilities;
     - the **current** role of the person who queued the mission.
3. **Missions are database rows; the worker runs them.**
   - `agent_missions` holds the contract terms and results. Its terms are the objective, subject, grants, budget and criteria. Its results are the plan, outputs, evaluation, report, follow-ups and escalation reason.
   - `agent_mission_steps` is the append-only trace.
   - Missions run as `agent_jobs` (`agent_mission` / `agent_resume`) on the Phase 3.5 worker. They reuse its leases, retries, timeouts, dead letters, cancellation and its enforcement decision (`execution_decisions.action = 'agent_mission'`, which needs `agent.run`).
4. **Delegation narrows, and the database enforces it.** A child mission:
   - holds a subset of its parent's tools;
   - has a budget no larger than its parent's;
   - sits exactly one level deeper (at most 3);
   - works on the same subject.

   In addition:
   - Children count against the parent's `max_children` CHECK through a trigger.
   - The loop guard refuses an agent re-receiving the same objective from its own chain.
   - The parent waits in `awaiting_children`. The last child to finish locks the parent *after* writing its own terminal state, so exactly one transaction queues the resume.
5. **Conflicts go to people.**
   - Example: the evidence auditor says "insufficient" while the decision analyst drafts a consequential decision.
   - When delegated results disagree, the conflict is recorded and the mission is **escalated**, not resolved by a rule.
   - Unmet completion criteria, refused permissions, budget overruns and a missing subject also escalate.
6. **$0, enforced in the database.**
   - `max_cost_usd` and `cost_usd` are CHECKed to 0, and the runtime records `modelCalls: 0`.
   - The provider-independent model layer (spec Part 13) is a separate stage. When it exists, a model-backed planner plugs into the same profile interface and the same pre-flight.
7. **Records and memory.**
   - Root missions turn follow-ups into `agent_tasks` (pending, for people); children roll up into the root.
   - The history step retrieves earlier missions on the same subject.
   - Agent configuration changes write immutable `agent_config_versions`, and each mission records the `config_version` and `runtime_version` it ran under.
8. **Health.** For each agent, over 30 days: totals, succeeded, escalated, failed, failure rate, average duration and last run. The status is healthy, degraded (more than 25% failed) or idle. Shown at `/agents/missions` and `GET /api/v1/agent-os`.

## Consequences
- Agent work is inspectable end to end: each step, tool output, delegation, decision and audit row.
- The agents are only as deep as their rules. They count, compare and draft; they do not reason in natural language. That needs an authorized model provider and budget.
- People queue only root missions and may cancel them; results come only from the worker (DB guard).
- Migration `20261219000100_agent_operating_system` is runner-only (not in the phone bundle).
