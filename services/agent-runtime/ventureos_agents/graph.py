"""LangGraph integration point (not active in Phase 1).

``build_graph`` will assemble the research workflow (gather -> extract
evidence -> human review) once agents are implemented. The import is guarded
so the package works without LangGraph installed.
"""

from __future__ import annotations

from typing import Any


def langgraph_available() -> bool:
    try:
        import langgraph  # noqa: F401
    except ImportError:
        return False
    return True


def build_graph(agent_key: str) -> Any:
    if not langgraph_available():
        raise RuntimeError("LangGraph is not installed. Install the 'langgraph' extra when implementing live agents.")
    raise NotImplementedError(f"No graph is implemented for '{agent_key}' in Phase 1.")
