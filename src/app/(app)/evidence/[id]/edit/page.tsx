import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getEvidence } from "@/lib/services/evidence";
import { listOpportunities } from "@/lib/services/opportunities";
import { PageHeader } from "@/components/ui/misc";
import { EvidenceForm } from "../../evidence-form";
import { updateEvidenceAction } from "../../actions";

export const metadata = { title: "Edit evidence" };

export default async function EditEvidencePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  if (!can(ctx.role, "evidence.write")) redirect("/evidence");
  let ev;
  try {
    ev = await getEvidence(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const opps = await listOpportunities(ctx, { includeArchived: true });
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Evidence Library" title="Edit evidence" description={`Attached to “${ev.opportunityTitle}”. All changes are audit-logged.`} />
      <EvidenceForm action={updateEvidenceAction.bind(null, id)} initial={ev} opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} cancelHref={`/opportunities/${ev.opportunityId}?tab=evidence`} />
    </div>
  );
}
