"""Minimal VentureOS API client (standard library only).

Usage::

    client = VentureOSClient("http://localhost:3000")
    client.login(email, password)          # local-auth mode; or pass a Supabase access token
    client.report_run(plan.to_report())

Credentials are passed in by the caller (e.g. from environment variables)
and are never logged.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


class VentureOSError(RuntimeError):
    def __init__(self, status: int, message: str):
        super().__init__(f"HTTP {status}: {message}")
        self.status = status


class VentureOSClient:
    def __init__(self, base_url: str, token: str | None = None, organization_id: str | None = None, timeout: float = 15.0):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.organization_id = organization_id
        self.timeout = timeout

    def _request(self, method: str, path: str, body: Any | None = None) -> Any:
        headers = {"Accept": "application/json"}
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if self.organization_id:
            headers["X-Organization-Id"] = self.organization_id
        req = urllib.request.Request(f"{self.base_url}/api/v1{path}", data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:  # noqa: S310 - base_url is operator-configured
                return json.loads(resp.read() or b"null")
        except urllib.error.HTTPError as e:
            try:
                message = json.loads(e.read()).get("error", {}).get("message", e.reason)
            except Exception:  # noqa: BLE001
                message = str(e.reason)
            raise VentureOSError(e.code, message) from None

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/health")

    def login(self, email: str, password: str) -> None:
        self.token = self._request("POST", "/auth/token", {"email": email, "password": password})["data"]["token"]

    def list_agents(self) -> list[dict[str, Any]]:
        return self._request("GET", "/agents")["data"]

    def report_run(self, report: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", "/agent-runs", report)["data"]

    def preflight(self, agent: str, input_tokens: int, max_output_tokens: int | None = None,
                  run_id: str | None = None) -> dict[str, Any]:
        """Ask VentureOS whether a live model call may proceed.

        Call this immediately before EVERY model call and continue only when
        ``require_allowed`` passes. ``agent`` is the agent key or id.
        """
        body: dict[str, Any] = {"inputTokens": int(input_tokens)}
        if max_output_tokens is not None:
            body["maxOutputTokens"] = int(max_output_tokens)
        if run_id is not None:
            body["runId"] = run_id
        return self._request("POST", f"/agents/{urllib.parse.quote(agent, safe='')}/preflight", body)["data"]

    def ai_controls(self) -> dict[str, Any]:
        """Current execution policy (emergency stop, paid budget, limits) and usage."""
        return self._request("GET", "/ai-controls")["data"]


class PreflightBlocked(RuntimeError):
    """Raised when VentureOS did not authorize a live model call."""

    def __init__(self, decision: str, blockers: list[str]):
        super().__init__(f"Pre-flight {decision}: {' '.join(blockers) or 'not allowed'}")
        self.decision = decision
        self.blockers = blockers


def require_allowed(result: dict[str, Any]) -> dict[str, Any]:
    """Return the pre-flight result if the call is allowed; raise otherwise.

    ``needs_approval`` is treated as a refusal: a human must approve the run
    in VentureOS first, and the call is then re-checked with its ``run_id``.
    """
    if result.get("decision") != "allowed":
        raise PreflightBlocked(str(result.get("decision")), list(result.get("blockers") or []))
    return result
