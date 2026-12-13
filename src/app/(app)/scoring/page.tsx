import Link from "next/link";
import { Gauge, SlidersHorizontal } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { compareOpportunities } from "@/lib/services/scoring";
import { formatPct, truncate } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader } from "@/components/ui/misc";
import { ScorePill, StageBadge } from "@/components/status";

export const metadata = { title: "Opportunity Scoring" };

function cellClass(score: number | undefined) {
  if (score == null) return "text-ink-subtle/50";
  if (score >= 8) return "bg-positive/20 text-positive";
  if (score >= 6) return "bg-positive/10 text-ink";
  if (score >= 4) return "bg-gold/10 text-gold";
  return "bg-danger/15 text-danger";
}

export default async function ScoringPage() {
  const ctx = await requireAuth();
  const { dimensions, rows } = await compareOpportunities(ctx);
  const active = dimensions.filter((d) => d.isActive);
  const scoredRows = rows.filter((r) => r.summary.scoredCount > 0);
  const unscored = rows.filter((r) => r.summary.scoredCount === 0);

  return (
    <div>
      <PageHeader
        eyebrow="Opportunity Intelligence"
        title="Opportunity Scoring"
        description="Compare opportunities across the scoring framework. Ranking is by weighted score; completeness and verified-evidence coverage show how much that number can be trusted."
        actions={can(ctx.role, "scoring.configure") ? <Button asChild variant="secondary"><Link href="/scoring/weights"><SlidersHorizontal />Framework & weights</Link></Button> : null}
      />
      <Callout tone="warning" title="Scores are not proof of validation" className="mb-5">
        A high score with low verified coverage is an untested thesis. Open an opportunity&apos;s Scoring tab to see its evidence gaps per dimension.
      </Callout>

      {scoredRows.length === 0 ? (
        <Card><EmptyState icon={<Gauge />} title="No opportunities scored yet" description="Open an opportunity and choose Score to rate it against the framework." action={<Button asChild variant="secondary"><Link href="/opportunities">Go to pipeline</Link></Button>} /></Card>
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Comparison matrix" description={`${scoredRows.length} scored · ${active.length} active dimensions`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-ink-subtle">
                  <th className="sticky left-0 z-10 min-w-[260px] bg-surface px-4 py-3 font-medium">Opportunity</th>
                  <th className="px-2 py-3 font-medium">Weighted</th>
                  <th className="px-2 py-3 font-medium">Unweighted</th>
                  <th className="px-2 py-3 font-medium">Verified</th>
                  {active.map((d) => (
                    <th key={d.id} className="px-1 py-3 text-center font-medium" title={`${d.name} (weight ×${d.weight})`}>
                      <span className="block max-w-[72px] truncate normal-case tracking-normal">{d.name}</span>
                      <span className="tabular normal-case tracking-normal text-ink-subtle/70">×{d.weight}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scoredRows.map((r, i) => (
                  <tr key={r.id} className="border-b border-line/70 hover:bg-surface-2/30">
                    <td className="sticky left-0 z-10 min-w-[260px] bg-surface px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="tabular text-xs text-ink-subtle">{i + 1}</span>
                        <Link href={`/opportunities/${r.id}?tab=scoring`} className="font-medium text-ink hover:text-blue">{truncate(r.title, 38)}</Link>
                      </div>
                      <div className="mt-1 flex items-center gap-2"><StageBadge value={r.stage} /><span className="text-[11px] text-ink-subtle">{r.evidenceCount} evidence</span></div>
                    </td>
                    <td className="px-2 py-3"><ScorePill score={r.summary.weightedScore} scored={r.summary.scoredCount} total={r.summary.activeCount} /></td>
                    <td className="px-2 py-3"><ScorePill score={r.summary.unweightedScore} /></td>
                    <td className={cn("px-2 py-3 tabular text-xs", r.summary.verifiedCoverage < 0.5 ? "text-warning" : "text-ink-muted")}>{formatPct(r.summary.verifiedCoverage)}</td>
                    {active.map((d) => (
                      <td key={d.id} className="px-1 py-2 text-center">
                        <span className={cn("inline-flex size-8 items-center justify-center rounded-md tabular text-xs font-medium", cellClass(r.scores[d.id]))}>{r.scores[d.id] ?? "·"}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {unscored.length > 0 ? (
        <Card className="mt-5">
          <CardHeader title="Not yet scored" description={`${unscored.length} active opportunit${unscored.length === 1 ? "y" : "ies"}`} />
          <ul className="divide-y divide-line">
            {unscored.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                <StageBadge value={r.stage} />
                <span className="truncate text-sm text-ink">{r.title}</span>
                <span className="text-xs text-ink-subtle">{r.evidenceCount} evidence</span>
                {can(ctx.role, "score.write") ? <Link href={`/opportunities/${r.id}/score`} className="ml-auto text-xs text-blue hover:underline">Score</Link> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
