import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listOpportunities } from "@/lib/services/opportunities";
import { listVentures } from "@/lib/services/ventures";
import { listEvidence } from "@/lib/services/evidence";
import { getScoreSheet } from "@/lib/services/scoring";
import { scoreCaveat } from "@/lib/domain/scoring";
import { APPROVAL_TYPES } from "@/lib/domain/constants";
import { Callout, PageHeader } from "@/components/ui/misc";
import { ApprovalRequestForm } from "../approval-forms";
import { requestApprovalAction } from "../actions";

export const metadata = { title: "New approval request" };

export default async function NewApprovalPage({ searchParams }: { searchParams: Promise<{ opportunityId?: string; ventureId?: string; type?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  if (!can(ctx.role, "approval.request")) redirect("/approvals");
  const [opps, ventures] = await Promise.all([listOpportunities(ctx), listVentures(ctx)]);
  const opp = opps.find((o) => o.id === sp.opportunityId);
  const venture = ventures.find((v) => v.id === sp.ventureId);
  const type = APPROVAL_TYPES.some((t) => t.value === sp.type) ? sp.type! : venture ? "venture_creation" : "opportunity_approval";
  const [evidence, sheet] = opp ? await Promise.all([listEvidence(ctx, { opportunityId: opp.id }), getScoreSheet(ctx, opp.id)]) : [[], null];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Human Approvals" title="New approval request" description="Ask for a recorded human decision. Nothing is executed automatically when it is approved." />
      {sheet ? (
        <Callout tone={sheet.summary.verifiedCoverage < 0.5 ? "warning" : "info"} title={`Score context for “${opp!.title}”`} className="mb-5">
          {scoreCaveat(sheet.summary)} {evidence.length} evidence item(s), {evidence.filter((e) => e.evidenceStatus === "verified_fact").length} verified.
        </Callout>
      ) : null}
      <ApprovalRequestForm
        action={requestApprovalAction}
        initial={{
          approvalType: type,
          opportunityId: opp?.id,
          ventureId: venture?.id,
          title: opp ? `Approve opportunity: ${opp.title}` : venture ? `Approve venture: ${venture.name}` : "",
          proposedAction: opp ? "Approve this opportunity to proceed to venture creation planning." : venture ? `Approve creation of the venture "${venture.name}".` : "",
        }}
        opportunities={opps.map((o) => ({ id: o.id, title: o.title }))}
        ventures={ventures.map((v) => ({ id: v.id, name: v.name }))}
        evidence={evidence.map((e) => ({ id: e.id, title: e.title, evidenceStatus: e.evidenceStatus }))}
        cancelHref={opp ? `/opportunities/${opp.id}` : venture ? `/ventures/${venture.id}` : "/approvals"}
      />
    </div>
  );
}
