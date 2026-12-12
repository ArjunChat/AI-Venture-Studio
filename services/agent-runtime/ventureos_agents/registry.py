"""Agent registry. Keys MUST match the ``agents.key`` rows seeded by
``public.create_organization`` in the VentureOS database."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class AgentSpec:
    key: str
    name: str
    category: str
    implemented: bool = False  # Phase 1: none are implemented


AGENTS: dict[str, AgentSpec] = {
    spec.key: spec
    for spec in (
        AgentSpec("market_research", "Market Research Agent", "market_research"),
        AgentSpec("problem_detection", "Problem Detection Agent", "problem_detection"),
        AgentSpec("opportunity_validation", "Opportunity Validation Agent", "opportunity_validation"),
        AgentSpec("competitor_intelligence", "Competitor Intelligence Agent", "competitor_intelligence"),
        AgentSpec("opportunity_scoring", "Opportunity Scoring Agent", "opportunity_scoring"),
        AgentSpec("product_strategy", "Product Strategy Agent", "product_strategy"),
        AgentSpec("gtm_research", "GTM Research Agent", "gtm_research"),
        AgentSpec("financial_analysis", "Financial Analysis Agent", "financial_analysis"),
    )
}


def get_agent(key: str) -> AgentSpec:
    try:
        return AGENTS[key]
    except KeyError:
        raise KeyError(f"Unknown agent: {key}") from None
