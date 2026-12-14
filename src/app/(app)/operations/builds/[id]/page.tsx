import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getBuildRun } from "@/lib/services/execution-infra";
import type { CommandResult } from "@/lib/execution/sandbox-policy";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { ReviewEvaluationForm } from "../../../ventures/[id]/workspace-forms";
import { reviewEvaluationAction } from "../../../ventures/execution-actions";
import { StateBadge, label, ms, pctOf } from "../../ui";

export const metadata = { title: "Build run" };
export const dynamic = "force-dynamic";

export default async function BuildRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  const r = await getBuildRun(ctx, id);
  const commands = (r.commands ?? []) as Partial<CommandResult>[];
  const canReview = can(ctx.role, "research.write");
  const simulated = r.provider === "simulated";
  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/operations" className="hover:text-ink">Execution operations</Link> / Build run</div>
      <PageHeader eyebrow={r.ventureName} title={`Build ${r.buildNumber} · sandbox run`}
        description={<span className="inline-flex flex-wrap items-center gap-2"><StateBadge s={r.status} />
          {simulated ? <Badge tone="amber">SIMULATED — nothing was executed</Badge> : r.executed ? <Badge tone="slate">executed in {r.provider} sandbox</Badge> : <Badge tone="slate">not executed</Badge>}</span>} />
      <Callout tone={simulated ? "warning" : "info"} className="mb-5">{simulated ? "This run used the simulated provider (tests only). Its results are not evidence that any code ran. " : ""}{r.note}</Callout>
      <Card className="mb-5">
        <CardHeader title="Run" />
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <KeyValue label="Result">{r.reason ?? "—"}</KeyValue>
          <KeyValue label="Tests">{r.testSummary ? `${r.testSummary.passed}/${r.testSummary.tests} passed · ${r.testSummary.failed} failed · ${r.testSummary.skipped} skipped` : "—"}</KeyValue>
          <KeyValue label="Network">{r.network === "none" ? "None (isolated)" : r.network}</KeyValue>
          <KeyValue label="Files in workspace">{r.files ?? "—"}</KeyValue>
          <KeyValue label="Workspace hash"><span className="break-all font-mono text-xs">{r.workspaceSha256 ?? "—"}</span></KeyValue>
          <KeyValue label="Limits"><span className="text-xs">{Object.entries(r.limits ?? {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}</span></KeyValue>
          <KeyValue label="Requested by">{r.requestedByName ?? "—"}</KeyValue>
          <KeyValue label="Started">{formatDateTime(r.startedAt)}</KeyValue>
          <KeyValue label="Finished">{formatDateTime(r.finishedAt)}</KeyValue>
          {r.jobId ? <KeyValue label="Job"><Link href={`/operations/jobs/${r.jobId}`} className="text-blue hover:underline">View job</Link></KeyValue> : null}
        </CardBody>
        {r.testSummary?.failures?.length ? (
          <CardBody className="border-t border-line">
            <p className="mb-1 text-xs font-medium text-ink">Failing tests</p>
            <ul className="list-disc space-y-0.5 pl-5 text-xs text-danger">{r.testSummary.failures.map((f) => <li key={f}>{f}</li>)}</ul>
          </CardBody>
        ) : null}
      </Card>

      <Card className="mb-5" data-testid="build-commands">
        <CardHeader title="Commands" description="Only allow-listed commands run. Output is capped and secret-like strings are redacted." />
        <CardBody>
          {commands.length === 0 ? <p className="text-sm text-ink-muted">No commands have run.</p> : (
            <ul className="space-y-3">{commands.map((c, i) => (
              <li key={i} className="rounded-md border border-line p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <StateBadge s={c.status ?? "error"} /><span className="font-medium text-ink">{c.label}</span>
                  <code className="text-xs text-ink-subtle">{(c.argv ?? []).join(" ")}</code>
                  <span className="ml-auto text-xs text-ink-subtle">exit {c.exitCode ?? "—"}{c.signal ? ` · ${c.signal}` : ""} · {ms(c.durationMs)}{c.redactions ? ` · ${c.redactions} redacted` : ""}{c.truncatedBytes ? ` · ${c.truncatedBytes} B truncated` : ""}</span>
                </div>
                {c.stdout || c.stderr ? (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-ink-muted">Output</summary>
                    <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-surface-2 p-2 font-mono text-[11px] text-ink-muted">{c.stdout}{c.stderr ? `\n--- stderr ---\n${c.stderr}` : ""}</pre>
                  </details>
                ) : null}
              </li>))}</ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Quality evaluation" description="Rule-based; a person must review it. It never marks unverified claims as verified." />
        <CardBody className="space-y-4">
          {r.quality.length === 0 ? <p className="text-sm text-ink-muted">No evaluation yet. One is recorded when the run finishes.</p> : r.quality.map((q) => (
            <div key={q.id} className="space-y-2 rounded-md border border-line p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge tone="slate">{label(q.evaluator)}</Badge><span>Overall {pctOf(q.overall)}</span><Badge tone={q.verdict === "acceptable" ? "green" : "amber"}>{label(q.verdict)}</Badge><StateBadge s={q.reviewStatus} />
                {q.reviewedByName ? <span className="text-xs text-ink-subtle">by {q.reviewedByName}{q.reviewNote ? ` — ${q.reviewNote}` : ""}</span> : null}
              </div>
              <ul className="grid gap-1 text-xs sm:grid-cols-2">{q.dimensions.map((dm) => (
                <li key={dm.key} className="text-ink-muted"><span className="text-ink">{label(dm.key)}</span>: {dm.status === "not_assessed" ? "not assessed" : `${pctOf(dm.score)} (${dm.status})`}{dm.findings[0] ? ` — ${dm.findings[0]}` : ""}</li>
              ))}</ul>
              {canReview && q.reviewStatus === "pending_review" ? <ReviewEvaluationForm action={reviewEvaluationAction.bind(null, q.id)} id={q.id} /> : null}
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
