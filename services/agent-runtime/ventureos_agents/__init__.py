"""VentureOS agent runtime.

Phase 2 status: the Market Research Agent's live path is orchestrated in
``market_research`` (pre-flight, retrieval, validation, reporting), testable
offline with fakes. Its deterministic mode runs in the web app.

Phase 1 status (unchanged otherwise): this package is a *scaffold*. It defines the provider
interface, the agent registry, a LangGraph-ready graph builder and a client
for reporting runs back to VentureOS. No agent performs research and no
model is ever called: ``complete`` on every provider raises
``ProviderNotWired``.
"""

from .providers import ModelProvider, ProviderNotWired, get_provider, provider_status
from .registry import AGENTS, AgentSpec, get_agent
from .runtime import RunPlan, plan_run

__all__ = [
    "AGENTS",
    "AgentSpec",
    "ModelProvider",
    "ProviderNotWired",
    "RunPlan",
    "get_agent",
    "get_provider",
    "plan_run",
    "provider_status",
]
