import { requireAuth } from "@/lib/auth/current";
import { authorize } from "@/lib/services/base";
import { listCategories } from "@/lib/services/opportunities";
import { PageHeader } from "@/components/ui/misc";
import { OpportunityForm } from "../opportunity-form";
import { createOpportunityAction } from "../actions";

export const metadata = { title: "New opportunity" };

export default async function NewOpportunityPage() {
  const ctx = await requireAuth();
  authorize(ctx, "opportunity.write");
  const categories = await listCategories(ctx);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Opportunity Pipeline" title="Capture an opportunity" description="Start with what you know. Everything you record here is treated as a hypothesis until evidence supports it." />
      <OpportunityForm action={createOpportunityAction} categories={categories.map((c) => c.name)} cancelHref="/opportunities" />
    </div>
  );
}
