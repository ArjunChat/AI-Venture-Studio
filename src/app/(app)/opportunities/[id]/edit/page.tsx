import { requireAuth } from "@/lib/auth/current";
import { authorize } from "@/lib/services/base";
import { getOpportunity, listCategories } from "@/lib/services/opportunities";
import { RESEARCH_STAGES } from "@/lib/domain/constants";
import { PageHeader } from "@/components/ui/misc";
import { OpportunityForm } from "../../opportunity-form";
import { updateOpportunityAction } from "../../actions";

export const metadata = { title: "Edit opportunity" };

export default async function EditOpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  authorize(ctx, "opportunity.write");
  const [o, categories] = await Promise.all([getOpportunity(ctx, id), listCategories(ctx)]);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Edit opportunity" title={o.title} />
      <OpportunityForm
        action={updateOpportunityAction.bind(null, id)}
        initial={{ ...o, discoveredAt: o.discoveredAt }}
        categories={categories.map((c) => c.name)}
        cancelHref={`/opportunities/${id}`}
        stageLocked={RESEARCH_STAGES.includes(o.stage) ? undefined : o.stage}
      />
    </div>
  );
}
