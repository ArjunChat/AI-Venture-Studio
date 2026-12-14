import json
from dataclasses import dataclass
from pathlib import Path

import pytest

from ventureos_agents import AGENTS, ProviderNotWired, get_provider
from ventureos_agents.client import PreflightBlocked
from ventureos_agents.market_research import (
    INSTRUCTIONS, RULES, LiveResearchRequest, SourceDocument, StaticSource, classify_finding, run_live, validate_findings,
)
from ventureos_agents.providers import Completion

SRC = "https://example.org/report"
DOCS = [SourceDocument("static", SRC, "Clinic admin survey", "Clinics re-enter lab results manually.")]
TS_FILE = Path(__file__).resolve().parents[3] / "src/lib/intelligence/market-research.ts"


def test_rules_match_web_app_instructions():
    ts = TS_FILE.read_text()
    for rule in RULES:
        assert rule in ts
    assert 'version: "2.0.0"' in ts
    assert "Never invent" in INSTRUCTIONS


def test_registry_flags_are_honest():
    assert AGENTS["market_research"].rule_based is True
    for key in ("customer_intelligence", "gtm_strategy", "gtm_research", "financial_analysis", "growth_experiments"):
        assert AGENTS[key].rule_based is True
    assert not any(a.implemented for a in AGENTS.values())


def test_findings_never_verified_and_invented_citations_dropped():
    c = classify_finding({"statement": "X", "kind": "verified_fact", "source_url": SRC}, {SRC})
    assert c["status"] == "unverified_claim"
    c = classify_finding({"statement": "X", "kind": "fact", "source_url": "https://invented.example"}, {SRC})
    assert c["status"] == "assumption" and c["source_url"] is None
    assert classify_finding({"statement": "X", "kind": "hypothesis"}, set())["status"] == "hypothesis"


def test_validate_rejects_unsourced_figures():
    v = validate_findings({"findings": [
        {"statement": "The market is worth $4 billion", "kind": "fact"},
        {"statement": "Competitor charges $49 per month", "kind": "claim", "source_url": SRC},
        {"statement": "Clinics would pay 10% more", "kind": "hypothesis"},
    ], "missing_information": ["Number of UK clinics"]}, DOCS)
    assert [r["statement"] for r in v.rejected] == ["The market is worth $4 billion"]
    assert len(v.accepted) == 2
    assert v.missing_information == ["Number of UK clinics"]
    assert validate_findings("nonsense", DOCS).warnings


@dataclass
class FakeClient:
    decision: str = "allowed"
    calls: int = 0

    def preflight(self, agent, input_tokens, max_output_tokens=None, run_id=None):
        self.calls += 1
        return {"decision": self.decision, "blockers": [] if self.decision == "allowed" else ["Paid AI budget is $0"]}


@dataclass
class FakeProvider:
    text: str
    id: str = "fake"
    label: str = "Fake"
    called: bool = False

    def is_configured(self):
        return True

    def complete(self, **kw):
        self.called = True
        assert kw["system"] == INSTRUCTIONS
        return Completion(self.text, 100, 50, "fake", kw["model"])


REQ = LiveResearchRequest(opportunity_id="00000000-0000-0000-0000-000000000001", question="lab results clinics", model="m")


def test_preflight_refusal_stops_before_any_model_call():
    provider = FakeProvider("{}")
    with pytest.raises(PreflightBlocked):
        run_live(REQ, client=FakeClient("blocked"), provider=provider, sources=[StaticSource(DOCS)])
    assert provider.called is False
    with pytest.raises(PreflightBlocked):
        run_live(REQ, client=FakeClient("needs_approval"), provider=provider, sources=[StaticSource(DOCS)])
    assert provider.called is False


def test_no_sources_means_no_run():
    with pytest.raises(RuntimeError, match="No research source"):
        run_live(REQ, client=FakeClient(), provider=FakeProvider("{}"), sources=[])
    with pytest.raises(RuntimeError, match="No documents"):
        run_live(REQ, client=FakeClient(), provider=FakeProvider("{}"), sources=[StaticSource([])])


def test_live_report_with_fake_provider_is_validated():
    out = json.dumps({"findings": [{"statement": "Clinics re-enter lab results manually", "kind": "claim", "source_url": SRC, "quote": "re-enter"}]})
    client = FakeClient()
    r = run_live(REQ, client=client, provider=FakeProvider(out), sources=[StaticSource(DOCS)])
    assert client.calls == 1
    assert r["mode"] == "live" and r["status"] == "succeeded"
    assert r["output"]["accepted"][0]["status"] == "unverified_claim"
    assert r["output"]["reviewRequired"] is True


def test_invalid_json_fails_honestly():
    r = run_live(REQ, client=FakeClient(), provider=FakeProvider("not json"), sources=[StaticSource(DOCS)])
    assert r["status"] == "failed" and r["output"]["accepted"] == []


def test_real_providers_remain_unwired(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "placeholder-not-a-real-key")
    with pytest.raises(ProviderNotWired):
        run_live(REQ, client=FakeClient(), provider=get_provider("anthropic"), sources=[StaticSource(DOCS)])
