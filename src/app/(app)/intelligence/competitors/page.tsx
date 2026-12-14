import Link from "next/link";
import { Swords } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listCompetitorProfiles } from "@/lib/services/market-intel";
import { timeAgo } from "@/lib/utils/format";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { saveCompetitorAction } from "../actions";
import { CompetitorForm } from "../forms";
import { IntelTabs } from "../ui";

export const metadata = { title: "Competitor intelligence" };
export const dynamic = "force-dynamic";

export default async function CompetitorsPage() {
  const ctx = await requireAuth();
  const rows = await listCompetitorProfiles(ctx);
  const canWrite = can(ctx.role, "research.write");
  return (
    <div>
      <PageHeader eyebrow="Intelligence engine" title="Competitor intelligence"
        description="One profile per competitor, linked to many opportunities and ventures. Observed facts (with sources) are kept separate from your team's analysis." />
      <IntelTabs active="competitors" />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card data-testid="competitor-list">
          <CardHeader title={`Competitors (${rows.length})`} />
          <CardBody>
            {rows.length === 0 ? <EmptyState icon={<Swords />} title="No competitors yet" description="Add one, or let a research run record the ones its sources mention." /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-ink-subtle"><th className="py-2 pr-2 font-medium">Name</th><th className="px-2 py-2 text-right font-medium">Opportunities</th><th className="px-2 py-2 text-right font-medium">Ventures</th><th className="px-2 py-2 text-right font-medium">Observed / analysis</th><th className="px-2 py-2 font-medium">Last researched</th></tr></thead>
                  <tbody>{rows.map((r) => (
                    <tr key={r.id} className="border-b border-line last:border-0">
                      <td className="py-2 pr-2"><Link href={`/intelligence/competitors/${r.id}`} className="font-medium text-ink hover:text-blue">{r.name}</Link>{r.positioning ? <span className="block text-xs text-ink-subtle">{r.positioning.slice(0, 100)}</span> : null}</td>
                      <td className="px-2 py-2 text-right tabular">{r.opportunities}</td>
                      <td className="px-2 py-2 text-right tabular">{r.ventures}</td>
                      <td className="px-2 py-2 text-right tabular">{r.observed} / {r.analysis}</td>
                      <td className="px-2 py-2 text-xs text-ink-muted">{r.lastResearchedAt ? timeAgo(r.lastResearchedAt) : "never"}</td>
                    </tr>))}</tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
        {canWrite ? (
          <Card><CardHeader title="Add competitor" /><CardBody><CompetitorForm action={saveCompetitorAction.bind(null, null)} profile={null} /></CardBody></Card>
        ) : null}
      </div>
    </div>
  );
}
