import pytest

from ventureos_agents import AGENTS, ProviderNotWired, get_provider, plan_run, provider_status
from ventureos_agents.graph import build_graph, langgraph_available
from ventureos_agents.__main__ import main


EXPECTED_KEYS = {
    "market_research", "problem_detection", "opportunity_validation", "competitor_intelligence",
    "opportunity_scoring", "product_strategy", "gtm_research", "financial_analysis",
}


def test_registry_matches_database_seed():
    assert set(AGENTS) == EXPECTED_KEYS
    assert not any(a.implemented for a in AGENTS.values())


def test_providers_never_call_models(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "placeholder-not-a-real-key")
    p = get_provider("openai")
    assert p.is_configured()
    with pytest.raises(ProviderNotWired):
        p.complete(model="m", system=None, messages=[])


def test_provider_status_reports_presence_only(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    status = provider_status()
    assert status["anthropic"] is False
    assert all(isinstance(v, bool) for v in status.values())


def test_unknown_provider_and_agent():
    with pytest.raises(KeyError):
        get_provider("nope")
    with pytest.raises(KeyError):
        plan_run("nope", provider=None, model=None, enabled=True)


def test_plan_blocks_unimplemented_agents(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "placeholder")
    plan = plan_run("market_research", provider="anthropic", model="some-model", enabled=True)
    assert not plan.can_run_live
    assert plan.blockers == ["Agent logic is not implemented yet (Phase 1)."]


def test_plan_lists_every_blocker(monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    plan = plan_run("gtm_research", provider="openai", model="x", enabled=False, budget_exhausted=True)
    assert len(plan.blockers) == 4


def test_dry_run_report_is_zero_cost():
    report = plan_run("opportunity_scoring", provider=None, model=None, enabled=False).to_report()
    assert report["mode"] == "dry_run"
    assert report["estimatedCostUsd"] == 0 and report["inputTokens"] == 0


def test_graph_not_active():
    with pytest.raises((RuntimeError, NotImplementedError)):
        build_graph("market_research")
    assert isinstance(langgraph_available(), bool)


def test_cli_status(capsys):
    assert main(["status"]) == 0
    assert "market_research" in capsys.readouterr().out
