import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listOpportunities } from "@/lib/services/opportunities";
import { PageHeader } from "@/components/ui/misc";
import { ResearchForm } from "../research-form";
import { saveResearchDocumentAction } from "../actions";

export const metadata = { title: "New research document" };

const TEMPLATE = `## Question
What are we trying to learn?

## Observations (sourced)
- 

## Interpretation (our inference)
- 

## Open questions / next tests
- 
`;

export default async function NewResearchPage({ searchParams }: { searchParams: Promise<{ opportunityId?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  if (!can(ctx.role, "research.write")) redirect("/research");
  const opps = await listOpportunities(ctx);
  const preset = opps.find((o) => o.id === sp.opportunityId)?.id;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Research Workspace" title="New research document" />
      <ResearchForm action={saveResearchDocumentAction.bind(null, null)} initial={{ opportunityId: preset, content: TEMPLATE }}
        opportunities={opps.map((o) => ({ id: o.id, title: o.title }))} cancelHref={preset ? `/opportunities/${preset}?tab=research` : "/research"} />
    </div>
  );
}
