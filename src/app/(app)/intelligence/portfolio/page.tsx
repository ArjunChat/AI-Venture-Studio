import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getPortfolioIntelligence } from "@/lib/services/decisions";
import { PORTFOLIO_DIMENSIONS } from "@/lib/intelligence/portfolio-intel";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, PageHeader } from "@/components/ui/misc";
import { setStrategicFitAction } from "../actions";
import { StrategicFitForm } from "../forms";
import { IntelTabs, human, subjectOptions } from "../ui";

export const metadata = { title: "Portfolio intelligence" };
export const dynamic = "force-dynamic";

const cell = (n: number | null) => (n == null ? <span className="text-ink-subtle">—</span> : n);
const SUGGESTION_TONE = { concentrate: "green", validate_first: "amber", hold: "neutral", gather_data: "slate" } as const;

export default async function PortfolioIntelPage() {
  const ctx = await requireAuth();
  const p = await getPortfolioIntelligence(ctx);
  const isAdmin = can(ctx.role, "settings.manage");
  const subjects = isAdmin ? (await subjectOptions(ctx)).all : [];
  return (
    <div>
      <PageHeader eyebrow="Intelligence engine" title="Portfolio intelligence"
        description="Opportunities and ventures compared on revenue potential, capital, margin, acquisition, technical complexity, time to MVP, competition, distribution, validation quality, strategic fit and risk-adjusted attractiveness." />
      <Callout tone="info" title="No false precision" className="mb-5">{p.caveat} &quot;—&quot; means not scored. Risk-adjusted score = weighted score × confidence factor, and is empty without both.</Callout>
      <IntelTabs active="portfolio" />
      <Card className="mb-5" data-testid="portfolio-table">
        <CardHeader title="Comparison" description="Criteria scores are 1–10 where higher is better (capital and competition are scored as 'how favourable')." />
        <CardBody>
          {p.rows.length === 0 ? <p className="text-sm text-ink-muted">No opportunities or ventures yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-ink-subtle">
                  <th className="py-2 pr-2 font-medium">Subject</th>
                  {PORTFOLIO_DIMENSIONS.map((d) => <th key={d.key} className="px-2 py-2 text-right font-medium">{d.label}</th>)}
                  <th className="px-2 py-2 font-medium">Validation</th><th className="px-2 py-2 text-right font-medium">Fit</th><th className="px-2 py-2 text-right font-medium">Score</th>
                  <th className="px-2 py-2 font-medium">Confidence</th><th className="px-2 py-2 text-right font-medium">Risk-adjusted</th><th className="px-2 py-2 font-medium">Latest decision</th></tr></thead>
                <tbody>{p.rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0 align-top">
                    <td className="py-2 pr-2"><Link className="font-medium text-ink hover:text-blue" href={r.kind === "opportunity" ? `/opportunities/${r.id}` : `/ventures/${r.id}`}>{r.title}</Link>
                      <span className="block text-xs text-ink-subtle">{r.kind} · {human(r.stage ?? "")}</span>
                      {r.missing.length ? <span className="block text-[11px] text-warning">missing: {r.missing.slice(0, 4).join(", ")}{r.missing.length > 4 ? ` +${r.missing.length - 4}` : ""}</span> : null}</td>
                    {PORTFOLIO_DIMENSIONS.map((d) => <td key={d.key} className="px-2 py-2 text-right tabular">{cell(r.dims[d.key])}</td>)}
                    <td className="px-2 py-2"><Badge tone={r.validationQuality === "strong" ? "green" : r.validationQuality === "moderate" ? "blue" : r.validationQuality === "weak" ? "amber" : "neutral"}>{r.validationQuality}</Badge></td>
                    <td className="px-2 py-2 text-right tabular">{cell(r.strategicFit)}</td>
                    <td className="px-2 py-2 text-right tabular">{cell(r.weightedScore)}</td>
                    <td className="px-2 py-2 text-xs">{r.confidence}</td>
                    <td className="px-2 py-2 text-right tabular font-medium">{cell(r.riskAdjusted)}</td>
                    <td className="px-2 py-2 text-xs text-ink-muted">{r.latestDecision ?? "—"}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card data-testid="allocation-suggestions">
          <CardHeader title="Allocation suggestions (advisory)" description="Where attention could go next. Nothing is allocated, spent or approved." />
          <CardBody>
            <ul className="divide-y divide-line text-sm">{p.suggestions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2"><Badge tone={SUGGESTION_TONE[s.suggestion]}>{human(s.suggestion)}</Badge><span className="text-ink">{s.title}</span><span className="text-xs text-ink-subtle">{s.reason}</span></li>))}</ul>
          </CardBody>
        </Card>
        {isAdmin ? <Card><CardHeader title="Strategic fit" description="A person's judgment (1–10). Leave empty for unknown." /><CardBody><StrategicFitForm action={setStrategicFitAction} subjects={subjects} /></CardBody></Card> : null}
      </div>
    </div>
  );
}
