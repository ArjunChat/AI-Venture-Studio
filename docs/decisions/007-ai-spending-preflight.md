# ADR-007: AI spending is $0 until authorized; every live call needs a pre-flight decision

**Status:** Accepted · 2026-12-13

## Context
The owner set a default paid-AI limit of **$0** until they explicitly authorize a budget. They also require:
- cost estimates before execution;
- approval for paid model calls;
- per-agent, daily and token limits;
- an emergency stop;
- audit logs.

Free APIs must not be assumed to be unlimited.

## Decision
- One `ai_execution_policies` row per organization. A missing row means the same fail-closed defaults:
  - $0 paid budget;
  - approval required above $0;
  - 20 live runs per day;
  - 8,000 tokens per run.
- A pure `preflight()` function decides `allowed`, `needs_approval` or `blocked` from the policy, the agent, pricing, usage and limits. It estimates the **worst case**: input tokens plus the full output cap.
  - Unpriced models are blocked rather than guessed.
  - Paid calls with a $0 budget are blocked.
- The web app never calls models. A live request becomes either a queued run, or a queued run plus an `external_spending` approval. The runtime must call `POST /agents/{key}/preflight` immediately before each model call.
- A DB trigger allows only **owners** to loosen limits or release the stop. Admins can tighten limits and engage the stop.

## Consequences
- Nothing can spend money by default, even when provider keys exist.
- Enforcement on an external runtime is by contract. Provider-side spend caps remain a recommended second line.
