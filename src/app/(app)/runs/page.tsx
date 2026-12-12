import Link from "next/link";
import { History } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { listAgents, listRuns } from "@/lib/services/agents";
import { AGENT_RUN_STATUSES } from "@/lib/domain/constants";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { RunStatusBadge } from "@/components/status";

export const metadata = { title: "Agent Execution History" };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function RunsPage({ searchParams }: { searchParams: Promise<{ agentId?: string; status?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const agentId = sp.agentId && UUID.test(sp.agentId) ? sp.agentId : undefined;
  const [runs, agents] = await Promise.all([listRuns(ctx, { agentId, status: sp.status }), listAgents(ctx)]);

  return (
    <div>
      <PageHeader eyebrow="Agent Operations" title="Agent Execution History" description="Every agent run — dry runs, live runs and runs reported by external runtimes — with tokens and cost." />
      <form className="mb-5 flex flex-wrap gap-2 rounded-[var(--radius-card)] border border-line bg-surface/60 p-3">
        <Select name="agentId" defaultValue={agentId ?? ""} className="w-60" aria-label="Agent">
          <option value="">All agents</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </Select>
        <Select name="status" defaultValue={sp.status ?? ""} className="w-44" aria-label="Status">
          <option value="">All statuses</option>
          {AGENT_RUN_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Button type="submit" variant="secondary">Apply</Button>
      </form>
      {runs.length === 0 ? (
        <Card><EmptyState icon={<History />} title="No runs recorded" description="Start a dry run from an agent in the Agent Command Center." /></Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead><TR><TH>Agent</TH><TH>Status</TH><TH className="hidden md:table-cell">Context</TH><TH className="hidden lg:table-cell">Tokens</TH><TH>Cost</TH><TH className="hidden md:table-cell">Started</TH></TR></THead>
            <TBody>
              {runs.map((r) => (
                <TR key={r.id}>
                  <TD><Link href={`/runs/${r.id}`} className="font-medium text-ink hover:text-blue">{r.agentName}</Link><p className="text-[11px] text-ink-subtle">{r.trigger} · <Badge tone={r.mode === "live" ? "violet" : "slate"} className="ml-0.5">{r.mode === "live" ? "Live" : "Dry run"}</Badge></p></TD>
                  <TD><RunStatusBadge value={r.status} /></TD>
                  <TD className="hidden text-xs text-ink-muted md:table-cell">{r.opportunityTitle ?? r.ventureName ?? "—"}</TD>
                  <TD className="hidden tabular text-xs text-ink-muted lg:table-cell">{r.inputTokens == null && r.outputTokens == null ? "—" : `${formatNumber(r.inputTokens ?? 0)} in / ${formatNumber(r.outputTokens ?? 0)} out`}</TD>
                  <TD className="tabular text-xs">{r.estimatedCostUsd == null ? "—" : formatUsd(r.estimatedCostUsd, { precise: true })}</TD>
                  <TD className="hidden text-xs text-ink-subtle md:table-cell">{formatDateTime(r.startedAt ?? r.createdAt)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
