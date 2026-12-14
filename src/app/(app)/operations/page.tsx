import Link from "next/link";
import { ServerCog } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getExecutionOverview } from "@/lib/services/execution-infra";
import { formatDateTime, formatNumber, formatUsd, timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { MessageActionButton } from "../ventures/[id]/gtm-forms";
import { cancelJobAction, retryJobAction } from "../ventures/execution-actions";
import { StateBadge, label, ms, pctOf } from "./ui";

export const metadata = { title: "Execution operations" };
export const dynamic = "force-dynamic";

const CANCELLABLE = ["pending", "ready", "awaiting_approval", "retry_scheduled", "blocked"];

export default async function OperationsPage() {
  const ctx = await requireAuth();
  const o = await getExecutionOverview(ctx);
  const canRun = can(ctx.role, "agent.run");
  const t = o.totals;
  return (
    <div>
      <PageHeader eyebrow="Agent Operations" title="Execution operations"
        description="Background workers, the job queue, sandbox build runs, enforcement decisions and agent performance across your organization." />
      <Callout tone="info" title="What these numbers mean" className="mb-5">{o.caveat}</Callout>
      <div className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Jobs" value={formatNumber(t.jobs)} hint={`${t.byState.succeeded ?? 0} succeeded`} />
        <StatCard label="Queued / running" value={formatNumber((t.byState.ready ?? 0) + (t.byState.pending ?? 0) + (t.byState.retry_scheduled ?? 0) + (t.byState.running ?? 0))} tone="blue" hint={`${t.byState.running ?? 0} running`} />
        <StatCard label="Failed / dead letter" value={`${t.byState.failed ?? 0} / ${t.byState.dead_letter ?? 0}`} tone={(t.byState.failed ?? 0) + (t.byState.dead_letter ?? 0) ? "warning" : "default"} />
        <StatCard label="Attempts" value={formatNumber(t.attempts)} hint={`${t.retries} retries · ${t.failed} failed`} />
        <StatCard label="Known AI cost" value={formatUsd(t.knownCostUsd, { precise: true })} hint={`${t.noModelCallAttempts} attempts made no model call`} tone="gold" />
        <StatCard label="Unknown-cost attempts" value={formatNumber(t.unknownCostAttempts)} hint="Shown as unknown, never $0" tone={t.unknownCostAttempts ? "warning" : "default"} />
      </div>

      <Card className="mb-5" data-testid="worker-status">
        <CardHeader title="Workers" description={`${o.activeWorkers} active. Workers are a separate process (npm run worker); they never run inside web requests.`} />
        <CardBody>
          {o.workers == null ? <p className="text-sm text-ink-muted">{o.activeWorkers ? `${o.activeWorkers} worker(s) active.` : "No active worker."} Worker details are visible to admins.</p>
            : o.workers.length === 0 ? <p className="text-sm text-ink-muted">No worker has registered in the last 7 days. Background pipelines and sandbox build runs stay queued until one is started.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-ink-subtle">
                    <th className="py-2 pr-2 font-medium">Worker</th><th className="px-2 py-2 font-medium">Status</th><th className="px-2 py-2 text-right font-medium">In flight</th>
                    <th className="px-2 py-2 text-right font-medium">Succeeded / failed</th><th className="px-2 py-2 text-right font-medium">Utilization</th>
                    <th className="px-2 py-2 font-medium">Sandbox</th><th className="px-2 py-2 font-medium">Heartbeat</th></tr></thead>
                  <tbody>{o.workers.map((w) => (
                    <tr key={w.id} className="border-b border-line last:border-0">
                      <td className="py-2 pr-2 font-mono text-xs">{w.id.slice(0, 18)}<div className="text-ink-subtle">v{w.version}</div></td>
                      <td className="px-2 py-2"><StateBadge s={w.status} /></td>
                      <td className="px-2 py-2 text-right tabular">{w.inFlight}/{w.concurrency}</td>
                      <td className="px-2 py-2 text-right tabular">{w.jobsSucceeded} / {w.jobsFailed}</td>
                      <td className="px-2 py-2 text-right tabular">{pctOf(w.utilization)}</td>
                      <td className="px-2 py-2 text-xs">{w.sandbox ? <><Badge tone={w.sandbox.available && w.sandbox.executes ? "green" : "amber"}>{w.sandbox.provider ?? "none"}</Badge><div className="mt-1 text-ink-subtle">{w.sandbox.reason}</div></> : "—"}</td>
                      <td className="px-2 py-2 text-xs text-ink-muted">{timeAgo(w.heartbeatAt)}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
        </CardBody>
      </Card>

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card data-testid="job-queue">
          <CardHeader title="Job queue" description="Pending, ready, running, scheduled retries, approvals and blocked jobs." />
          <CardBody>
            {o.queue.length === 0 ? <EmptyState icon={<ServerCog />} title="Queue is empty" description="Start a pipeline or a sandbox build run from a venture's Build tab." /> : (
              <ul className="divide-y divide-line">{o.queue.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <StateBadge s={j.state} />
                  <Link href={`/operations/jobs/${j.id}`} className="font-medium text-ink hover:text-blue">{j.label}</Link>
                  <span className="text-xs text-ink-subtle">{j.ventureName} · {j.dispatch === "worker" ? "worker" : "in-request"} · attempt {j.attempts}/{j.maxAttempts}</span>
                  {j.state === "retry_scheduled" && j.nextAttemptAt ? <span className="text-xs text-warning">next {formatDateTime(j.nextAttemptAt)}</span> : null}
                  {canRun && (CANCELLABLE.includes(j.state) || (j.state === "running" && j.dispatch === "worker")) ? <span className="ml-auto"><MessageActionButton action={cancelJobAction.bind(null, j.id)} label="Cancel" pendingLabel="Cancelling…" /></span> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card data-testid="job-failures">
          <CardHeader title="Failures and dead letters" description="Jobs that exhausted their attempts or failed for good. Retrying needs a person." />
          <CardBody>
            {o.problems.length === 0 ? <p className="text-sm text-ink-muted">No failed or dead-lettered jobs.</p> : (
              <ul className="divide-y divide-line">{o.problems.map((j) => (
                <li key={j.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <StateBadge s={j.state} />
                    <Link href={`/operations/jobs/${j.id}`} className="font-medium text-ink hover:text-blue">{j.label}</Link>
                    <span className="text-xs text-ink-subtle">{j.ventureName} · {j.attempts}/{j.maxAttempts} attempts</span>
                    {canRun && j.executor !== "live_model" ? <span className="ml-auto"><MessageActionButton action={retryJobAction.bind(null, j.id)} label="Retry" pendingLabel="Retrying…" /></span> : null}
                  </div>
                  {j.deadLetterReason || j.lastError ? <p className="text-xs text-danger">{j.deadLetterReason ?? j.lastError}</p> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mb-5" data-testid="agent-metrics">
        <CardHeader title="Agent performance" description="Execution metrics per agent. Tokens and cost are unknown unless every attempt reported them; rule-based attempts make no model call." />
        <CardBody>
          {o.metrics.length === 0 ? <p className="text-sm text-ink-muted">No jobs have run yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-ink-subtle">
                  <th className="py-2 pr-2 font-medium">Agent</th><th className="px-2 py-2 text-right font-medium">Jobs</th><th className="px-2 py-2 text-right font-medium">Attempts</th>
                  <th className="px-2 py-2 text-right font-medium">OK / failed / dead</th><th className="px-2 py-2 text-right font-medium">Retries</th>
                  <th className="px-2 py-2 text-right font-medium">Avg / p95</th><th className="px-2 py-2 text-right font-medium">Tokens</th><th className="px-2 py-2 font-medium">Provider</th>
                  <th className="px-2 py-2 text-right font-medium">Cost</th><th className="px-2 py-2 text-right font-medium">Approval wait</th>
                  <th className="px-2 py-2 text-right font-medium">Human actions</th><th className="px-2 py-2 text-right font-medium">Quality</th></tr></thead>
                <tbody>{o.metrics.map((m) => (
                  <tr key={m.agentKey} className="border-b border-line last:border-0">
                    <td className="py-2 pr-2 font-medium text-ink">{label(m.agentKey)}</td>
                    <td className="px-2 py-2 text-right tabular">{m.jobs}</td>
                    <td className="px-2 py-2 text-right tabular">{m.attempts}</td>
                    <td className="px-2 py-2 text-right tabular">{m.succeeded} / {m.failed} / {m.deadLettered}</td>
                    <td className="px-2 py-2 text-right tabular">{m.retries}</td>
                    <td className="px-2 py-2 text-right tabular">{ms(m.avgDurationMs)} / {ms(m.p95DurationMs)}</td>
                    <td className="px-2 py-2 text-right tabular">{m.tokens == null ? <span className="text-warning">unknown</span> : formatNumber(m.tokens)}</td>
                    <td className="px-2 py-2 text-xs">{m.providers.join(", ") || "—"}</td>
                    <td className="px-2 py-2 text-right text-xs tabular">
                      {m.cost.knownUsd ? formatUsd(m.cost.knownUsd, { precise: true }) : m.cost.unknownAttempts ? null : "$0 (no model calls)"}
                      {m.cost.unknownAttempts ? <div className="text-warning">{m.cost.unknownAttempts} attempt(s) unknown</div> : null}
                    </td>
                    <td className="px-2 py-2 text-right tabular">{ms(m.avgApprovalWaitMs)}</td>
                    <td className="px-2 py-2 text-right tabular">{m.humanInterventions}</td>
                    <td className="px-2 py-2 text-right tabular">{m.avgQuality == null ? "—" : `${pctOf(m.avgQuality)} (${m.qualityEvaluations})`}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card data-testid="build-runs">
          <CardHeader title="Sandbox build runs" description="Generated code and tests run in an isolated sandbox by a worker. Passing tests do not mean the product works for customers." />
          <CardBody>
            {o.runs.length === 0 ? <p className="text-sm text-ink-muted">No build runs yet. Request one from a venture&apos;s Build tab → Workspace.</p> : (
              <ul className="divide-y divide-line">{o.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <StateBadge s={r.status} />
                  <Link href={`/operations/builds/${r.id}`} className="font-medium text-ink hover:text-blue">{r.ventureName} · build {r.buildNumber}</Link>
                  {r.provider === "simulated" ? <Badge tone="amber">simulated — not executed</Badge> : r.executed ? <Badge tone="slate">executed · {r.provider}</Badge> : null}
                  {r.testSummary ? <span className="text-xs text-ink-subtle">{r.testSummary.passed}/{r.testSummary.tests} tests passed</span> : null}
                  <span className="ml-auto text-xs text-ink-subtle">{timeAgo(r.createdAt)}</span>
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card data-testid="decisions">
          <CardHeader title="Enforcement decisions" description={`Every execution is checked first (permissions, boundaries, limits, approval). Quality reviews: ${o.reviews?.pending ?? 0} pending, ${o.reviews?.accepted ?? 0} accepted, ${o.reviews?.revision ?? 0} need revision, ${o.reviews?.rejected ?? 0} rejected.`} />
          <CardBody>
            {o.decisions.length === 0 ? <p className="text-sm text-ink-muted">No execution decisions recorded yet.</p> : (
              <ul className="divide-y divide-line">{o.decisions.map((d) => (
                <li key={d.id} className="py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={d.allowed ? "green" : "red"}>{d.allowed ? "allowed" : "refused"}</Badge>
                    <span className="text-ink">{label(d.action)}</span>
                    <span className="text-xs text-ink-subtle">by {d.decidedBy} · {timeAgo(d.createdAt)}</span>
                    {d.jobId ? <Link href={`/operations/jobs/${d.jobId}`} className="ml-auto text-xs text-blue hover:underline">Job</Link> : null}
                  </div>
                  {!d.allowed ? <p className="mt-1 text-xs text-ink-muted">{d.reason}</p> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
