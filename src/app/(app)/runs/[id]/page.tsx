import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { getRun } from "@/lib/services/agents";
import { listCostEvents } from "@/lib/services/finance";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { RunStatusBadge } from "@/components/status";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Agent run" };

const LEVEL_TONE: Record<string, string> = { info: "text-blue", warn: "text-warning", error: "text-danger", debug: "text-ink-subtle" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try {
    data = await getRun(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const { run: r, events } = data;
  const costs = await listCostEvents(ctx, { agentRunId: id });
  const durationMs = r.startedAt && r.completedAt ? new Date(r.completedAt).getTime() - new Date(r.startedAt).getTime() : null;

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/runs" className="hover:text-ink">Execution History</Link> / Run</div>
      <PageHeader eyebrow="Agent run" title={r.agentName} description={<span className="font-mono text-xs">{r.id}</span>} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <RunStatusBadge value={r.status} />
        <Badge tone={r.mode === "live" ? "violet" : "slate"}>{r.mode === "live" ? "Live" : "Dry run"}</Badge>
        <Badge tone="slate">trigger: {r.trigger}</Badge>
        <Link href={`/agents/${r.agentId}`} className="text-xs text-blue hover:underline">Agent configuration</Link>
      </div>
      {r.mode === "dry_run" && (r.output as { kind?: string } | null)?.kind === "rule_based_analysis" ? (
        <Callout tone="warning" title="Rule-based analysis — not an AI research run" className="mb-5">
          No model was called and no web research was performed ($0). The output organises what was already recorded: a research plan, evidence grading,
          hypotheses and planned experiments. It adds no new facts; anything it proposed is saved for human review.
        </Callout>
      ) : r.mode === "dry_run" ? <Callout tone="info" title="Dry run" className="mb-5">No model was called and no research was produced. The output below is a configuration and readiness check only.</Callout> : null}
      {r.errorMessage ? <Callout tone="danger" title="Run failed" className="mb-5">{r.errorMessage}</Callout> : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Event log" />
            {events.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No events recorded (runs reported by external runtimes may not include events).</p></CardBody> : (
              <ol className="divide-y divide-line font-mono text-xs">
                {events.map((e) => (
                  <li key={e.id} className="px-5 py-2.5">
                    <div className="flex gap-3">
                      <span className="shrink-0 text-ink-subtle">{new Date(e.createdAt).toISOString().slice(11, 23)}</span>
                      <span className={cn("w-10 shrink-0 uppercase", LEVEL_TONE[e.level])}>{e.level}</span>
                      <span className="text-ink">{e.message}</span>
                    </div>
                    {e.data && Object.keys(e.data).length ? <pre className="ml-[124px] mt-1 overflow-x-auto whitespace-pre-wrap text-[11px] text-ink-subtle">{JSON.stringify(e.data, null, 2)}</pre> : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>
          <Card>
            <CardHeader title="Output" />
            <CardBody>{r.output ? <pre className="overflow-x-auto whitespace-pre-wrap rounded-md bg-canvas/60 p-3 font-mono text-xs text-ink-muted">{JSON.stringify(r.output, null, 2)}</pre> : <p className="text-sm text-ink-subtle">No output.</p>}</CardBody>
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Details" />
            <CardBody className="grid grid-cols-2 gap-4 text-sm">
              <KeyValue label="Provider">{r.provider ?? "—"}</KeyValue>
              <KeyValue label="Model">{r.model ?? "—"}</KeyValue>
              <KeyValue label="Input tokens"><span className="tabular">{r.inputTokens == null ? "—" : formatNumber(r.inputTokens)}</span></KeyValue>
              <KeyValue label="Output tokens"><span className="tabular">{r.outputTokens == null ? "—" : formatNumber(r.outputTokens)}</span></KeyValue>
              <KeyValue label="Cost"><span className="tabular">{r.estimatedCostUsd == null ? "—" : formatUsd(r.estimatedCostUsd, { precise: true })}</span>{r.metadata?.costIsEstimate ? <Badge tone="amber" className="ml-1">Estimate</Badge> : null}</KeyValue>
              <KeyValue label="Duration">{durationMs == null ? "—" : `${(durationMs / 1000).toFixed(2)}s`}</KeyValue>
              <KeyValue label="Started" className="col-span-2">{formatDateTime(r.startedAt)}</KeyValue>
              <KeyValue label="Started by" className="col-span-2">{r.createdByName ?? "—"}</KeyValue>
              {r.opportunityId ? <KeyValue label="Opportunity" className="col-span-2"><Link href={`/opportunities/${r.opportunityId}`} className="text-blue hover:underline">{r.opportunityTitle}</Link></KeyValue> : null}
              {r.ventureId ? <KeyValue label="Venture" className="col-span-2"><Link href={`/ventures/${r.ventureId}`} className="text-blue hover:underline">{r.ventureName}</Link></KeyValue> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Cost events" />
            <CardBody>{costs.length === 0 ? <p className="text-sm text-ink-subtle">No cost recorded for this run.</p> : costs.map((c) => (
              <div key={c.id} className="flex justify-between text-sm"><span className="text-ink-muted">{c.description}</span><span className="tabular text-ink">{formatUsd(c.costUsd, { precise: true })}</span></div>
            ))}</CardBody>
          </Card>
          {r.input && Object.keys(r.input).length ? (
            <Card><CardHeader title="Input" /><CardBody><pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs text-ink-muted">{JSON.stringify(r.input, null, 2)}</pre></CardBody></Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
