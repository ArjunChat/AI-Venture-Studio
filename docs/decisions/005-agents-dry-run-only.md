# ADR-005: Agents are registered and dry-runnable only in Phase 1

**Status:** Accepted · 2026-12-12

## Context
The brief requires an agent registry and execution history, but forbids claiming autonomous work, consuming paid API credits without authorization, or silently switching to an unconfigured provider. No provider keys are configured.

## Decision
- Seed 8 agents as `implementation_status = not_implemented` and `enabled = false`.
- Model access goes through a provider-independent `ModelProvider` interface, in both TypeScript and the Python scaffold. In Phase 1 it only detects whether credentials are configured; `complete()` throws.
- **Dry runs** create a real run record, events and an audit entry at zero cost, so the whole pipeline is exercised honestly.
- **Live runs** are refused with explicit blockers:
  - not implemented
  - disabled
  - no provider or model
  - provider not configured
  - hard budget limit reached
- External runtimes may *report* runs via the API. Costs are computed only from admin-entered pricing; otherwise they are stored as unknown.

## Consequences
- The UI never shows fabricated agent output.
- Implementing an agent means writing it in the runtime, setting `implementation_status`, and configuring a provider. Nothing else changes.
