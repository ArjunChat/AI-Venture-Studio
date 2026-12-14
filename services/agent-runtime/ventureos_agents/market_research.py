"""Market Research Agent — live-path orchestration for the agent runtime.

The deterministic (rule-based) mode runs inside the VentureOS web app
(``src/lib/intelligence/market-research.ts``). This module is the *live*
path, which needs a model provider and research sources. It is fully
provider-independent and testable offline with fakes, and it is gated:

  1. pre-flight     VentureOS must authorise the call (budget, emergency stop,
                    approvals) immediately before the model is called;
  2. retrieval      only documents from configured ``ResearchSource`` objects;
  3. reasoning      one ``ModelProvider.complete`` call with the instructions;
  4. extraction     ``validate_findings``: nothing is accepted as "verified",
                    citations must be documents retrieved in this run, figures
                    without such a source are rejected;
  5. reporting      a run report for ``POST /api/v1/agent-runs``.

No provider is wired today (``ProviderNotWired``), the paid AI budget is $0,
so step 3 never happens in practice. Nothing here fakes a result: if any step
cannot run, the run fails with the reason.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Protocol
from urllib.parse import urlparse

from .client import require_allowed
from .providers import ModelProvider

AGENT_KEY = "market_research"
AGENT_VERSION = "2.0.0"

# Mirrors MARKET_RESEARCH_INSTRUCTIONS in src/lib/intelligence/market-research.ts
# (a test checks that each rule below is present there too).
RULES = (
    "Use ONLY the documents provided in this run. Cite each factual statement with the URL of the document it came from and a short verbatim quote.",
    'Never invent statistics, market sizes, revenue estimates, customer interviews, competitors, prices or citations. If data is missing, say "unknown" and list it under missing_information.',
    'Label every statement: "claim" (sourced), "assumption" (believed, unsourced) or "hypothesis" (testable proposition). Never label anything "verified" — only a human reviewer can verify.',
    "Do not assume the answer is an AI product. Consider micro-SaaS, B2B software, workflow automation, vertical software, services and marketplaces on their merits.",
    "Score criteria only as DRAFTS with rationale and the findings they rely on; humans decide.",
)

INSTRUCTIONS = (
    f"You are the VentureOS Market Research Agent (v{AGENT_VERSION}).\n"
    "Goal: find underserved, commercially viable customer problems and assess them honestly.\n"
    "Rules you must follow:\n" + "\n".join(f"{i}. {r}" for i, r in enumerate(RULES, 1)) + "\nReturn JSON matching the schema exactly."
)


@dataclass(frozen=True)
class SourceDocument:
    source_id: str
    url: str
    title: str
    excerpt: str


class ResearchSource(Protocol):
    id: str
    requires_network: bool

    def is_configured(self) -> bool: ...

    def search(self, query: str, limit: int = 10) -> list[SourceDocument]: ...


@dataclass
class StaticSource:
    """Offline source over a fixed list of documents (tests, recorded corpora)."""

    documents: list[SourceDocument]
    id: str = "static"
    requires_network: bool = False

    def is_configured(self) -> bool:
        return True

    def search(self, query: str, limit: int = 10) -> list[SourceDocument]:
        terms = [t for t in re.split(r"\W+", query.lower()) if len(t) > 2]
        hits = [d for d in self.documents if not terms or any(t in f"{d.title} {d.excerpt}".lower() for t in terms)]
        return hits[:limit]


def _is_http_url(v: Any) -> bool:
    if not isinstance(v, str):
        return False
    try:
        return urlparse(v).scheme in ("http", "https") and bool(urlparse(v).netloc)
    except ValueError:
        return False


_FIGURE = re.compile(r"\$\s?\d|\d[\d,.]*\s?(%|percent|million|billion|bn|m\b|k\b)", re.IGNORECASE)


@dataclass
class ValidatedFindings:
    accepted: list[dict[str, Any]] = field(default_factory=list)
    rejected: list[dict[str, str]] = field(default_factory=list)
    missing_information: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def classify_finding(f: dict[str, Any], retrieved_urls: set[str]) -> dict[str, Any]:
    """Same rules as classifyAgentFinding (TypeScript)."""
    warnings: list[str] = []
    url = f.get("source_url")
    source = url if _is_http_url(url) else None
    if url and not source:
        warnings.append("Source is not a valid http(s) URL; treated as unsourced.")
    if source and source not in retrieved_urls:
        warnings.append("Cited source was not among the documents retrieved in this run; treated as unsourced.")
        source = None
    kind = f.get("kind")
    if kind == "verified_fact":
        warnings.append("Agents cannot verify evidence; a named reviewer must. Downgraded.")
    if kind == "hypothesis":
        status = "hypothesis"
    elif kind == "assumption":
        status = "assumption"
    elif source:
        status = "unverified_claim"
    else:
        status = "assumption"
        warnings.append("Stated as fact without a usable source; recorded as an assumption.")
    return {"statement": str(f.get("statement", "")).strip(), "status": status, "source_url": source,
            "quote": (f.get("quote") or None), "topic": f.get("topic"), "warnings": warnings}


def validate_findings(raw: Any, retrieved: list[SourceDocument]) -> ValidatedFindings:
    out = ValidatedFindings()
    if not isinstance(raw, dict) or not isinstance(raw.get("findings"), list):
        out.warnings.append("Model output did not match the required schema; nothing was accepted.")
        return out
    urls = {d.url for d in retrieved}
    for f in raw["findings"][:200]:
        if not isinstance(f, dict) or not isinstance(f.get("statement"), str) or len(f["statement"].strip()) < 3:
            out.warnings.append("Skipped a malformed finding.")
            continue
        c = classify_finding(f, urls)
        if _FIGURE.search(c["statement"]) and c["status"] != "hypothesis" and not c["source_url"]:
            out.rejected.append({"statement": c["statement"], "reason": "Contains a figure without a source retrieved in this run."})
            continue
        out.warnings.extend(c["warnings"])
        out.accepted.append(c)
    mi = raw.get("missing_information") or []
    out.missing_information = [str(m)[:500] for m in mi if isinstance(m, str)][:100]
    return out


class Preflight(Protocol):
    def preflight(self, agent: str, input_tokens: int, max_output_tokens: int | None = None,
                  run_id: str | None = None) -> dict[str, Any]: ...


@dataclass
class LiveResearchRequest:
    opportunity_id: str
    question: str
    model: str
    max_output_tokens: int = 2000
    run_id: str | None = None


def run_live(req: LiveResearchRequest, *, client: Preflight, provider: ModelProvider,
             sources: list[ResearchSource]) -> dict[str, Any]:
    """Executes one live research step and returns a run report.

    Raises PreflightBlocked if VentureOS does not authorise the call and
    ProviderNotWired while no provider is implemented. No result is invented
    on failure.
    """
    usable = [s for s in sources if s.is_configured()]
    if not usable:
        raise RuntimeError("No research source is configured; a live research run would have nothing to cite.")
    docs: list[SourceDocument] = []
    for s in usable:
        docs.extend(s.search(req.question, 10))
    if not docs:
        raise RuntimeError("No documents were retrieved; nothing to research.")
    context = "\n\n".join(f"[{i}] {d.title}\nURL: {d.url}\n{d.excerpt[:2000]}" for i, d in enumerate(docs, 1))
    prompt = f"Question: {req.question}\n\nDocuments:\n{context}"
    input_tokens = (len(INSTRUCTIONS) + len(prompt)) // 4 + 256
    require_allowed(client.preflight(AGENT_KEY, input_tokens, req.max_output_tokens, req.run_id))
    completion = provider.complete(model=req.model, system=INSTRUCTIONS, messages=[{"role": "user", "content": prompt}],
                                   temperature=0.2, max_output_tokens=req.max_output_tokens)
    try:
        raw = json.loads(completion.text)
    except json.JSONDecodeError:
        raw = None
    v = validate_findings(raw, docs)
    return {
        "agentKey": AGENT_KEY,
        "status": "succeeded" if raw is not None else "failed",
        "mode": "live",
        "provider": completion.provider,
        "model": completion.model,
        "inputTokens": completion.input_tokens,
        "outputTokens": completion.output_tokens,
        "opportunityId": req.opportunity_id,
        **({} if raw is not None else {"errorMessage": "Model output was not valid JSON; nothing was accepted."}),
        "output": {
            "kind": "live_research",
            "agentVersion": AGENT_VERSION,
            "sources": [{"url": d.url, "title": d.title, "sourceId": d.source_id} for d in docs],
            "accepted": v.accepted,
            "rejected": v.rejected,
            "missingInformation": v.missing_information,
            "warnings": v.warnings,
            "reviewRequired": True,
        },
    }
