"""CLI: ``python -m ventureos_agents status`` or ``python -m ventureos_agents plan <agent_key>``.

Makes no network calls unless ``--report`` is given with VENTUREOS_URL,
VENTUREOS_EMAIL and VENTUREOS_PASSWORD set in the environment.
"""

from __future__ import annotations

import argparse
import json
import os
import sys

from .providers import provider_status
from .registry import AGENTS
from .runtime import plan_run


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="ventureos_agents")
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("status", help="Show registered agents and provider credential presence")
    plan = sub.add_parser("plan", help="Dry-run plan for an agent")
    plan.add_argument("agent_key", choices=sorted(AGENTS))
    plan.add_argument("--provider")
    plan.add_argument("--model")
    plan.add_argument("--enabled", action="store_true")
    plan.add_argument("--report", action="store_true", help="Report the dry run to VentureOS")
    args = parser.parse_args(argv)

    if args.cmd == "status":
        print(json.dumps({"agents": [a.key for a in AGENTS.values()], "providers": provider_status(), "implemented": [], "ruleBasedInWebApp": [a.key for a in AGENTS.values() if a.rule_based]}, indent=2))
        return 0

    p = plan_run(args.agent_key, provider=args.provider, model=args.model, enabled=args.enabled)
    print(json.dumps({"agent": p.agent_key, "canRunLive": p.can_run_live, "blockers": p.blockers}, indent=2))
    if args.report:
        from .client import VentureOSClient

        url, email, password = (os.environ.get(k) for k in ("VENTUREOS_URL", "VENTUREOS_EMAIL", "VENTUREOS_PASSWORD"))
        if not (url and email and password):
            print("Set VENTUREOS_URL, VENTUREOS_EMAIL and VENTUREOS_PASSWORD to report.", file=sys.stderr)
            return 2
        client = VentureOSClient(url)
        client.login(email, password)
        run = client.report_run(p.to_report())
        print(f"Reported run {run['id']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
