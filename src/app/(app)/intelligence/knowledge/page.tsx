import { BookOpen } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listInsights } from "@/lib/services/decisions";
import { INSIGHT_KIND_LABELS } from "@/lib/intelligence/learning";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader } from "@/components/ui/misc";
import { MessageActionButton } from "../../ventures/[id]/gtm-forms";
import { createInsightAction, harvestLessonsAction, updateInsightAction } from "../actions";
import { InsightForm, InsightUpdateForm } from "../forms";
import { IntelTabs, StatusBadge, human, subjectOptions } from "../ui";

export const metadata = { title: "Institutional knowledge" };
export const dynamic = "force-dynamic";

export default async function KnowledgePage() {
  const ctx = await requireAuth();
  const rows = await listInsights(ctx);
  const canWrite = can(ctx.role, "research.write");
  const isAdmin = can(ctx.role, "settings.manage");
  const opps = canWrite ? (await subjectOptions(ctx)).opportunities : [];
  return (
    <div>
      <PageHeader eyebrow="Intelligence engine" title="Institutional knowledge"
        description="Lessons from experiments, failed hypotheses, pricing, channels, objections, competitor movements, MVPs and actual economics."
        actions={canWrite ? <MessageActionButton action={harvestLessonsAction} label="Draft lessons from finished experiments" pendingLabel="Drafting…" /> : null} />
      <Callout tone="info" title="Lessons are scoped, not universal" className="mb-5">
        Drafts inform nothing. Only VALIDATED lessons are shown to the decision engine, and only where their scope fits: this venture only, similar context (matching tags), or general — which needs at least two cases.
      </Callout>
      <IntelTabs active="knowledge" />
      {canWrite ? <Card className="mb-5"><CardHeader title="Record a lesson" /><CardBody><InsightForm action={createInsightAction} opportunities={opps} /></CardBody></Card> : null}
      <Card data-testid="insight-list">
        <CardHeader title={`Lessons (${rows.length})`} />
        <CardBody>
          {rows.length === 0 ? <EmptyState icon={<BookOpen />} title="No lessons yet" description="Record one, or draft them from finished experiments." /> : (
            <ul className="divide-y divide-line">{rows.map((i) => (
              <li key={i.id} className="space-y-1 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge s={i.status} /><Badge tone="slate">{INSIGHT_KIND_LABELS[i.kind]}</Badge><Badge tone={i.effect === "warns" ? "amber" : "green"}>{i.effect}</Badge>
                  <Badge tone="neutral">{human(i.scope)}</Badge><span className="text-xs text-ink-subtle">{i.cases} case(s)</span>
                </div>
                <p className="font-medium text-ink">{i.title}</p>
                {i.body ? <p className="whitespace-pre-wrap text-xs text-ink-muted">{i.body}</p> : null}
                <p className="text-xs text-ink-subtle">{i.tags.length ? `tags: ${i.tags.join(", ")} · ` : ""}{i.sourceUrl ? <span className="break-all">{i.sourceUrl} · </span> : null}{i.validatedByName ? `validated by ${i.validatedByName} ${i.validatedAt ? formatDateTime(i.validatedAt) : ""}` : `recorded ${formatDateTime(i.createdAt)}`}</p>
                {isAdmin ? <InsightUpdateForm action={updateInsightAction.bind(null, i.id)} status={i.status} scope={i.scope} cases={i.cases} /> : null}
              </li>))}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
