import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { aiOverview, listEvaluations, listInvocations, routingPreview } from "@/lib/services/ai-intelligence";
import { TASK_TYPES } from "@/lib/ai/types";
import { formatNumber, formatUsd, timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, KeyValue, PageHeader, StatCard } from "@/components/ui/misc";
import { MessageActionButton } from "../ventures/[id]/gtm-forms";
import { deleteLimitAction, deleteModelAction, saveLimitAction, saveModelAction, saveRuleAction } from "./actions";
import { LimitForm, ModelForm, RuleForm } from "./forms";
import { CostCell, InvocationStatus } from "./ui";

export const metadata = { title: "AI Intelligence" };

export default async function AiPage() {
  const ctx = await requireAuth();
  const [ov, recent, pending, previews] = await Promise.all([
    aiOverview(ctx), listInvocations(ctx, { limit: 10 }), listEvaluations(ctx, { status: "pending_review", limit: 10 }),
    Promise.all(TASK_TYPES.map((t) => routingPreview(ctx, t))),
  ]);
  const admin = can(ctx.role, "settings.manage");
  const budgetAdmin = can(ctx.role, "budget.manage");
  const configured = ov.providers.filter((p) => p.configured).length;
  const options = ov.catalog.map((m) => ({ id: m.id, label: m.label }));

  return (
    <div>
      <PageHeader eyebrow="Agent Operations" title="AI Intelligence"
        description="Providers, model routing, every model call with its tokens and costs, quality checks and the human review of model-backed results."
        actions={<Link href="/ai/invocations" className="inline-flex items-center rounded-lg border border-line px-3 py-1.5 text-sm text-ink hover:border-line-strong">All AI calls</Link>} />

      {ov.policy.emergencyStop ? (
        <Callout tone="danger" title="AI emergency stop is engaged: every model call is refused." className="mb-3">
          {ov.policy.emergencyStopReason ?? null} <Link href="/finance#ai-controls" className="underline">AI execution controls</Link>
        </Callout>
      ) : null}
      <div data-testid="ai-budget">
        <Callout tone={ov.policy.paidMonthlyBudgetUsd === 0 ? "info" : "warning"} title={`Paid AI budget: ${formatUsd(ov.policy.paidMonthlyBudgetUsd)} per month`} className="mb-5">
          {ov.policy.paidMonthlyBudgetUsd === 0
            ? "No paid model call can run. Only models priced at $0 (for example a local model) can be routed, and only for agents an admin has enabled without per-run approval. "
            : "Paid calls run only within this budget, the usage limits below and every pre-flight check. "}
          Every attempt, including each retry, passes the same checks. Missions that are refused fall back to rule-based reasoning and say so.{" "}
          <Link href="/finance#ai-controls" className="underline">Budget and emergency stop</Link>
        </Callout>
      </div>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Providers configured" value={`${configured} / ${ov.providers.length}`} hint="Keys stay on the server" />
        <StatCard label="Model calls (30 days)" value={formatNumber(ov.usage.calls)} hint={`${ov.usage.refused} refused · ${ov.usage.failed + ov.usage.invalid} failed`} />
        <StatCard label="AI cost (30 days)" value={ov.usage.costUsd == null ? "Unknown" : formatUsd(ov.usage.costUsd, { precise: true })} hint={ov.usage.unknownCost ? `${ov.usage.unknownCost} call(s) with unknown cost` : `${formatNumber(ov.usage.tokens)} tokens`} tone={ov.usage.unknownCost ? "warning" : "default"} />
        <StatCard label="Awaiting human review" value={ov.pendingReviews} tone={ov.pendingReviews ? "gold" : "default"} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Pending human reviews" />
            {pending.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No model-backed result is waiting. AI never certifies its own work: each one waits here for a person.</p></CardBody> : (
              <ul className="divide-y divide-line" data-testid="pending-reviews">
                {pending.map((e) => (
                  <li key={e.id}>
                    <Link href={`/ai/invocations/${e.invocationId}`} className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                      <div className="min-w-0">
                        <p className="text-sm text-ink">{e.objective ?? "Model analysis"}</p>
                        <p className="mt-0.5 text-xs text-ink-subtle">{e.agentKey?.replace(/_/g, " ") ?? "system"} · {e.modelName} · {timeAgo(e.createdAt)}</p>
                      </div>
                      <Badge tone={e.verdict === "pass" ? "green" : e.verdict === "warn" ? "amber" : "red"}>quality {e.verdict}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader title="Recent model calls" />
            {recent.length === 0 ? <CardBody><EmptyState title="No model call yet" description="Missions are rule-based unless started with model reasoning and allowed by the budget." /></CardBody> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="recent-invocations">
                  <thead><tr className="text-left text-xs text-ink-subtle"><th className="px-5 py-2">Call</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Tokens</th><th className="px-3 py-2">Cost</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {recent.map((i) => (
                      <tr key={i.id}>
                        <td className="px-5 py-2"><Link href={`/ai/invocations/${i.id}`} className="underline">{i.purpose}</Link><p className="text-xs text-ink-subtle">{i.taskType} · {i.modelName ?? "no model"} · attempt {i.attempt}</p></td>
                        <td className="px-3 py-2"><InvocationStatus status={i.status} /></td>
                        <td className="px-3 py-2 text-xs text-ink-muted">{i.inputTokens != null ? `${i.inputTokens} in / ${i.outputTokens ?? "?"} out` : `~${i.inputTokensEstimate ?? 0} est.`}</td>
                        <td className="px-3 py-2"><CostCell row={i} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Routing" />
            <CardBody className="space-y-4">
              <p className="text-sm text-ink-muted">The router picks the cheapest capable model for each task: small models for simple work, capable ones for synthesis and strategy. Model names live in the catalog, never in code.</p>
              {previews.map((p) => (
                <details key={p.task} className="rounded-lg border border-line p-3" data-testid={`route-${p.task}`}>
                  <summary className="cursor-pointer text-sm text-ink">
                    <span className="font-medium">{p.task.replace(/_/g, " ")}</span>{" → "}
                    {p.candidates[0] ? <span>{p.candidates[0].label}{p.candidates.length > 1 ? ` (then ${p.candidates.slice(1, 3).map((c) => c.label).join(", ")})` : ""}</span> : <span className="text-warning">no eligible model</span>}
                  </summary>
                  <div className="mt-3 space-y-2 text-xs text-ink-muted">
                    <p>{p.why}</p>
                    {p.rejected.length ? <ul className="list-disc pl-5">{p.rejected.map((r) => <li key={r.id}>{r.label}: {r.reasons.join("; ")}</li>)}</ul> : null}
                    {admin ? <RuleForm action={saveRuleAction} task={p.task} models={options} rule={p.rule} /> : null}
                  </div>
                </details>
              ))}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader title="Providers" />
            <ul className="divide-y divide-line" data-testid="ai-providers">
              {ov.providers.map((p) => (
                <li key={p.kind} className="flex items-start justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="text-sm text-ink">{p.label}</p>
                    <p className="text-xs text-ink-subtle">{p.endpoint ?? "no endpoint set"}{p.health ? ` · ${p.health.recentSuccesses} ok / ${p.health.recentFailures} failed (15 min)` : ""}</p>
                  </div>
                  <Badge tone={p.configured ? "green" : "neutral"} dot>{p.configured ? "credentials set" : "not configured"}</Badge>
                </li>
              ))}
            </ul>
            <CardBody><p className="text-xs text-ink-subtle">Credentials are read from the server environment only and are never shown, stored or sent to the browser. Setting one does not authorize spending.</p></CardBody>
          </Card>

          <Card>
            <CardHeader title="Model catalog" />
            {ov.catalog.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No model in the catalog. Every model call is refused until an admin adds one.</p></CardBody> : (
              <ul className="divide-y divide-line" data-testid="ai-catalog">
                {ov.catalog.map((m) => (
                  <li key={m.id} className="space-y-1 px-5 py-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm text-ink">{m.label} <span className="text-xs text-ink-subtle">· {m.provider} · {m.tier}{m.isLocal ? " · local" : ""}</span></p>
                      <Badge tone={m.enabled ? "green" : "neutral"}>{m.enabled ? "enabled" : "disabled"}</Badge>
                    </div>
                    <p className="font-mono text-xs text-ink-subtle">{m.modelName}</p>
                    <p className="text-xs text-ink-muted">{m.pricing ? `${formatUsd(m.pricing.inputUsdPerMillion)} in / ${formatUsd(m.pricing.outputUsdPerMillion)} out per million tokens` : "Price unknown: refused until priced in Finance"}</p>
                    {admin ? <MessageActionButton action={deleteModelAction.bind(null, m.id)} label="Remove" pendingLabel="Removing…" /> : null}
                  </li>
                ))}
              </ul>
            )}
            {admin ? <CardBody className="border-t border-line"><ModelForm action={saveModelAction.bind(null, null)} /></CardBody> : null}
          </Card>

          <Card>
            <CardHeader title="Usage limits" />
            <CardBody className="space-y-3">
              {ov.limits.length === 0 ? <p className="text-sm text-ink-subtle">No usage limit beyond the budget and the daily run limit ({ov.policy.dailyRunLimit} per day).</p> : (
                <ul className="space-y-2 text-sm" data-testid="ai-limits">
                  {ov.limits.map((l) => (
                    <li key={l.id} className="flex items-start justify-between gap-2">
                      <span className="text-ink-muted">{l.scope}{l.scopeId ? ` ${l.scopeId.slice(0, 8)}` : ""} · {l.period}: {[l.maxCalls != null ? `${l.maxCalls} calls` : null, l.maxTokens != null ? `${formatNumber(l.maxTokens)} tokens` : null, l.maxCostUsd != null ? formatUsd(l.maxCostUsd) : null].filter(Boolean).join(", ")}</span>
                      {budgetAdmin ? <MessageActionButton action={deleteLimitAction.bind(null, l.id)} label="Remove" pendingLabel="Removing…" /> : null}
                    </li>
                  ))}
                </ul>
              )}
              {budgetAdmin ? <LimitForm action={saveLimitAction} /> : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Discovery connectors (Stage C)" />
            <ul className="divide-y divide-line text-sm" data-testid="ai-connectors">
              {ov.connectors.map((c) => (
                <li key={c.id} className="px-5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-ink">{c.label}</span>
                    <Badge tone={c.status === "operational" ? (c.kind === "simulated" ? "amber" : "green") : c.status === "limited" ? "blue" : "neutral"}>{c.status.replace(/_/g, " ")}</Badge>
                  </div>
                  <p className="text-xs text-ink-subtle">{c.statusReason}</p>
                </li>
              ))}
            </ul>
            <CardBody><p className="text-xs text-ink-subtle">Operational connectors run on a schedule in the background worker; configure them in the <Link href="/discovery" className="text-blue">Discovery Command Center</Link>. Web search (paid) is not implemented; keyed and terms-restricted sources are not scheduled.</p></CardBody>
          </Card>

          <Card>
            <CardHeader title="Execution labels" />
            <CardBody>
              <dl className="grid gap-3 text-sm">
                {Object.entries(ov.labels).map(([k, l]) => <KeyValue key={k} label={l.label}><span className="text-ink-muted">{l.description}</span></KeyValue>)}
              </dl>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
