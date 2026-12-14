"""Agent registry. Keys MUST match the ``agents.key`` rows seeded by
``public.create_organization`` in the VentureOS database."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class AgentSpec:
    key: str
    name: str
    category: str
    implemented: bool = False  # live (model) logic implemented and wired; none are yet
    # Phase 2: a deterministic, model-free mode runs in the VentureOS web app.
    rule_based: bool = False


AGENTS: dict[str, AgentSpec] = {
    spec.key: spec
    for spec in (
        AgentSpec("market_research", "Market Research Agent", "market_research", rule_based=True),
        AgentSpec("problem_detection", "Problem Detection Agent", "problem_detection"),
        AgentSpec("opportunity_validation", "Opportunity Validation Agent", "opportunity_validation"),
        AgentSpec("competitor_intelligence", "Competitor Intelligence Agent", "competitor_intelligence"),
        AgentSpec("opportunity_scoring", "Opportunity Scoring Agent", "opportunity_scoring"),
        AgentSpec("product_strategy", "Product Strategy Agent", "product_strategy"),
        AgentSpec("gtm_research", "GTM Research Agent", "gtm_research", rule_based=True),
        AgentSpec("financial_analysis", "Financial Analysis Agent", "financial_analysis", rule_based=True),
        # Phase 2.1 GTM agents. Rule-based in the web app (TypeScript, src/lib/gtm);
        # no model calls and no external execution from this runtime.
        AgentSpec("customer_intelligence", "Customer Intelligence Agent", "gtm_research", rule_based=True),
        AgentSpec("gtm_strategy", "GTM Strategy Agent", "gtm_research", rule_based=True),
        AgentSpec("growth_experiments", "Growth Experiment Planning Agent", "gtm_research", rule_based=True),
    )
}


def get_agent(key: str) -> AgentSpec:
    try:
        return AGENTS[key]
    except KeyError:
        raise KeyError(f"Unknown agent: {key}") from None
