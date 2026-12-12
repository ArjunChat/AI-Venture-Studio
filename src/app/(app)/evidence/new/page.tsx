import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listOpportunities } from "@/lib/services/opportunities";
import { Callout, PageHeader } from "@/components/ui/misc";
import { EvidenceForm } from "../evidence-form";
import { createEvidenceAction } from "../actions";

export const metadata = { title: "Add evidence" };

export default async function NewEvidencePage({ searchParams }: { searchParams: Promise<{ opportunityId?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  if (!can(ctx.role, "evidence.write")) redirect("/evidence");
  const opps = await listOpportunities(ctx);
  const preset = opps.find((o) => o.id === sp.opportunityId)?.id;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Evidence Library" title="Add evidence" description="Record a source exactly as found. Classify it honestly: most new evidence is an unverified claim until someone checks it." />
      {opps.length === 0 ? (
        <Callout tone="warning" title="Create an opportunity first">Evidence is always attached to an opportunity.</Callout>
      ) : (
        <EvidenceForm action={createEvidenceAction} initial={{ opportunityId: preset }} opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} cancelHref={preset ? `/opportunities/${preset}?tab=evidence` : "/evidence"} />
      )}
    </div>
  );
}
