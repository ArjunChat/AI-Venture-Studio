import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getVenture } from "@/lib/services/ventures";
import { listOpportunities } from "@/lib/services/opportunities";
import { listLegalEntities } from "@/lib/services/funding";
import { PageHeader } from "@/components/ui/misc";
import { VentureForm } from "../../venture-forms";
import { updateVentureAction } from "../../actions";

export const metadata = { title: "Edit venture" };

export default async function EditVenturePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  if (!can(ctx.role, "venture.write")) redirect(`/ventures/${id}`);
  let data;
  try {
    data = await getVenture(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const { venture } = data;
  const opps = (await listOpportunities(ctx, { includeArchived: true })).filter((o) => o.stage === "approved" || o.id === venture.opportunityId);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Venture Portfolio" title={`Edit ${venture.name}`} />
      <VentureForm action={updateVentureAction.bind(null, id)} initial={venture as unknown as Record<string, string | number | null>}
        opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} entities={(await listLegalEntities(ctx)).map((e) => ({ id: e.id, name: e.name }))} cancelHref={`/ventures/${id}`} />
    </div>
  );
}
