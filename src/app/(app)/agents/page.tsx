import Link from "next/link";
import { isGtmAgentKey } from "@/lib/gtm/agents";
import { isVentureAgentKey } from "@/lib/venture/agents";
import { Bot } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { listAgents, liveExecutionBlockers } from "@/lib/services/agents";
import { providerStatus } from "@/lib/agents/providers";
import { AGENT_CATEGORIES, MODEL_PROVIDERS, optionLabel } from "@/lib/domain/constants";
import { formatUsd, timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { ImplementationBadge, RunStatusBadge } from "@/components/status";
import { getExecutionPolicy } from "@/lib/services/ai-controls";

export const metadata = { title: "Agent Command Center" };

export default async function AgentsPage() {
  const ctx = await requireAuth();
  const [agents, policy] = await Promise.all([listAgents(ctx), getExecutionPolicy(ctx)]);
  const providers = providerStatus();
  const implemented = agents.filter((a) => a.implementationStatus === "implemented").length;
  const enabled = agents.filter((a) => a.enabled).length;
  const cost = agents.reduce((s, a) => s + a.costThisMonthUsd, 0);

  return (
    <div>
      <PageHeader eyebrow="Agent Operations" title="Agent Command Center"
        description="The registry of studio agents, their capabilities, configuration and readiness. Agents run missions on the background worker: rule-based by default; model reasoning only through the AI gateway, within budget, and pending human review."
        actions={<Link href="/agents/missions" className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:border-line-strong">Agent missions</Link>} />
      {policy.emergencyStop ? (
        <Callout tone="danger" title="AI emergency stop is engaged — all live execution is blocked." className="mb-3">
          {policy.emergencyStopReason ?? null} <Link href="/finance#ai-controls" className="underline">AI execution controls</Link>
        </Callout>
      ) : null}
      <Callout tone="info" title="Market Research, the five GTM agents and the five venture execution agents run in rule-based mode; all others are registry and dry runs only" className="mb-5">
        Rule-based runs and dry runs never call a model ($0) and are labelled as such. Live execution stays blocked until an agent is implemented,
        enabled, configured with server-side credentials, and within budget. Every live call must also pass the AI pre-flight check (paid budget is {formatUsd(policy.paidMonthlyBudgetUsd)}/month{policy.paidMonthlyBudgetUsd === 0 ? ", so no paid calls are authorized" : ""}).
      </Callout>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Registered agents" value={agents.length} icon={<Bot />} />
        <StatCard label="Implemented" value={implemented} hint="Agent logic exists and is tested" tone="violet" />
        <StatCard label="Enabled" value={enabled} tone="blue" />
        <StatCard label="Agent cost this month" value={formatUsd(cost)} hint="Recorded cost events only" tone="gold" />
      </div>
      <Card className="mb-5">
        <CardBody className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-ink-subtle">Model providers:</span>
          {providers.map((p) => <Badge key={p.id} tone={p.configured ? "green" : "neutral"} dot>{p.label}: {p.configured ? "credentials present" : "not configured"}</Badge>)}
          <Link href="/settings#integrations" className="ml-auto text-ink-subtle hover:text-ink">Integration status</Link>
        </CardBody>
      </Card>
      {agents.length === 0 ? <Card><EmptyState icon={<Bot />} title="No agents registered" /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((a) => {
            const blockers = liveExecutionBlockers(a);
            return (
              <Link key={a.id} href={`/agents/${a.id}`} className="group flex flex-col rounded-[var(--radius-card)] border border-line bg-surface/70 p-5 transition-colors hover:border-line-strong">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-violet">{optionLabel(AGENT_CATEGORIES, a.category)}</p>
                    <p className="mt-1 font-medium text-ink group-hover:text-blue">{a.name}</p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <ImplementationBadge value={a.implementationStatus} />
                    {a.key === "market_research" || isGtmAgentKey(a.key) || isVentureAgentKey(a.key) ? <Badge tone="green">Rule-based mode</Badge> : null}
                  </div>
                </div>
                {a.description ? <p className="mt-2 line-clamp-2 text-sm text-ink-muted">{a.description}</p> : null}
                <div className="mt-auto space-y-2 pt-4 text-xs">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={a.enabled ? "green" : "neutral"} dot>{a.enabled ? "Enabled" : "Disabled"}</Badge>
                    <Badge tone="slate">{a.provider ? `${optionLabel(MODEL_PROVIDERS, a.provider)}${a.model ? ` · ${a.model}` : ""}` : "No model"}</Badge>
                    <Badge tone={blockers.length ? "amber" : "green"}>{blockers.length ? "Live: blocked" : "Live: ready"}</Badge>
                  </div>
                  <div className="flex items-center justify-between border-t border-line pt-2 text-ink-subtle">
                    <span>{a.runCount} runs{a.failedRunCount ? ` · ${a.failedRunCount} failed` : ""}</span>
                    {a.lastRunAt ? <span className="flex items-center gap-1.5"><RunStatusBadge value={a.lastRunStatus} />{timeAgo(a.lastRunAt)}</span> : <span>Never run</span>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
