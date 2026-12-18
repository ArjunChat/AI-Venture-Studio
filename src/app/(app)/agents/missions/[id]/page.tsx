import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getMission } from "@/lib/services/agent-missions";
import { listInvocations } from "@/lib/services/ai-intelligence";
import { EXECUTION_LABELS, missionExecutionType } from "@/lib/ai/labels";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader, TextBlock } from "@/components/ui/misc";
import { MessageActionButton } from "../../../ventures/[id]/gtm-forms";
import { cancelMissionAction } from "../actions";
import { MissionStatus } from "../ui";

export const metadata = { title: "Agent mission" };

export default async function MissionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  const { mission: m, steps, children, jobs } = await getMission(ctx, id);
  const invocations = m.reasoningMode === "model" ? await listInvocations(ctx, { missionId: m.id, limit: 50 }) : [];
  const review = invocations.find((i) => i.evaluationId);
  const label = EXECUTION_LABELS[missionExecutionType(m.result, review?.verificationStatus)];
  const r = m.result as { modelCalls?: number | null; costUsd?: number | null; costStatus?: string; executor?: string };
  const aiCost = m.reasoningMode !== "model" ? "$0 (no model call)"
    : r.costStatus === "unknown" ? `unknown (${r.modelCalls ?? 0} call(s))` : r.modelCalls != null ? `$${(r.costUsd ?? 0).toFixed(4)} (${r.modelCalls} call(s))` : "—";
  const canCancel = can(ctx.role, "agent.run") && !m.parentId && ["queued", "running", "awaiting_children"].includes(m.status);
  const conflicts = (Array.isArray(m.result.conflicts) ? m.result.conflicts : []) as { topic: string; positions: { agent: string; position: string }[] }[];
  const subject = m.opportunityId ? <Link href={`/opportunities/${m.opportunityId}`} className="underline">{m.opportunityTitle}</Link>
    : m.ventureId ? <Link href={`/ventures/${m.ventureId}`} className="underline">{m.ventureName}</Link> : "—";

  return (
    <div>
      <PageHeader eyebrow={m.parentId ? "Delegated mission" : "Agent mission"} title={m.objective}
        description={<span className="inline-flex flex-wrap items-center gap-2"><MissionStatus status={m.status} /> <span data-testid="execution-label"><Badge tone={label.tone}>{label.label}</Badge></span> {m.agentKey.replace(/_/g, " ")} · {m.reasoningMode === "model" ? "model reasoning" : "rule-based"} · runtime v{m.runtimeVersion} · config v{m.configVersion} · depth {m.depth}</span>}
        actions={canCancel ? <MessageActionButton action={cancelMissionAction.bind(null, m.id)} label="Cancel mission" pendingLabel="Cancelling…" /> : null} />
      {m.parentId ? <p className="mb-4 text-sm"><Link href={`/agents/missions/${m.parentId}`} className="underline">← Delegating mission</Link></p> : null}
      {m.status === "escalated" ? (
        <div data-testid="escalation"><Callout tone="warning" title="Escalated: a person must decide" className="mb-5">{m.escalationReason}</Callout></div>
      ) : null}
      {review && review.verificationStatus === "pending_review" ? (
        <Callout tone="info" title="Model-backed result awaiting human review" className="mb-5">
          A language model drafted this analysis. It is not verified until a person accepts it. <Link href={`/ai/invocations/${review.id}`} className="underline">Review the result and its quality checks</Link>.
        </Callout>
      ) : null}
      {m.status === "failed" && m.error ? <Callout tone="danger" title="Failed" className="mb-5">{m.error}</Callout> : null}
      {["queued", "awaiting_children"].includes(m.status) ? (
        <Callout tone="info" title={m.status === "queued" ? "Waiting for a background worker" : "Waiting for delegated missions"} className="mb-5">
          Missions run only on the background worker (<code>npm run worker</code>). This page shows the state when it was loaded.
        </Callout>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Report" />
            <CardBody className="space-y-4 text-sm">
              <TextBlock text={m.report} empty="No report yet." />
              {conflicts.length ? (
                <div>
                  <p className="mb-1 font-medium text-ink">Conflicts between delegated results (not resolved automatically)</p>
                  <ul className="list-disc space-y-1 pl-5 text-ink-muted">
                    {conflicts.map((c, i) => <li key={i}>{c.topic}: {c.positions.map((p) => `${p.agent} — ${p.position}`).join(" vs ")}</li>)}
                  </ul>
                </div>
              ) : null}
              {m.evaluation.criteria?.length ? (
                <div>
                  <p className="mb-1 font-medium text-ink">Completion criteria</p>
                  <ul className="space-y-1 text-ink-muted">{m.evaluation.criteria.map((c, i) => <li key={i}>{c.ok ? "✓" : "✗"} {c.detail}</li>)}</ul>
                </div>
              ) : null}
              {m.followUps.length ? (
                <div>
                  <p className="mb-1 font-medium text-ink">Proposed follow-ups{m.parentId ? "" : " (created as agent tasks)"}</p>
                  <ul className="space-y-1 text-ink-muted">{m.followUps.map((f, i) => <li key={i}><Badge tone={f.priority === "high" ? "amber" : "neutral"}>{f.priority}</Badge> {f.title} — {f.description}</li>)}</ul>
                </div>
              ) : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Execution trace" />
            <CardBody>
              {steps.length === 0 ? <p className="text-sm text-ink-subtle">No step recorded yet.</p> : (
                <ol className="space-y-2 text-sm" data-testid="mission-steps">
                  {steps.map((s) => (
                    <li key={`${s.attempt}-${s.seq}`} className="flex gap-3">
                      <span className="w-28 shrink-0 font-mono text-xs text-ink-subtle">{s.attempt > 1 ? `#${s.attempt} ` : ""}{s.step}{s.toolKey ? `·${s.toolKey}` : ""}</span>
                      <MissionStatus status={s.status} />
                      <span className="min-w-0 text-ink-muted">{s.summary}</span>
                    </li>
                  ))}
                </ol>
              )}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Contract terms" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <KeyValue label="Subject">{subject}</KeyValue>
                <KeyValue label="Created by">{m.createdByName ?? "—"}</KeyValue>
                <KeyValue label="Tools granted">{m.permissions.join(", ") || "none"}</KeyValue>
                <KeyValue label="Tool calls">{m.toolCallsUsed} / {m.maxToolCalls}</KeyValue>
                <KeyValue label="Delegations">{m.childrenSpawned} / {m.maxChildren}</KeyValue>
                <KeyValue label="AI cost">{aiCost}</KeyValue>
                <KeyValue label="Execution">{label.label}</KeyValue>
                <KeyValue label="Queued">{formatDateTime(m.createdAt)}</KeyValue>
                <KeyValue label="Finished">{m.finishedAt ? formatDateTime(m.finishedAt) : "—"}</KeyValue>
              </dl>
            </CardBody>
          </Card>
          {children.length ? (
            <Card>
              <CardHeader title="Delegated missions" />
              <ul className="divide-y divide-line" data-testid="mission-children">
                {children.map((c) => (
                  <li key={c.id}>
                    <Link href={`/agents/missions/${c.id}`} className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                      <div className="min-w-0">
                        <p className="text-sm text-ink">{c.agentKey.replace(/_/g, " ")}</p>
                        <p className="mt-0.5 text-xs text-ink-subtle">{c.report ?? c.objective}</p>
                      </div>
                      <MissionStatus status={c.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Worker jobs" />
            <CardBody className="space-y-2 text-sm">
              {jobs.map((j) => (
                <div key={j.id} className="flex items-center justify-between gap-2">
                  <Link href={`/operations/jobs/${j.id}`} className="font-mono text-xs underline">{j.stepKey}</Link>
                  <span className="text-xs text-ink-subtle">{j.state.replace(/_/g, " ")} · attempt {j.attempts}{j.lastError ? ` · ${j.lastError.slice(0, 80)}` : ""}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
