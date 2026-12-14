import Link from "next/link";
import { TrendingUp } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { getPortfolioGrowth } from "@/lib/services/gtm";
import { DEFAULT_PORTFOLIO_WEIGHTS, PORTFOLIO_CAVEAT, PORTFOLIO_DIMENSIONS } from "@/lib/gtm/portfolio";
import { formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader } from "@/components/ui/misc";
import { VentureStatusBadge } from "@/components/status";

export const metadata = { title: "Portfolio growth" };

export default async function PortfolioGrowthPage() {
  const ctx = await requireAuth();
  const rows = await getPortfolioGrowth(ctx);
  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/ventures" className="hover:text-ink">Venture Portfolio</Link> / Growth</div>
      <PageHeader eyebrow="Portfolio" title="Portfolio growth" description="Compares ventures on commercial dimensions with every rule shown. Ventures without enough data are not ranked." />
      <Callout tone="warning" title="No capital is allocated here" className="mb-5">{PORTFOLIO_CAVEAT}</Callout>
      {rows.length === 0 ? <Card><EmptyState icon={<TrendingUp />} title="No active ventures" description="Ventures appear here once created from an approved opportunity." /></Card> : (
        <Card className="mb-5">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-subtle">
                  <th className="px-4 py-2 font-medium">Venture</th>
                  <th className="px-2 py-2 text-right font-medium">Priority</th>
                  {PORTFOLIO_DIMENSIONS.map((d) => <th key={d.key} className="px-2 py-2 text-right font-medium" title={d.rule}>{d.label}</th>)}
                  <th className="px-4 py-2 font-medium">Risks</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.ventureId} className="border-b border-line align-top last:border-0">
                    <td className="px-4 py-2.5">
                      <Link href={`/ventures/${r.ventureId}?tab=gtm`} className="font-medium text-ink hover:text-blue">{r.name}</Link>
                      <div className="mt-1 flex items-center gap-2"><VentureStatusBadge value={r.status} />
                        <span className="text-[11px] text-ink-subtle">{r.reportedMonthlyRevenueUsd == null ? "No reported revenue" : `Reported: ${formatUsd(r.reportedMonthlyRevenueUsd)}/mo (actual)`}</span></div>
                    </td>
                    <td className="px-2 py-2.5 text-right tabular text-base font-semibold text-ink">{r.priorityScore ?? <span className="text-xs font-normal text-ink-subtle">not enough data ({r.coverage}/7)</span>}</td>
                    {PORTFOLIO_DIMENSIONS.map((d) => {
                      const x = r.dimensions.find((y) => y.key === d.key);
                      return (
                        <td key={d.key} className="px-2 py-2.5 text-right">
                          <span className="tabular text-ink">{x?.score ?? "—"}</span>
                          <span className="block text-[10px] text-ink-subtle">{x?.display}</span>
                          {x && x.score != null ? <Badge tone={x.basis === "projection" ? "amber" : x.basis === "recorded_results" ? "green" : "slate"} className="mt-0.5">{x.basis.replace("_", " ")}</Badge> : null}
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-xs text-warning">{r.riskFlags.length ? <ul className="list-disc space-y-0.5 pl-4">{r.riskFlags.map((f) => <li key={f}>{f}</li>)}</ul> : <span className="text-ink-subtle">None flagged</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="How scores are calculated" description="Priority = weighted mean of the available dimension scores (needs at least 4 of 7)." />
        <CardBody>
          <ul className="space-y-2 text-sm">
            {PORTFOLIO_DIMENSIONS.map((d) => (
              <li key={d.key}><span className="text-ink">{d.label}</span> <span className="text-xs tabular text-ink-subtle">weight ×{DEFAULT_PORTFOLIO_WEIGHTS[d.key]}</span><p className="text-xs text-ink-subtle">{d.rule}</p></li>
            ))}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}
