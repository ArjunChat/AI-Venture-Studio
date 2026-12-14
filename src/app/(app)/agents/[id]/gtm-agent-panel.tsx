import Link from "next/link";
import { GTM_AGENT_RULES, GTM_RUN_DISCLAIMER, gtmAgent, type GtmAgentSpec } from "@/lib/gtm/agents";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

const MODE = {
  rule_based: { label: "Rule-based (available, $0)", tone: "green" },
  requires_sources: { label: "Needs retrieved sources (not available)", tone: "amber" },
  requires_model: { label: "Needs a model (blocked at $0 budget)", tone: "neutral" },
} as const;

/** Capabilities of a GTM agent, honestly labelled by what can run today. */
export function GtmAgentPanel({ agentKey }: { agentKey: GtmAgentSpec["key"] }) {
  const a = gtmAgent(agentKey);
  return (
    <Card>
      <CardHeader title={`${a.name} · v${a.version}`} description={a.role} />
      <CardBody className="space-y-4 text-sm">
        <ul className="space-y-1.5">
          {a.capabilities.map((c) => (
            <li key={c.label} className="flex flex-wrap items-center gap-2"><span className="text-ink">{c.label}</span><Badge tone={MODE[c.mode].tone}>{MODE[c.mode].label}</Badge></li>
          ))}
        </ul>
        <p className="text-xs text-ink-muted"><span className="text-ink">Writes:</span> {a.writes}</p>
        <details className="text-xs text-ink-muted">
          <summary className="cursor-pointer text-blue">Rules every GTM agent follows</summary>
          <ul className="mt-2 list-disc space-y-1 pl-5">{GTM_AGENT_RULES.map((r) => <li key={r}>{r}</li>)}</ul>
        </details>
        <p className="text-xs text-ink-subtle">Run it from a venture&apos;s <span className="text-ink">GTM &amp; revenue</span> tab (<Link href="/ventures" className="text-blue hover:underline">Venture Portfolio</Link>). {GTM_RUN_DISCLAIMER}</p>
      </CardBody>
    </Card>
  );
}
