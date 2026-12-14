import Link from "next/link";
import { Scale } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listRecommendations, type RecommendationRow } from "@/lib/services/decisions";
import { DECISION_LABELS } from "@/lib/intelligence/decision";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader } from "@/components/ui/misc";
import { MessageActionButton } from "../../ventures/[id]/gtm-forms";
import { generateRecommendationAction, requestRecommendationApprovalAction, reviewRecommendationAction } from "../actions";
import { GenerateRecommendationForm, ReviewRecommendationForm } from "../forms";
import { IntelTabs, StatusBadge, human, subjectOptions } from "../ui";

export const metadata = { title: "Recommendations" };
export const dynamic = "force-dynamic";

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">{title}</p><ul className="list-disc space-y-0.5 pl-5 text-sm text-ink-muted">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>;
}

function Recommendation({ r, canRequest, canDecide }: { r: RecommendationRow; canRequest: boolean; canDecide: boolean }) {
  const e = r.explanation;
  const pending = r.status === "pending_review";
  const blocked = r.requiresApproval && r.approvalStatus !== "approved"
    ? (r.approvalId ? `Accepting needs the approval to be approved first (currently ${human(r.approvalStatus ?? "pending")}).` : "Accepting this consequential decision needs an approved approval. Request one first.") : null;
  return (
    <Card id={r.id} data-testid="recommendation">
      <CardHeader
        title={<span className="flex flex-wrap items-center gap-2"><Badge tone="gold">{DECISION_LABELS[r.decision]}</Badge>
          <Link className="text-ink hover:text-blue" href={r.opportunityId ? `/opportunities/${r.opportunityId}` : `/ventures/${r.ventureId}`}>{r.subjectTitle}</Link></span>}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge s={r.status} /><Badge tone="neutral">confidence {r.confidence}</Badge>
          {r.requiresApproval ? <Badge tone="amber">needs approval to accept</Badge> : null}<span>{human(r.source)} · {formatDateTime(r.createdAt)}</span>
          {r.researchRunId ? <Link className="text-blue" href={`/intelligence/research/${r.researchRunId}`}>research run</Link> : null}</span>} />
      <CardBody className="space-y-3">
        <p className="text-sm text-ink">{e.summary}</p>
        <p className="text-sm"><span className="text-xs text-ink-subtle">Next action: </span>{e.nextAction}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <List title="Supporting evidence" items={e.supporting} />
          <List title="Contradicting evidence" items={e.contradicting} />
          <List title="Assumptions" items={e.assumptions} />
          <List title="Missing information" items={e.missing} />
          <List title="Risks" items={e.risks} />
          <List title="Limitations" items={e.limitations} />
        </div>
        <p className="text-xs text-ink-subtle">Basis: {r.basis.realSupporting} supporting / {r.basis.realContradicting} contradicting real items · {r.basis.verified} verified · score {r.basis.score ?? "none"} · coverage {Math.round(r.basis.coverage * 100)}%{r.basis.simulatedIgnored ? ` · ${r.basis.simulatedIgnored} simulated ignored` : ""} · rules: {e.rulesFired.join(", ")}</p>
        {r.reviewedByName ? <p className="text-xs text-ink-muted">{human(r.status)} by {r.reviewedByName}{r.reviewedAt ? ` on ${formatDateTime(r.reviewedAt)}` : ""}{r.reviewNote ? `: ${r.reviewNote}` : ""}</p> : null}
        {pending ? (
          <div className="space-y-2 border-t border-line pt-3">
            {r.requiresApproval && !r.approvalId && canRequest ? <MessageActionButton action={requestRecommendationApprovalAction.bind(null, r.id)} label="Request approval" pendingLabel="Requesting…" /> : null}
            {r.approvalId ? <p className="text-xs"><Link className="text-blue" href={`/approvals/${r.approvalId}`}>Approval: {human(r.approvalStatus ?? "pending")}</Link></p> : null}
            {canDecide ? <ReviewRecommendationForm accept={reviewRecommendationAction.bind(null, r.id, "accepted")} reject={reviewRecommendationAction.bind(null, r.id, "rejected")} canAccept={!blocked} blockedReason={blocked} />
              : <p className="text-xs text-ink-subtle">An admin accepts or rejects recommendations.</p>}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

export default async function DecisionsPage() {
  const ctx = await requireAuth();
  const all = await listRecommendations(ctx);
  const canGenerate = can(ctx.role, "research.write");
  const subjects = canGenerate ? (await subjectOptions(ctx)).all : [];
  const pending = all.filter((r) => r.status === "pending_review");
  const history = all.filter((r) => r.status !== "pending_review");
  return (
    <div>
      <PageHeader eyebrow="Intelligence engine" title="Recommendations and decision history"
        description="Rule-based recommendations (advance, research more, run an experiment, build an MVP, pivot, pause, abandon) with their evidence, assumptions, gaps, risks and limitations." />
      <Callout tone="warning" title="Recommendations execute nothing" className="mb-5">
        The engine never approves, spends, signs, contacts anyone or launches. Accepting records a person&apos;s decision. Advance, build MVP, pivot and abandon also need an approved approval request first.
      </Callout>
      <IntelTabs active="decisions" />
      {canGenerate ? <Card className="mb-5"><CardHeader title="Generate a recommendation" description="Uses recorded evaluations, evidence, experiments, real findings and validated lessons. Replaces the subject's pending one." /><CardBody><GenerateRecommendationForm action={generateRecommendationAction} subjects={subjects} /></CardBody></Card> : null}
      <h2 className="mb-3 text-sm font-medium text-ink">Awaiting review ({pending.length})</h2>
      <div className="mb-8 space-y-4" data-testid="pending-recommendations">
        {pending.length === 0 ? <EmptyState icon={<Scale />} title="Nothing awaiting review" description="Recommendations appear here after a research run or when generated." /> : pending.map((r) => <Recommendation key={r.id} r={r} canRequest={can(ctx.role, "approval.request")} canDecide={can(ctx.role, "approval.decide")} />)}
      </div>
      <h2 className="mb-3 text-sm font-medium text-ink">Decision history ({history.length})</h2>
      <Card data-testid="decision-history">
        <CardBody>
          {history.length === 0 ? <p className="text-sm text-ink-muted">No decisions yet.</p> : (
            <ul className="divide-y divide-line text-sm">{history.map((r) => (
              <li key={r.id} id={r.id} className="flex flex-wrap items-center gap-2 py-2">
                <StatusBadge s={r.status} /><Badge tone="neutral">{DECISION_LABELS[r.decision]}</Badge>
                <span className="text-ink">{r.subjectTitle}</span>
                <span className="text-xs text-ink-subtle">{r.reviewedByName ? `by ${r.reviewedByName} · ` : ""}{formatDateTime(r.reviewedAt ?? r.createdAt)}{r.reviewNote ? ` · ${r.reviewNote}` : ""}</span>
              </li>))}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
