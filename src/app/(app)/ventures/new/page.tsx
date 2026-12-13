import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listOpportunities } from "@/lib/services/opportunities";
import { listLegalEntities } from "@/lib/services/funding";
import { Callout, PageHeader } from "@/components/ui/misc";
import { VentureForm } from "../venture-forms";
import { createVentureAction } from "../actions";

export const metadata = { title: "New venture" };

export default async function NewVenturePage({ searchParams }: { searchParams: Promise<{ opportunityId?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  if (!can(ctx.role, "venture.write")) redirect("/ventures");
  const opps = (await listOpportunities(ctx, { stage: "approved" }));
  const preset = opps.find((o) => o.id === sp.opportunityId);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Venture Portfolio" title="New venture" description="Create a venture record from an approved opportunity. This creates no company, account or legal entity." />
      {opps.length === 0 ? <Callout tone="info" title="No approved opportunities" className="mb-5">You can still create a standalone venture record, but linking requires an opportunity approved through Human Approvals.</Callout> : null}
      <VentureForm action={createVentureAction}
        initial={{ opportunityId: preset?.id ?? null, name: preset?.title ?? null, description: preset?.summary ?? null, status: "proposed" }}
        opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} entities={(await listLegalEntities(ctx)).map((e) => ({ id: e.id, name: e.name }))}
        cancelHref={preset ? `/opportunities/${preset.id}` : "/ventures"} />
    </div>
  );
}
