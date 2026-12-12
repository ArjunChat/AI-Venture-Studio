# VentureOS agent runtime (Python)

**Phase 1 scaffold.** No agent is implemented and no model is ever called.

- `ventureos_agents/providers.py`: provider-independent `ModelProvider` interface (OpenAI, Anthropic, OpenAI-compatible). `complete()` raises `ProviderNotWired`. Credentials come only from the environment, and only their presence is reported.
- `ventureos_agents/registry.py`: agent keys, matching the agents VentureOS seeds for each organization.
- `ventureos_agents/runtime.py`: `plan_run()` works out live-execution blockers and builds a zero-cost dry-run report.
- `ventureos_agents/graph.py`: the LangGraph integration point. The import is guarded, and nothing is built in Phase 1.
- `ventureos_agents/client.py`: a standard-library client for `/api/v1` (token exchange, list agents, report a run).

```bash
cd services/agent-runtime
python3 -m pytest -q                      # standard library + pytest only
python3 -m ventureos_agents status
python3 -m ventureos_agents plan market_research
# Optionally report a dry run to a local VentureOS (no model call, $0):
VENTUREOS_URL=http://localhost:3000 VENTUREOS_EMAIL=you@example.com VENTUREOS_PASSWORD=... \
  python3 -m ventureos_agents plan market_research --report
```

Implementing a live agent (Phase 2) needs explicit authorization to spend API credits. It also needs pricing entered under Finance, so that reported token usage can be costed.
