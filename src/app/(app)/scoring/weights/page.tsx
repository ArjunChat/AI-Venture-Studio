import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listDimensions } from "@/lib/services/scoring";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, PageHeader } from "@/components/ui/misc";
import { createDimensionAction, saveWeightsAction } from "../actions";
import { NewDimensionForm, WeightsForm } from "./weights-forms";

export const metadata = { title: "Scoring framework" };

export default async function WeightsPage() {
  const ctx = await requireAuth();
  if (!can(ctx.role, "scoring.configure")) redirect("/scoring");
  const dims = await listDimensions(ctx);
  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/scoring" className="hover:text-ink">Opportunity Scoring</Link> / Framework</div>
      <PageHeader eyebrow="Opportunity Scoring" title="Scoring framework" description="Weights determine each dimension's influence on the weighted score. Inactive dimensions are kept with their history but excluded from scores." />
      <Callout tone="info" title="Changes apply retroactively" className="mb-5">Weighted scores are always computed from current weights. Every change is recorded in the audit log.</Callout>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <Card><CardHeader title="Dimensions & weights" /><CardBody><WeightsForm action={saveWeightsAction} dimensions={dims} /></CardBody></Card>
        <Card className="h-fit"><CardHeader title="Add a dimension" /><CardBody><NewDimensionForm action={createDimensionAction} /></CardBody></Card>
      </div>
    </div>
  );
}
