"""Run planning. ``plan_run`` decides whether a run may execute and returns
the blockers when it may not. Phase 1 only ever produces dry-run plans."""

from __future__ import annotations

from dataclasses import dataclass, field

from .providers import get_provider
from .registry import get_agent


@dataclass
class RunPlan:
    agent_key: str
    mode: str
    blockers: list[str] = field(default_factory=list)

    @property
    def can_run_live(self) -> bool:
        return not self.blockers

    def to_report(self) -> dict[str, object]:
        """Payload for POST /api/v1/agent-runs describing this dry run."""
        return {
            "agentKey": self.agent_key,
            "status": "succeeded",
            "mode": "dry_run",
            "inputTokens": 0,
            "outputTokens": 0,
            "estimatedCostUsd": 0,
            "output": {"kind": "dry_run", "blockers": self.blockers, "source": "python-runtime"},
        }


def plan_run(agent_key: str, *, provider: str | None, model: str | None, enabled: bool,
             budget_exhausted: bool = False) -> RunPlan:
    spec = get_agent(agent_key)
    blockers: list[str] = []
    if not spec.implemented:
        blockers.append("Agent logic is not implemented yet (Phase 1).")
    if not enabled:
        blockers.append("Agent is disabled.")
    if not provider or not model:
        blockers.append("No model provider/model configured.")
    elif not get_provider(provider).is_configured():
        blockers.append(f"{get_provider(provider).label} credentials are not configured.")
    if budget_exhausted:
        blockers.append("Organization hard spending limit reached.")
    return RunPlan(agent_key=agent_key, mode="dry_run", blockers=blockers)
