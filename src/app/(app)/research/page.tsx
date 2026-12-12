import Link from "next/link";
import { FilePlus2, FileText, Microscope } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listOpportunities } from "@/lib/services/opportunities";
import { listResearchDocuments } from "@/lib/services/evidence";
import { RESEARCH_DOC_TYPES, UNDER_RESEARCH_STAGES, optionLabel } from "@/lib/domain/constants";
import { timeAgo, truncate } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Progress } from "@/components/ui/misc";
import { DocStatusBadge, ScorePill, StageBadge } from "@/components/status";

export const metadata = { title: "Research Workspace" };

export default async function ResearchPage() {
  const ctx = await requireAuth();
  const [opps, docs] = await Promise.all([listOpportunities(ctx), listResearchDocuments(ctx)]);
  const active = opps.filter((o) => (UNDER_RESEARCH_STAGES as string[]).includes(o.stage) || o.stage === "inbox");
  const canWrite = can(ctx.role, "research.write");

  return (
    <div>
      <PageHeader
        eyebrow="Opportunity Intelligence"
        title="Research Workspace"
        description="Opportunities in active research and the documents behind them. Research here is recorded by your team; no agent produces content in Phase 1."
        actions={canWrite ? <Button asChild><Link href="/research/new"><FilePlus2 />New document</Link></Button> : null}
      />
      <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
        <Card>
          <CardHeader title="Active research" description="Inbox and research-stage opportunities, with their evidence base." />
          {active.length === 0 ? (
            <CardBody><EmptyState icon={<Microscope />} title="Nothing in research" description="Opportunities in Inbox or a research stage appear here." action={can(ctx.role, "opportunity.write") ? <Button asChild variant="secondary"><Link href="/opportunities/new">Add opportunity</Link></Button> : null} /></CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {active.map((o) => {
                const verifiedShare = o.evidenceCount ? o.verifiedEvidenceCount / o.evidenceCount : 0;
                return (
                  <li key={o.id}>
                    <Link href={`/opportunities/${o.id}`} className="grid gap-3 px-5 py-4 hover:bg-surface-2/40 sm:grid-cols-[1fr_160px_110px]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2"><StageBadge value={o.stage} />{o.categoryName ? <span className="text-xs text-ink-subtle">{o.categoryName}</span> : null}</div>
                        <p className="mt-1.5 truncate font-medium text-ink">{o.title}</p>
                        {o.summary ? <p className="truncate text-xs text-ink-subtle">{truncate(o.summary, 120)}</p> : null}
                      </div>
                      <div className="text-xs">
                        <p className="text-ink-subtle tabular">{o.evidenceCount} evidence · {o.verifiedEvidenceCount} verified</p>
                        <Progress value={verifiedShare * 100} tone="gold" className="mt-2" />
                      </div>
                      <div className="sm:text-right"><ScorePill score={o.weightedScore} scored={o.scoredCount} total={o.activeDimensionCount} /></div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card className="h-fit">
          <CardHeader title="Research documents" description={`${docs.length} total`} />
          {docs.length === 0 ? (
            <CardBody><EmptyState icon={<FileText />} title="No documents yet" description="Memos, interview notes, market maps and research plans." /></CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {docs.slice(0, 40).map((d) => (
                <li key={d.id}>
                  <Link href={`/research/${d.id}`} className="block px-5 py-3 hover:bg-surface-2/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-ink">{d.title}</span>
                      <DocStatusBadge value={d.status} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                      <Badge tone="slate">{optionLabel(RESEARCH_DOC_TYPES, d.docType)}</Badge>
                      <span className="truncate">{d.opportunityTitle ?? "Unlinked"}</span>
                      <span className="ml-auto">{timeAgo(d.updatedAt)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
