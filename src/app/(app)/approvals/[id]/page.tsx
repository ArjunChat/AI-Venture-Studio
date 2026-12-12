import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, ShieldAlert, Undo2 } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getApproval } from "@/lib/services/approvals";
import { getScoreSheet } from "@/lib/services/scoring";
import { scoreCaveat } from "@/lib/domain/scoring";
import { APPROVAL_TYPES, optionLabel } from "@/lib/domain/constants";
import { formatDate, formatDateTime, formatPct, formatUsd } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader, TextBlock } from "@/components/ui/misc";
import { ApprovalStatusBadge, ConfidenceBadge, EvidenceStatusBadge, RiskBadge, ScorePill } from "@/components/status";
import { ActionForm } from "@/components/forms/action-form";
import { CommentForm, DecisionForm } from "../approval-forms";
import { commentApprovalAction, decideApprovalAction, resubmitApprovalAction, withdrawApprovalAction } from "../actions";

export const metadata = { title: "Approval" };

const HISTORY_LABEL: Record<string, string> = {
  submitted: "Submitted", approved: "Approved", rejected: "Rejected", changes_requested: "Requested changes",
  resubmitted: "Resubmitted", withdrawn: "Withdrew", commented: "Commented",
};

export default async function ApprovalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try {
    data = await getApproval(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const { approval: a, history, evidence } = data;
  const sheet = a.opportunityId ? await getScoreSheet(ctx, a.opportunityId) : null;
  const isRequester = a.requestedBy === ctx.userId;
  const canManage = isRequester || can(ctx.role, "approval.decide");
  const open = a.status === "pending" || a.status === "changes_requested";

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/approvals" className="hover:text-ink">Human Approvals</Link> / Request</div>
      <PageHeader eyebrow={optionLabel(APPROVAL_TYPES, a.approvalType)} title={a.title} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <ApprovalStatusBadge value={a.status} />
        <RiskBadge value={a.riskLevel} />
        <span className="text-xs text-ink-subtle">Requested by {a.requestedByName ?? "unknown"} · {formatDateTime(a.createdAt)}</span>
        {a.dueAt ? <Badge tone="amber">Due {formatDate(a.dueAt)}</Badge> : null}
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Request" />
            <CardBody className="grid gap-5 sm:grid-cols-2">
              <KeyValue label="Proposed action" className="sm:col-span-2"><TextBlock text={a.proposedAction} /></KeyValue>
              <KeyValue label="Rationale" className="sm:col-span-2"><TextBlock text={a.rationale} empty="No rationale given." /></KeyValue>
              <KeyValue label="Estimated financial impact">{a.estimatedFinancialImpactUsd == null ? <span className="text-ink-subtle">Not estimated</span> : formatUsd(a.estimatedFinancialImpactUsd)}</KeyValue>
              <KeyValue label="Linked records">
                <div className="space-y-1">
                  {a.opportunityId ? <Link className="block text-blue hover:underline" href={`/opportunities/${a.opportunityId}`}>Opportunity: {a.opportunityTitle}</Link> : null}
                  {a.ventureId ? <Link className="block text-blue hover:underline" href={`/ventures/${a.ventureId}`}>Venture: {a.ventureName}</Link> : null}
                  {a.agentRunId ? <Link className="block text-blue hover:underline" href={`/runs/${a.agentRunId}`}>Agent run</Link> : null}
                  {!a.opportunityId && !a.ventureId && !a.agentRunId ? <span className="text-ink-subtle">None</span> : null}
                </div>
              </KeyValue>
            </CardBody>
          </Card>
          {sheet ? (
            <Card>
              <CardHeader title="Opportunity score context" />
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-center gap-6 text-sm">
                  <div><p className="text-xs text-ink-subtle">Weighted</p><ScorePill score={sheet.summary.weightedScore} scored={sheet.summary.scoredCount} total={sheet.summary.activeCount} /></div>
                  <div><p className="text-xs text-ink-subtle">Completeness</p><p className="tabular text-ink">{formatPct(sheet.summary.completeness)}</p></div>
                  <div><p className="text-xs text-ink-subtle">Verified coverage</p><p className="tabular text-ink">{formatPct(sheet.summary.verifiedCoverage)}</p></div>
                  <div><p className="text-xs text-ink-subtle">Evidence gaps</p><p className="tabular text-ink">{sheet.summary.gaps.length}</p></div>
                </div>
                <p className="text-xs text-ink-subtle">{scoreCaveat(sheet.summary)}</p>
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Attached evidence" description={`${evidence.length} item(s)`} />
            {evidence.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No evidence attached to this request.</p></CardBody> : (
              <ul className="divide-y divide-line">
                {evidence.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                    <EvidenceStatusBadge value={e.evidenceStatus} />
                    <ConfidenceBadge value={e.confidence} />
                    <span className="text-ink">{e.title}</span>
                    {e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto inline-flex items-center gap-1 text-xs text-blue hover:underline">Source <ExternalLink className="size-3" /></a> : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Decision history" description="Append-only. Entries cannot be edited or deleted." />
            <CardBody>
              <ol className="relative space-y-4 border-l border-line pl-5">
                {history.map((h) => (
                  <li key={h.id} className="relative">
                    <span className="absolute -left-[25px] top-1.5 size-2 rounded-full bg-blue" aria-hidden />
                    <p className="text-sm text-ink"><span className="font-medium">{h.actorName ?? "Unknown"}</span> {HISTORY_LABEL[h.action]?.toLowerCase() ?? h.action}</p>
                    {h.comment ? <p className="mt-1 whitespace-pre-wrap rounded-md bg-surface-2/50 px-3 py-2 text-sm text-ink-muted">{h.comment}</p> : null}
                    <p className="mt-0.5 text-xs text-ink-subtle">{formatDateTime(h.createdAt)}</p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>
        <div className="space-y-5">
          {a.status === "pending" && can(ctx.role, "approval.decide") ? (
            <Card className="border-gold/30">
              <CardHeader title="Your decision" description={isRequester ? "You requested this. Self-approval is governed by organization settings." : undefined} />
              <CardBody className="space-y-3">
                <Callout tone="info" className="text-xs">Recording a decision changes VentureOS records only. No money moves and nothing is signed or sent.</Callout>
                <DecisionForm action={decideApprovalAction.bind(null, id)} />
              </CardBody>
            </Card>
          ) : null}
          {a.status === "pending" && !can(ctx.role, "approval.decide") ? (
            <Callout tone="info" title="Awaiting an admin decision">Only admins and owners can decide approvals.</Callout>
          ) : null}
          {!open ? (
            <Card>
              <CardHeader title="Outcome" />
              <CardBody className="space-y-2 text-sm">
                <ApprovalStatusBadge value={a.status} />
                {a.decidedByName ? <p className="text-ink-muted">By {a.decidedByName} · {formatDateTime(a.decidedAt)}</p> : null}
                {a.decisionComment ? <p className="whitespace-pre-wrap text-ink-muted">{a.decisionComment}</p> : null}
              </CardBody>
            </Card>
          ) : null}
          {a.status === "changes_requested" && canManage ? (
            <Card>
              <CardHeader title="Resubmit" description="Explain what changed since the last review." />
              <CardBody><CommentForm action={resubmitApprovalAction.bind(null, id)} label="What changed?" cta="Resubmit for decision" /></CardBody>
            </Card>
          ) : null}
          {can(ctx.role, "approval.request") ? (
            <Card>
              <CardHeader title="Comment" />
              <CardBody><CommentForm action={commentApprovalAction.bind(null, id)} label="Add a comment to the record" cta="Add comment" /></CardBody>
            </Card>
          ) : null}
          {open && canManage ? (
            <ActionForm action={withdrawApprovalAction.bind(null, id)} confirmMessage="Withdraw this approval request?">
              <Button type="submit" variant="ghost" size="sm" className="w-full"><Undo2 />Withdraw request</Button>
            </ActionForm>
          ) : null}
          <Callout tone="warning" title="Out of scope in Phase 1">
            <span className="inline-flex items-start gap-1"><ShieldAlert className="mt-0.5 size-3.5 shrink-0" />Payments, contract signing, entity formation and funding submissions are never executed by VentureOS.</span>
          </Callout>
        </div>
      </div>
    </div>
  );
}
