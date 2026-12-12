import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getResearchDocument } from "@/lib/services/evidence";
import { listOpportunities } from "@/lib/services/opportunities";
import { PageHeader } from "@/components/ui/misc";
import { ResearchForm } from "../../research-form";
import { saveResearchDocumentAction } from "../../actions";

export const metadata = { title: "Edit research document" };

export default async function EditResearchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  if (!can(ctx.role, "research.write")) redirect(`/research/${id}`);
  let doc;
  try {
    doc = await getResearchDocument(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const opps = await listOpportunities(ctx, { includeArchived: true });
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Research Workspace" title="Edit research document" />
      <ResearchForm action={saveResearchDocumentAction.bind(null, id)} initial={doc} opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} cancelHref={`/research/${id}`} />
    </div>
  );
}
