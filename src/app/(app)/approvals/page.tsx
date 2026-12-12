import Link from "next/link";
import { Gavel, Plus } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listApprovals } from "@/lib/services/approvals";
import { APPROVAL_STATUSES, APPROVAL_TYPES, optionLabel } from "@/lib/domain/constants";
import { formatDate, formatUsd, timeAgo } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, TabNav } from "@/components/ui/misc";
import { ApprovalStatusBadge, RiskBadge } from "@/components/status";

export const metadata = { title: "Human Approvals" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const all = await listApprovals(ctx);
  const status = sp.status === "all" ? "all" : APPROVAL_STATUSES.some((s) => s.value === sp.status) ? sp.status! : "pending";
  const items = status === "all" ? all : all.filter((a) => a.status === status);
  const count = (s: string) => all.filter((a) => a.status === s).length;

  return (
    <div>
      <PageHeader
        eyebrow="Governance"
        title="Human Approvals"
        description="Every consequential decision passes through a named human. Approving records a decision; VentureOS executes no payments, contracts, filings or external actions."
        actions={can(ctx.role, "approval.request") ? <Button asChild><Link href="/approvals/new"><Plus />New request</Link></Button> : null}
      />
      <TabNav
        active={status}
        tabs={[
          ...APPROVAL_STATUSES.map((s) => ({ key: s.value, label: s.label, href: `/approvals?status=${s.value}`, count: count(s.value) })),
          { key: "all", label: "All", href: "/approvals?status=all", count: all.length },
        ]}
      />
      {items.length === 0 ? (
        <Card><EmptyState icon={<Gavel />} title={status === "pending" ? "Nothing awaiting a decision" : "No approvals in this view"} description="Approval requests are created from opportunities, ventures, or here." /></Card>
      ) : (
        <div className="space-y-3">
          {items.map((a) => (
            <Link key={a.id} href={`/approvals/${a.id}`} className="block rounded-[var(--radius-card)] border border-line bg-surface/70 p-4 transition-colors hover:border-line-strong hover:bg-surface-2/40">
              <div className="flex flex-wrap items-center gap-2">
                <ApprovalStatusBadge value={a.status} />
                <Badge tone="violet">{optionLabel(APPROVAL_TYPES, a.approvalType)}</Badge>
                <RiskBadge value={a.riskLevel} />
                <span className="ml-auto text-xs text-ink-subtle">{a.requestedByName ?? "Unknown"} · {timeAgo(a.createdAt)}</span>
              </div>
              <p className="mt-2 font-medium text-ink">{a.title}</p>
              <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{a.proposedAction}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-subtle">
                {a.opportunityTitle ? <span>Opportunity: {a.opportunityTitle}</span> : null}
                {a.ventureName ? <span>Venture: {a.ventureName}</span> : null}
                <span>Impact: {a.estimatedFinancialImpactUsd == null ? "not estimated" : formatUsd(a.estimatedFinancialImpactUsd)}</span>
                <span>{a.evidenceCount} evidence attached</span>
                {a.dueAt ? <span>Due {formatDate(a.dueAt)}</span> : null}
                {a.decidedByName ? <span>Decided by {a.decidedByName}</span> : null}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
