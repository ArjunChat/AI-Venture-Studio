import Link from "next/link";
import { Rocket } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { getExecutionPortfolio } from "@/lib/services/venture-execution";
import { formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { VentureStatusBadge } from "@/components/status";

export const metadata = { title: "Portfolio execution" };

const pct = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n * 100)}%`);
const range = (min: number | null, max: number | null) => (min == null && max == null ? null : min != null && max != null && min !== max ? `${formatUsd(min)}–${formatUsd(max)}` : formatUsd((min ?? max)!));

export default async function PortfolioExecutionPage() {
  const ctx = await requireAuth();
  const p = await getExecutionPortfolio(ctx);
  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/ventures" className="hover:text-ink">Venture Portfolio</Link> / Execution</div>
      <PageHeader eyebrow="Portfolio" title="Portfolio execution" description="Where each venture stands from blueprint to launch readiness: progress, blockers, approvals and budget requirements." />
      <Callout tone="warning" title="No capital is allocated here" className="mb-5">{p.caveat}</Callout>
      <div className="mb-5 grid gap-3 sm:grid-cols-4">
        <StatCard label="Active ventures" value={p.totals.ventures} />
        <StatCard label="With blockers" value={p.totals.blocked} tone={p.totals.blocked ? "warning" : "default"} />
        <StatCard label="Approvals required" value={p.totals.approvalsRequired} tone="violet" href="/approvals" />
        <StatCard label="Open tasks" value={p.totals.openTasks} tone="blue" />
      </div>
      <Card className="mb-5">
        <CardHeader title="Stages" />
        <CardBody className="flex flex-wrap gap-2">
          {p.byStage.map((s) => <Badge key={s.key} tone={s.count ? "blue" : "slate"}>{s.label}: {s.count}</Badge>)}
        </CardBody>
      </Card>
      {p.rows.length === 0 ? <Card><EmptyState icon={<Rocket />} title="No active ventures" description="Ventures appear here once created from an approved opportunity." /></Card> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-ink-subtle">
                  <th className="px-4 py-2 font-medium">Venture</th>
                  <th className="px-2 py-2 font-medium">Stage</th>
                  <th className="px-2 py-2 text-right font-medium">Blueprint</th>
                  <th className="px-2 py-2 text-right font-medium">Deliverables</th>
                  <th className="px-2 py-2 text-right font-medium">Tasks</th>
                  <th className="px-2 py-2 font-medium">Checks</th>
                  <th className="px-2 py-2 text-right font-medium">Launch</th>
                  <th className="px-2 py-2 text-right font-medium">GTM</th>
                  <th className="px-2 py-2 text-right font-medium">Budget requirement</th>
                  <th className="px-4 py-2 font-medium">Blockers / next step</th>
                </tr>
              </thead>
              <tbody>
                {p.rows.map((r) => {
                  const build = range(r.budget.buildUsdMin, r.budget.buildUsdMax);
                  return (
                    <tr key={r.ventureId} className="border-b border-line align-top last:border-0" data-testid={`exec-row-${r.ventureId}`}>
                      <td className="px-4 py-2.5">
                        <Link href={`/ventures/${r.ventureId}?tab=build`} className="font-medium text-ink hover:text-blue">{r.ventureName}</Link>
                        <div className="mt-1"><VentureStatusBadge value={r.ventureStatus} /></div>
                      </td>
                      <td className="px-2 py-2.5"><Badge tone={r.stage === "launch_ready" || r.stage === "launched" ? "green" : "blue"}>{r.stage.replace(/_/g, " ")}</Badge></td>
                      <td className="px-2 py-2.5 text-right tabular">{r.blueprint ? `v${r.blueprint.version} · ${pct(r.blueprint.completeness)}` : "—"}</td>
                      <td className="px-2 py-2.5 text-right tabular">{r.deliverables.total ? `${r.deliverables.accepted}/${r.deliverables.total} accepted` : "—"}</td>
                      <td className="px-2 py-2.5 text-right tabular">{r.tasks.total ? `${r.tasks.done}/${r.tasks.total}` : "—"}</td>
                      <td className="px-2 py-2.5">{r.lastCheck ? <Badge tone={r.lastCheck.status === "failed" ? "red" : r.lastCheck.status === "passed" ? "green" : "amber"}>{r.lastCheck.status.replace(/_/g, " ")}</Badge> : "—"}</td>
                      <td className="px-2 py-2.5 text-right tabular">{r.launch ? `${pct(r.launch.score)}${r.launch.launchReady ? " · ready" : ""}` : "—"}</td>
                      <td className="px-2 py-2.5 text-right tabular">{pct(r.gtmReadiness)}</td>
                      <td className="px-2 py-2.5 text-right text-xs">
                        {build ? <div>Build est. {build}</div> : null}
                        {r.budget.peakCashNeedUsd != null ? <div>Peak cash need {formatUsd(r.budget.peakCashNeedUsd)} <span className="text-ink-subtle">(projection)</span></div> : null}
                        {!build && r.budget.peakCashNeedUsd == null ? <span className="text-ink-subtle">Not estimated</span> : null}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {r.blockers.length ? <ul className="list-disc space-y-0.5 pl-4 text-warning">{r.blockers.map((b) => <li key={b}>{b}</li>)}</ul> : null}
                        {r.approvalsRequired ? <div className="text-violet">{r.approvalsRequired} approval(s) required</div> : null}
                        <div className="text-ink-muted">Next: {r.nextStep}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
