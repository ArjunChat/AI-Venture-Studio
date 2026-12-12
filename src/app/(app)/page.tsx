import Link from "next/link";
import {
  ArrowUpRight, Bot, Briefcase, ClipboardCheck, Compass, FileSearch, Inbox, Lightbulb, Plus, Rocket, ShieldCheck, Sparkles, Wallet,
} from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { getOverview } from "@/lib/services/dashboard";
import { getDb } from "@/lib/db";
import { getIntegrationStatuses } from "@/lib/services/settings";
import { PIPELINE_STAGES, VENTURE_STATUSES, APPROVAL_TYPES, optionLabel, OPPORTUNITY_STAGES } from "@/lib/domain/constants";
import { can } from "@/lib/auth/permissions";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageHeader, Progress, StatCard } from "@/components/ui/misc";
import { RiskBadge, RunStatusBadge, StageBadge } from "@/components/status";
import { formatNumber, formatPct, formatUsd, timeAgo } from "@/lib/utils/format";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const ctx = await requireAuth();
  const o = await getOverview(ctx);
  const integrations = getIntegrationStatuses((await getDb()).kind);
  const stageCounts = new Map(o.opportunities.byStage.map((s) => [s.stage, s.count]));
  const maxStage = Math.max(1, ...PIPELINE_STAGES.map((s) => stageCounts.get(s) ?? 0));
  const ventureCounts = new Map(o.ventures.byStatus.map((s) => [s.status, s.count]));
  const budget = o.costs.budget;
  const isEmpty = o.opportunities.total === 0 && o.ventures.total === 0;

  return (
    <div>
      <PageHeader
        eyebrow={ctx.orgName}
        title="Command Center"
        description="Live view of the studio — every figure below is computed from records in this workspace. Nothing is estimated or simulated."
        actions={
          can(ctx.role, "opportunity.write") ? (
            <Button asChild variant="primary"><Link href="/opportunities/new"><Plus />Add opportunity</Link></Button>
          ) : null
        }
      />

      {isEmpty ? (
        <Card className="mb-6 border-gold/20 bg-gradient-to-br from-surface to-surface-2/60">
          <CardBody className="flex flex-col gap-4 py-6 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-gold-muted">Getting started</p>
              <p className="mt-1 font-display text-2xl text-ink">Your studio is empty — that is the honest starting point.</p>
              <p className="mt-1 max-w-2xl text-sm text-ink-muted">Capture an opportunity, attach evidence, score it, and submit it for approval. Metrics populate as real records are added.</p>
            </div>
            <Button asChild variant="gold"><Link href="/opportunities/new"><Lightbulb />Capture first opportunity</Link></Button>
          </CardBody>
        </Card>
      ) : null}

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Opportunities" value={formatNumber(o.opportunities.total)} hint={`${o.opportunities.archived} archived`} icon={<Compass />} href="/opportunities" />
        <StatCard label="Under research" value={formatNumber(o.opportunities.underResearch)} hint="Research & validation stages" icon={<FileSearch />} tone="blue" href="/opportunities?stage=initial_research" />
        <StatCard label="Scored, awaiting decision" value={formatNumber(o.opportunities.awaitingValidation + o.opportunities.awaitingApproval)} hint={`${o.opportunities.awaitingApproval} submitted for approval`} icon={<Inbox />} tone="violet" href="/scoring" />
        <StatCard label="Approved" value={formatNumber(o.opportunities.approved)} hint="Incl. venture creation" icon={<ShieldCheck />} tone="gold" href="/opportunities?stage=approved" />
        <StatCard label="Ventures in development" value={formatNumber(o.ventures.inDevelopment)} hint="Approved · building · testing" icon={<Rocket />} href="/ventures" />
        <StatCard label="Active ventures" value={formatNumber(o.ventures.active)} hint="Launched · growing · profitable" icon={<Briefcase />} tone="gold" href="/ventures" />
      </section>

      <section aria-label="Financial metrics" className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard
          label="Portfolio revenue (monthly)"
          value={o.ventures.reportedMonthlyRevenueUsd == null ? <span className="text-ink-subtle">Not reported</span> : formatUsd(o.ventures.reportedMonthlyRevenueUsd, { compact: true })}
          hint={o.ventures.revenueReportingCount ? `Self-reported by ${o.ventures.revenueReportingCount} venture(s)` : "No venture has reported revenue"}
          icon={<Wallet />}
          tone="gold"
        />
        <StatCard label="Operating spend (this month)" value={formatUsd(o.costs.monthSpendUsd)} hint="All recorded cost events" icon={<Wallet />} href="/finance" />
        <StatCard label="AI / model costs (this month)" value={formatUsd(o.costs.aiSpendUsd, { precise: true })} hint={`${o.agents.runsThisMonth} agent runs recorded`} icon={<Sparkles />} tone="violet" href="/finance" />
        <StatCard label="Pending approvals" value={formatNumber(o.approvals.pending)} hint={o.approvals.highRiskPending ? `${o.approvals.highRiskPending} high / critical risk` : "No high-risk items"} icon={<ClipboardCheck />} tone={o.approvals.pending ? "warning" : "default"} href="/approvals" />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Opportunity pipeline" description="Active opportunities by stage" action={<Link href="/opportunities" className="text-xs text-blue hover:underline">Open pipeline</Link>} />
          <CardBody className="space-y-2.5">
            {PIPELINE_STAGES.map((s) => {
              const n = stageCounts.get(s) ?? 0;
              return (
                <Link key={s} href={`/opportunities?stage=${s}`} className="grid grid-cols-[150px_1fr_40px] items-center gap-3 rounded-md px-1 py-0.5 hover:bg-surface-2/50">
                  <span className="truncate text-xs text-ink-muted">{optionLabel(OPPORTUNITY_STAGES, s)}</span>
                  <div className="h-6 rounded bg-surface-2/60">
                    <div className="h-full rounded bg-gradient-to-r from-blue/70 to-violet/70" style={{ width: n ? `${Math.max(4, (n / maxStage) * 100)}%` : "0%" }} />
                  </div>
                  <span className="tabular text-right text-sm text-ink">{n}</span>
                </Link>
              );
            })}
            <p className="pt-2 text-[11px] text-ink-subtle">Rejected: {o.opportunities.rejected} · Archived: {o.opportunities.archived}</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Budget" description="Current calendar month (UTC)" action={<Link href="/finance" className="text-xs text-blue hover:underline">Details</Link>} />
          <CardBody>
            {budget.monthlyBudgetUsd == null ? (
              <p className="text-sm text-ink-muted">No monthly budget configured.</p>
            ) : (
              <>
                <div className="flex items-baseline justify-between">
                  <span className="tabular text-2xl font-semibold text-ink">{formatUsd(budget.spentUsd)}</span>
                  <span className="text-xs text-ink-subtle">of {formatUsd(budget.monthlyBudgetUsd)}</span>
                </div>
                <Progress className="mt-3" value={budget.utilization ?? 0} tone={budget.state === "exceeded" ? "danger" : budget.state === "warning" ? "warning" : "gold"} />
                <div className="mt-3 flex justify-between text-xs text-ink-subtle">
                  <span>{formatPct(budget.utilization, 1)} used</span>
                  <span>{formatUsd(budget.remainingUsd)} remaining</span>
                </div>
                {budget.state !== "ok" ? <Badge tone={budget.state === "exceeded" ? "red" : "amber"} className="mt-3">{budget.state === "exceeded" ? "Budget exceeded" : "Alert threshold reached"}</Badge> : null}
              </>
            )}
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-xs font-medium text-ink-muted">Quick actions</p>
              <div className="grid grid-cols-2 gap-2">
                <Button asChild size="sm" variant="secondary"><Link href="/agents">Discover opportunity</Link></Button>
                <Button asChild size="sm" variant="secondary"><Link href="/opportunities/new">Add opportunity</Link></Button>
                <Button asChild size="sm" variant="secondary"><Link href="/research/new">Start research</Link></Button>
                <Button asChild size="sm" variant="secondary"><Link href="/approvals">Review approvals</Link></Button>
                <Button asChild size="sm" variant="secondary" className="col-span-2"><Link href="/ventures">View venture portfolio</Link></Button>
              </div>
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader title="Recent opportunities" action={<Link href="/opportunities?view=table" className="text-xs text-blue hover:underline">All</Link>} />
          <CardBody className="p-0">
            {o.recentOpportunities.length === 0 ? (
              <EmptyState className="m-4" icon={<Lightbulb />} title="No opportunities yet" />
            ) : (
              <ul className="divide-y divide-line">
                {o.recentOpportunities.map((r) => (
                  <li key={r.id}>
                    <Link href={`/opportunities/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{r.title}</span>
                        <span className="text-[11px] text-ink-subtle">Updated {timeAgo(r.updatedAt)}</span>
                      </span>
                      <StageBadge value={r.stage} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Pending approvals" action={<Link href="/approvals" className="text-xs text-blue hover:underline">Approval center</Link>} />
          <CardBody className="p-0">
            {o.pendingApprovals.length === 0 ? (
              <EmptyState className="m-4" icon={<ClipboardCheck />} title="Nothing awaiting a decision" />
            ) : (
              <ul className="divide-y divide-line">
                {o.pendingApprovals.map((a) => (
                  <li key={a.id}>
                    <Link href={`/approvals/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{a.title}</span>
                        <span className="text-[11px] text-ink-subtle">{optionLabel(APPROVAL_TYPES, a.approvalType)} · {timeAgo(a.createdAt)}</span>
                      </span>
                      <RiskBadge value={a.riskLevel} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Recent agent activity" description={`${o.agents.registered} registered · ${o.agents.implemented} implemented`} action={<Link href="/runs" className="text-xs text-blue hover:underline">History</Link>} />
          <CardBody className="p-0">
            {o.recentRuns.length === 0 ? (
              <EmptyState className="m-4" icon={<Bot />} title="No agent runs recorded" description="Agents are registered but not yet implemented. Dry runs validate configuration without calling a model." />
            ) : (
              <ul className="divide-y divide-line">
                {o.recentRuns.map((r) => (
                  <li key={r.id}>
                    <Link href={`/runs/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{r.agentName}</span>
                        <span className="text-[11px] text-ink-subtle">{r.mode === "dry_run" ? "Dry run" : "Live"} · {timeAgo(r.createdAt)}</span>
                      </span>
                      <RunStatusBadge value={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Venture portfolio" description={`${o.ventures.total} venture(s)`} action={<Link href="/ventures" className="text-xs text-blue hover:underline">Portfolio</Link>} />
          <CardBody>
            {o.ventures.total === 0 ? (
              <EmptyState icon={<Briefcase />} title="No ventures yet" description="Ventures are created from approved opportunities." />
            ) : (
              <div className="space-y-2">
                {VENTURE_STATUSES.filter((s) => ventureCounts.get(s.value)).map((s) => (
                  <div key={s.value} className="flex items-center justify-between text-sm">
                    <span className="text-ink-muted">{s.label}</span>
                    <span className="tabular text-ink">{ventureCounts.get(s.value)}</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Recent activity" action={<Link href="/audit" className="text-xs text-blue hover:underline">Audit log</Link>} />
          <CardBody className="p-0">
            <ul className="divide-y divide-line">
              {o.recentActivity.map((a) => (
                <li key={a.id} className="px-5 py-2.5">
                  <p className="line-clamp-2 text-xs text-ink-muted">{a.summary}</p>
                  <p className="mt-0.5 text-[11px] text-ink-subtle">{a.actorName ?? "System"} · {timeAgo(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="System health & integrations" description="Derived from server configuration" action={<Link href="/settings#integrations" className="text-xs text-blue hover:underline">Settings</Link>} />
          <CardBody className="space-y-2.5">
            {integrations.map((i) => (
              <div key={i.provider} className="flex items-center justify-between gap-3">
                <span className="text-sm text-ink-muted">{i.label}</span>
                <Badge tone={i.status === "connected" ? "green" : i.status === "configured" ? "blue" : i.status === "planned" ? "violet" : "slate"} dot>
                  {i.status === "not_configured" ? "Not configured" : i.status === "planned" ? "Planned" : i.status === "configured" ? "Configured" : "Connected"}
                </Badge>
              </div>
            ))}
            <p className="flex items-center gap-1 pt-1 text-[11px] text-ink-subtle"><ArrowUpRight className="size-3" />Evidence: {o.evidence.total} items, {o.evidence.verified} verified facts</p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
