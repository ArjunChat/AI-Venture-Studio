"""Provider-independent model interface.

Agents depend on ``ModelProvider``, never on a vendor SDK directly, so the
model behind any agent can be swapped by configuration. Credentials are read
from the environment only; values are never logged or returned.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Protocol


class ProviderNotWired(RuntimeError):
    """Raised by every provider in Phase 1: no model calls are made."""


@dataclass(frozen=True)
class Completion:
    text: str
    input_tokens: int
    output_tokens: int
    provider: str
    model: str


class ModelProvider(Protocol):
    id: str
    label: str

    def is_configured(self) -> bool: ...

    def complete(self, *, model: str, system: str | None, messages: list[dict[str, str]],
                 temperature: float | None = None, max_output_tokens: int | None = None) -> Completion: ...


_ENV_KEYS: dict[str, tuple[str, ...]] = {
    "openai": ("OPENAI_API_KEY",),
    "anthropic": ("ANTHROPIC_API_KEY",),
    "openai_compatible": ("OPENAI_COMPATIBLE_BASE_URL", "OPENAI_COMPATIBLE_API_KEY"),
}
_LABELS = {"openai": "OpenAI", "anthropic": "Anthropic", "openai_compatible": "OpenAI-compatible"}


@dataclass(frozen=True)
class _UnwiredProvider:
    id: str
    label: str

    def is_configured(self) -> bool:
        return all(os.environ.get(k) for k in _ENV_KEYS[self.id])

    def complete(self, **_: object) -> Completion:  # pragma: no cover - trivial
        raise ProviderNotWired(
            f"{self.label} completions are not wired in Phase 1. "
            "Implementing them requires explicit authorization to consume API credits."
        )


def get_provider(provider_id: str) -> ModelProvider:
    if provider_id not in _ENV_KEYS:
        raise KeyError(f"Unknown provider: {provider_id}")
    return _UnwiredProvider(provider_id, _LABELS[provider_id])


def provider_status() -> dict[str, bool]:
    """Whether credentials are present for each provider (never the values)."""
    return {pid: get_provider(pid).is_configured() for pid in _ENV_KEYS}
