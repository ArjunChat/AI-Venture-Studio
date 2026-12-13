import { Trash2, Wallet } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getFinanceSummary, listCostEvents, listModelPricing } from "@/lib/services/finance";
import { listAgents } from "@/lib/services/agents";
import { listVentures } from "@/lib/services/ventures";
import { COST_CATEGORIES, optionLabel } from "@/lib/domain/constants";
import { formatDate, formatDateTime, formatNumber, formatPct, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, Progress, StatCard } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionForm } from "@/components/forms/action-form";
import { CostEventForm, EmergencyStopForm, ExecutionPolicyForm, LimitForm, PricingForm } from "./finance-forms";
import { deleteLimitAction, deletePricingAction, emergencyStopAction, recordCostAction, saveAiPolicyAction, saveLimitAction, savePricingAction } from "./actions";
import { getAiUsageSummary } from "@/lib/services/ai-controls";

export const metadata = { title: "Finance & Cost Monitoring" };

function Breakdown({ title, rows, total, labeler = (k: string) => k }: { title: string; rows: { key: string; costUsd: number }[]; total: number; labeler?: (k: string) => string }) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="space-y-3">
        {rows.length === 0 ? <p className="text-sm text-ink-subtle">No spend recorded this month.</p> : rows.map((r) => (
          <div key={r.key}>
            <div className="mb-1 flex justify-between text-xs"><span className="text-ink-muted">{labeler(r.key)}</span><span className="tabular text-ink">{formatUsd(r.costUsd, { precise: true })}</span></div>
            <Progress value={total > 0 ? (r.costUsd / total) * 100 : 0} tone="violet" />
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

export default async function FinancePage() {
  const ctx = await requireAuth();
  const [summary, events, pricing, agents, ventures, ai] = await Promise.all([
    getFinanceSummary(ctx), listCostEvents(ctx, { limit: 100 }), listModelPricing(ctx), listAgents(ctx), listVentures(ctx), getAiUsageSummary(ctx),
  ]);
  const { budget } = summary;
  const canRecord = can(ctx.role, "cost.record");
  const canBudget = can(ctx.role, "budget.manage");
  const monthLabel = new Date(summary.monthStart).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const tone = budget.state === "exceeded" ? "danger" : budget.state === "warning" ? "warning" : "blue";

  return (
    <div>
      <PageHeader eyebrow="Governance" title="Finance & Cost Monitoring"
        description={`Recorded operating spend for ${monthLabel} (UTC). Figures include only cost events recorded in VentureOS — nothing is pulled from provider billing in Phase 1.`} />
      {summary.alerts.map((a) => <Callout key={a.message} tone={a.level === "exceeded" ? "danger" : "warning"} title={a.message} className="mb-3" />)}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Monthly budget" value={budget.monthlyBudgetUsd == null ? "Not set" : formatUsd(budget.monthlyBudgetUsd)} icon={<Wallet />} tone="gold" />
        <StatCard label="Spent this month" value={formatUsd(budget.spentUsd, { precise: budget.spentUsd < 10 })} hint={budget.utilization == null ? undefined : `${formatPct(budget.utilization, 1)} of budget`} />
        <StatCard label="Remaining" value={budget.remainingUsd == null ? "—" : formatUsd(budget.remainingUsd)} tone={budget.state === "exceeded" ? "warning" : "default"} />
        <StatCard label="AI / model spend" value={formatUsd(summary.aiSpendUsd, { precise: summary.aiSpendUsd < 10 })} hint={`All-time recorded: ${formatUsd(summary.allTimeSpendUsd)}`} tone="violet" />
      </div>
      {budget.monthlyBudgetUsd != null ? (
        <Card className="mb-5">
          <CardBody>
            <div className="mb-2 flex justify-between text-xs text-ink-subtle">
              <span>Budget utilization{budget.alertThresholdPct ? ` · alert at ${budget.alertThresholdPct}%` : ""}</span>
              <span className="tabular">{formatUsd(budget.spentUsd, { precise: true })} / {formatUsd(budget.monthlyBudgetUsd)}</span>
            </div>
            <Progress value={(budget.utilization ?? 0) * 100} tone={tone} />
          </CardBody>
        </Card>
      ) : null}

      <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_420px]" id="ai-controls">
        <Card>
          <CardHeader title="AI execution controls"
            description="Applied before every live model call. The web app never calls models itself; the agent runtime must pass this pre-flight check first." />
          <CardBody className="space-y-4">
            {ai.policy.emergencyStop ? (
              <Callout tone="danger" title="Emergency stop engaged — all live AI execution is blocked.">{ai.policy.emergencyStopReason ?? undefined}</Callout>
            ) : null}
            {ai.policy.paidMonthlyBudgetUsd === 0 ? (
              <Callout tone="info" title="Paid AI spending is not authorized ($0 budget).">Only zero-cost (dry-run or explicitly $0-priced) runs can pass pre-flight until an owner sets a paid budget.</Callout>
            ) : null}
            <div className="grid gap-3 text-sm sm:grid-cols-3">
              <div><p className="text-[11px] text-ink-subtle">Paid AI spend this month</p><p className="tabular text-ink">{formatUsd(ai.paidAiSpendThisMonthUsd, { precise: true })} / {formatUsd(ai.policy.paidMonthlyBudgetUsd)}</p></div>
              <div><p className="text-[11px] text-ink-subtle">Live runs today (UTC)</p><p className="tabular text-ink">{ai.liveRunsToday} / {ai.policy.dailyRunLimit}</p></div>
              <div><p className="text-[11px] text-ink-subtle">Blocked pre-flights today</p><p className="tabular text-ink">{ai.blockedPreflightsToday}</p></div>
            </div>
            {ai.policy.paidMonthlyBudgetUsd > 0 ? <Progress value={Math.min(100, (ai.paidAiSpendThisMonthUsd / ai.policy.paidMonthlyBudgetUsd) * 100)} tone="violet" /> : null}
            {canBudget ? (
              <ExecutionPolicyForm action={saveAiPolicyAction} isOwner={ctx.role === "owner"} initial={{
                paidMonthlyBudgetUsd: ai.policy.paidMonthlyBudgetUsd, requireApprovalForPaidCalls: ai.policy.requireApprovalForPaidCalls,
                approvalThresholdUsd: ai.policy.approvalThresholdUsd, dailyRunLimit: ai.policy.dailyRunLimit, maxTokensPerRun: ai.policy.maxTokensPerRun,
              }} />
            ) : (
              <p className="text-xs text-ink-subtle">Approval {ai.policy.requireApprovalForPaidCalls ? `required above ${formatUsd(ai.policy.approvalThresholdUsd, { precise: true })}` : "not required"} · max {formatNumber(ai.policy.maxTokensPerRun)} tokens per run.</p>
            )}
            <p className="text-[11px] text-ink-subtle">{ai.policy.isDefault ? "Using safe defaults (not yet saved)." : `Last changed ${ai.policy.updatedAt ? formatDateTime(ai.policy.updatedAt) : ""}${ai.policy.updatedByName ? ` by ${ai.policy.updatedByName}` : ""}.`}</p>
          </CardBody>
        </Card>
        {canBudget ? (
          <Card className="h-fit">
            <CardHeader title="Emergency stop" description="Blocks every live AI call in this workspace immediately. Admins can engage it; only an owner can release it." />
            <CardBody><EmergencyStopForm action={emergencyStopAction} engaged={ai.policy.emergencyStop} canRelease={ctx.role === "owner"} /></CardBody>
          </Card>
        ) : null}
      </div>

      <div className="mb-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <Breakdown title="By provider" rows={summary.byProvider} total={budget.spentUsd} />
        <Breakdown title="By category" rows={summary.byCategory} total={budget.spentUsd} labeler={(k) => optionLabel(COST_CATEGORIES, k)} />
        <Breakdown title="By agent" rows={summary.byAgent} total={budget.spentUsd} />
        <Breakdown title="By venture" rows={summary.byVenture} total={budget.spentUsd} />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_420px]">
        <Card className="overflow-hidden">
          <CardHeader title="Spending limits" description="Monthly limits by organization, provider or cost category." />
          {summary.limits.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No limits configured.</p></CardBody> : (
            <Table>
              <THead><TR><TH>Scope</TH><TH>Limit</TH><TH>Spent</TH><TH>Status</TH><TH /></TR></THead>
              <TBody>
                {summary.limits.map((l) => (
                  <TR key={l.id}>
                    <TD>{l.scope === "organization" ? "Organization" : `${l.scope === "provider" ? "Provider" : "Category"}: ${l.scope === "cost_category" ? optionLabel(COST_CATEGORIES, l.scopeValue) : l.scopeValue}`}{l.isHardLimit ? <Badge tone="red" className="ml-2">Hard</Badge> : null}</TD>
                    <TD className="tabular">{formatUsd(l.limitUsd)}<span className="ml-1 text-[11px] text-ink-subtle">alert {l.alertThresholdPct}%</span></TD>
                    <TD className="tabular">{formatUsd(l.spentUsd, { precise: true })}<span className="ml-1 text-[11px] text-ink-subtle">{formatPct(l.utilization)}</span></TD>
                    <TD><Badge tone={l.state === "exceeded" ? "red" : l.state === "warning" ? "amber" : "green"} dot>{l.state === "ok" ? "Within limit" : l.state === "warning" ? "Alert" : "Exceeded"}</Badge></TD>
                    <TD className="text-right">{canBudget ? (
                      <ActionForm action={deleteLimitAction.bind(null, l.id)} confirmMessage="Remove this spending limit?">
                        <button type="submit" className="rounded p-1 text-ink-subtle hover:text-danger" aria-label="Remove limit"><Trash2 className="size-3.5" /></button>
                      </ActionForm>
                    ) : null}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        {canBudget ? <Card className="h-fit"><CardHeader title="Set a spending limit" /><CardBody><LimitForm action={saveLimitAction} /></CardBody></Card> : null}
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-[1fr_420px]">
        <Card className="overflow-hidden">
          <CardHeader title="Cost events" description="Most recent 100. Estimates are labelled." />
          {events.length === 0 ? <EmptyState icon={<Wallet />} title="No costs recorded" description="Costs appear when recorded manually or reported by an agent runtime. Phase 1 dry runs cost $0." /> : (
            <Table>
              <THead><TR><TH>Date</TH><TH>Description</TH><TH className="hidden md:table-cell">Provider</TH><TH className="hidden lg:table-cell">Tokens</TH><TH className="text-right">Amount</TH></TR></THead>
              <TBody>
                {events.map((c) => (
                  <TR key={c.id}>
                    <TD className="whitespace-nowrap text-xs text-ink-subtle" title={formatDateTime(c.occurredAt)}>{formatDate(c.occurredAt)}</TD>
                    <TD>
                      <p className="text-ink">{c.description ?? optionLabel(COST_CATEGORIES, c.costCategory)}</p>
                      <p className="text-[11px] text-ink-subtle">{optionLabel(COST_CATEGORIES, c.costCategory)} · {c.source}{c.agentName ? ` · ${c.agentName}` : ""}{c.ventureName ? ` · ${c.ventureName}` : ""}</p>
                    </TD>
                    <TD className="hidden text-xs md:table-cell">{c.provider}{c.model ? ` / ${c.model}` : ""}</TD>
                    <TD className="hidden tabular text-xs text-ink-muted lg:table-cell">{c.inputTokens == null && c.outputTokens == null ? "—" : `${formatNumber(c.inputTokens ?? 0)} / ${formatNumber(c.outputTokens ?? 0)}`}</TD>
                    <TD className="text-right tabular">{formatUsd(c.costUsd, { precise: true })}{c.isEstimate ? <Badge tone="amber" className="ml-1.5">Est.</Badge> : null}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        {canRecord ? (
          <Card className="h-fit">
            <CardHeader title="Record a cost" description="For invoices and usage not reported automatically." />
            <CardBody><CostEventForm action={recordCostAction} agents={agents.map((a) => ({ id: a.id, name: a.name }))} ventures={ventures.map((v) => ({ id: v.id, name: v.name }))} /></CardBody>
          </Card>
        ) : null}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
        <Card className="overflow-hidden">
          <CardHeader title="Model pricing" description="Used to estimate run cost from token counts. Unpriced models are never guessed." />
          {pricing.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No pricing entered. Enter prices from your provider&apos;s official pricing page.</p></CardBody> : (
            <Table>
              <THead><TR><TH>Provider / model</TH><TH>Input / 1M</TH><TH>Output / 1M</TH><TH className="hidden md:table-cell">Effective</TH><TH /></TR></THead>
              <TBody>
                {pricing.map((p) => (
                  <TR key={p.id}>
                    <TD><p className="text-ink">{p.provider} / {p.model}</p>{p.sourceNote ? <p className="text-[11px] text-ink-subtle">{p.sourceNote}</p> : null}</TD>
                    <TD className="tabular">${p.inputUsdPerMillion}</TD>
                    <TD className="tabular">${p.outputUsdPerMillion}</TD>
                    <TD className="hidden text-xs text-ink-subtle md:table-cell">{formatDate(p.effectiveFrom)}</TD>
                    <TD className="text-right">{canBudget ? (
                      <ActionForm action={deletePricingAction.bind(null, p.id)} confirmMessage="Remove this pricing entry?">
                        <button type="submit" className="rounded p-1 text-ink-subtle hover:text-danger" aria-label="Remove pricing"><Trash2 className="size-3.5" /></button>
                      </ActionForm>
                    ) : null}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        {canBudget ? <Card className="h-fit"><CardHeader title="Add model pricing" /><CardBody><PricingForm action={savePricingAction} /></CardBody></Card> : null}
      </div>
    </div>
  );
}
