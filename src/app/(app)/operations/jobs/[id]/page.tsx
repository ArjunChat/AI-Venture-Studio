import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getJobDetail } from "@/lib/services/execution-infra";
import { formatDateTime, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { MessageActionButton } from "../../../ventures/[id]/gtm-forms";
import { cancelJobAction, retryJobAction } from "../../../ventures/execution-actions";
import { StateBadge, label, ms } from "../../ui";

export const metadata = { title: "Job detail" };
export const dynamic = "force-dynamic";

export default async function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  const d = await getJobDetail(ctx, id);
  const j = d.job;
  const canRun = can(ctx.role, "agent.run");
  const cancellable = ["pending", "ready", "awaiting_approval", "retry_scheduled", "blocked"].includes(j.state) || (j.state === "running" && j.dispatch === "worker");
  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/operations" className="hover:text-ink">Execution operations</Link> / Job</div>
      <PageHeader eyebrow={j.ventureName} title={j.label} description={`${label(j.agentKey)} · step ${label(j.stepKey)}`}
        actions={canRun ? (
          <div className="flex gap-2">
            {(j.state === "failed" || j.state === "dead_letter") && j.executor !== "live_model" ? <MessageActionButton action={retryJobAction.bind(null, j.id)} label="Retry" pendingLabel="Retrying…" variant="primary" /> : null}
            {cancellable ? <MessageActionButton action={cancelJobAction.bind(null, j.id)} label="Cancel" pendingLabel="Cancelling…" /> : null}
          </div>
        ) : null} />
      <Callout tone="info" className="mb-5">{d.caveat}</Callout>
      <Card className="mb-5">
        <CardHeader title="Status" />
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <KeyValue label="State"><StateBadge s={j.state} /></KeyValue>
          <KeyValue label="Runs on">{j.dispatch === "worker" ? "Background worker" : "In-request"}</KeyValue>
          <KeyValue label="Executor">{j.executor === "rule_based" ? "Rule-based (no model call)" : "Live model (blocked under $0 limit)"}</KeyValue>
          <KeyValue label="Attempts">{j.attempts} of {j.maxAttempts}</KeyValue>
          <KeyValue label="Timeout">{j.timeoutSeconds} s</KeyValue>
          <KeyValue label="Requested by">{j.createdByName ?? "—"}</KeyValue>
          <KeyValue label="Started">{formatDateTime(j.startedAt)}</KeyValue>
          <KeyValue label="Finished">{formatDateTime(j.finishedAt)}</KeyValue>
          <KeyValue label="Last heartbeat">{formatDateTime(j.heartbeatAt)}</KeyValue>
          {j.lockedBy ? <KeyValue label="Held by worker"><span className="font-mono text-xs">{j.lockedBy.slice(0, 18)}</span> until {formatDateTime(j.leaseExpiresAt)}</KeyValue> : null}
          {j.nextAttemptAt && j.state === "retry_scheduled" ? <KeyValue label="Next attempt">{formatDateTime(j.nextAttemptAt)}</KeyValue> : null}
          {d.buildRun ? <KeyValue label="Build run"><Link href={`/operations/builds/${d.buildRun.id}`} className="text-blue hover:underline">{label(d.buildRun.status)}{d.buildRun.executed ? "" : " (not executed)"}</Link></KeyValue> : null}
        </CardBody>
        {j.deadLetterReason || j.lastError ? <CardBody className="border-t border-line"><p className="text-sm text-danger">{j.deadLetterReason ?? j.lastError}</p></CardBody> : null}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Attempts" description="Append-only. Rule-based attempts make no model call; unknown costs stay unknown." />
          <CardBody>
            {d.attempts.length === 0 ? <p className="text-sm text-ink-muted">No attempts yet.</p> : (
              <ul className="divide-y divide-line">{d.attempts.map((a) => (
                <li key={a.attempt + String(a.startedAt)} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">#{a.attempt}</span><StateBadge s={a.outcome} />
                    <span className="text-xs text-ink-subtle">{ms(a.durationMs)} · {a.provider}{a.model ? `/${a.model}` : ""} · {a.workerId ? "worker" : "in-request"}</span>
                    <span className="ml-auto text-xs">{a.costStatus === "unknown" ? <span className="text-warning">cost unknown</span> : a.costStatus === "no_model_call" ? "no model call" : formatUsd(a.costUsd, { precise: true })}</span>
                  </div>
                  {a.error ? <p className="text-xs text-danger">{a.error}</p> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Enforcement decisions" description="Checked before every execution and recorded in the audit history." />
          <CardBody>
            {d.decisions.length === 0 ? <p className="text-sm text-ink-muted">No decisions recorded.</p> : (
              <ul className="space-y-3">{d.decisions.map((x) => (
                <li key={x.id} className="rounded-md border border-line p-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={x.allowed ? "green" : "red"}>{x.allowed ? "allowed" : x.retryable ? "deferred" : "refused"}</Badge>
                    <span className="text-xs text-ink-subtle">by {x.decidedBy} · {formatDateTime(x.createdAt)}</span>
                  </div>
                  {!x.allowed ? <p className="mt-1 text-xs text-ink-muted">{x.reason}</p> : null}
                  <ul className="mt-2 flex flex-wrap gap-1.5">{x.checks.map((c) => <li key={c.key}><Badge tone={c.ok ? "slate" : "red"}>{c.ok ? "✓" : "✗"} {label(c.key)}</Badge></li>)}</ul>
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader title="Event history" />
        <CardBody>
          <ol className="space-y-1 text-xs">{d.events.map((e, i) => (
            <li key={i} className="text-ink-muted"><span className="text-ink-subtle">{formatDateTime(e.createdAt)}</span> · {e.fromState ? `${label(e.fromState)} → ` : ""}<span className="text-ink">{label(e.toState)}</span> — {e.message}{e.actorName ? ` (${e.actorName})` : ""}</li>
          ))}</ol>
        </CardBody>
      </Card>
    </div>
  );
}
