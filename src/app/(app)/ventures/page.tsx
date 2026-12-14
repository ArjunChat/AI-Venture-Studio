import Link from "next/link";
import { Briefcase, Plus, Rocket, TrendingUp } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listVentures, monthlyProfit } from "@/lib/services/ventures";
import { PRODUCT_STAGES, VENTURE_ACTIVE_STATUSES, VENTURE_DEVELOPMENT_STATUSES, VENTURE_STATUSES, optionLabel } from "@/lib/domain/constants";
import { formatDate, formatNumber, formatUsd } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, StatCard, TabNav } from "@/components/ui/misc";
import { VentureStatusBadge } from "@/components/status";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Venture Portfolio" };

function Metric({ label, value }: { label: string; value: number | null; }) {
  return (
    <div>
      <p className="text-[11px] text-ink-subtle">{label}</p>
      {value == null ? <p className="text-xs text-ink-subtle">Not reported</p> : <p className={cn("tabular text-sm font-medium", value < 0 ? "text-danger" : "text-ink")}>{formatUsd(value)}</p>}
    </div>
  );
}

export default async function VenturesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const all = await listVentures(ctx);
  const status = VENTURE_STATUSES.some((s) => s.value === sp.status) ? sp.status! : "all";
  const items = status === "all" ? all : all.filter((v) => v.status === status);
  const inDev = all.filter((v) => (VENTURE_DEVELOPMENT_STATUSES as string[]).includes(v.status)).length;
  const live = all.filter((v) => (VENTURE_ACTIVE_STATUSES as string[]).includes(v.status)).length;
  const reported = all.filter((v) => v.monthlyRevenueUsd != null);
  const revenue = reported.reduce((s, v) => s + (v.monthlyRevenueUsd ?? 0), 0);

  return (
    <div>
      <PageHeader
        eyebrow="Portfolio"
        title="Venture Portfolio"
        description="Ventures created from approved opportunities. Financial metrics are manually reported and shown only when entered."
        actions={<div className="flex flex-wrap gap-2"><Button asChild variant="secondary"><Link href="/ventures/execution"><Rocket />Execution view</Link></Button><Button asChild variant="secondary"><Link href="/ventures/growth"><TrendingUp />Growth view</Link></Button>{can(ctx.role, "venture.write") ? <Button asChild><Link href="/ventures/new"><Plus />New venture</Link></Button> : null}</div>}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Ventures" value={all.length} icon={<Briefcase />} />
        <StatCard label="In development" value={inDev} hint="Approved · Building · Testing" tone="blue" />
        <StatCard label="Launched or later" value={live} tone="violet" />
        <StatCard label="Reported monthly revenue" value={reported.length ? formatUsd(revenue) : "Not reported"} hint={reported.length ? `${reported.length} of ${all.length} ventures reporting` : "No venture has reported revenue"} tone="gold" />
      </div>
      <TabNav active={status} tabs={[{ key: "all", label: "All", href: "/ventures", count: all.length }, ...VENTURE_STATUSES.map((s) => ({ key: s.value, label: s.label, href: `/ventures?status=${s.value}`, count: all.filter((v) => v.status === s.value).length }))]} />
      {items.length === 0 ? (
        <Card><EmptyState icon={<Briefcase />} title={all.length ? "No ventures with this status" : "No ventures yet"} description="Ventures are created after an opportunity is approved by a human decision-maker." /></Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((v) => (
            <Link key={v.id} href={`/ventures/${v.id}`} className="group rounded-[var(--radius-card)] border border-line bg-surface/70 p-5 transition-colors hover:border-line-strong">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink group-hover:text-blue">{v.name}</p>
                  <p className="text-xs text-ink-subtle">{v.industry ?? "Industry not set"} · {optionLabel(PRODUCT_STAGES, v.productStage)}</p>
                </div>
                <VentureStatusBadge value={v.status} />
              </div>
              {v.description ? <p className="mt-3 line-clamp-2 text-sm text-ink-muted">{v.description}</p> : null}
              <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
                <Metric label="Revenue / mo" value={v.monthlyRevenueUsd} />
                <Metric label="Op. cost / mo" value={v.monthlyOperatingCostUsd} />
                <Metric label="Profit / mo" value={monthlyProfit(v)} />
              </div>
              <div className="mt-3 flex flex-wrap gap-x-4 text-[11px] text-ink-subtle">
                <span>Customers: {v.customerCount == null ? "not reported" : formatNumber(v.customerCount)}</span>
                {v.metricsAsOf ? <span>as of {formatDate(v.metricsAsOf)}</span> : null}
                <span>Tracked AI/tool cost this month: {formatUsd(v.trackedCostThisMonthUsd)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
