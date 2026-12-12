import type { AuthContext } from "@/lib/auth/types";
import { notFound } from "@/lib/errors";
import { COST_CATEGORIES } from "@/lib/domain/constants";
import { costEventSchema, modelPricingSchema, spendingLimitSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, monthStartUtc, one, parse, type Queryable } from "./base";

export interface SpendingLimit {
  id: string;
  scope: "organization" | "provider" | "cost_category";
  scopeValue: string | null;
  limitUsd: number;
  alertThresholdPct: number;
  isHardLimit: boolean;
  spentUsd: number;
  utilization: number;
  state: "ok" | "warning" | "exceeded";
}

export interface BudgetStatus {
  monthlyBudgetUsd: number | null;
  spentUsd: number;
  remainingUsd: number | null;
  utilization: number | null;
  alertThresholdPct: number | null;
  state: "ok" | "warning" | "exceeded" | "no_budget";
  hardLimitReached: boolean;
}

/** Estimate cost from the org's pricing table. Returns null when the model is unpriced (never guessed). */
export async function estimateCost(tx: Queryable, orgId: string, provider: string, model: string, inputTokens: number, outputTokens: number): Promise<number | null> {
  const p = await one<{ i: number; o: number }>(
    tx,
    `select input_usd_per_million::float8 as i, output_usd_per_million::float8 as o from public.model_pricing
      where organization_id = $1 and lower(provider) = lower($2) and lower(model) = lower($3) and effective_from <= current_date
      order by effective_from desc limit 1`,
    [orgId, provider, model],
  );
  if (!p) return null;
  return Math.round(((inputTokens * p.i + outputTokens * p.o) / 1_000_000) * 1e6) / 1e6;
}

function limitState(spent: number, limit: number, thresholdPct: number): "ok" | "warning" | "exceeded" {
  if (spent >= limit) return "exceeded";
  if (spent >= (limit * thresholdPct) / 100) return "warning";
  return "ok";
}

async function fetchLimits(tx: Queryable, orgId: string): Promise<SpendingLimit[]> {
  const since = monthStartUtc();
  const rows = await tx.query<Omit<SpendingLimit, "utilization" | "state">>(
    `select l.id, l.scope, l.scope_value as "scopeValue", l.limit_usd::float8 as "limitUsd", l.alert_threshold_pct as "alertThresholdPct",
            l.is_hard_limit as "isHardLimit",
            coalesce((select sum(c.cost_usd)::float8 from public.cost_events c
                       where c.organization_id = l.organization_id and c.occurred_at >= $2
                         and (l.scope = 'organization'
                              or (l.scope = 'provider' and lower(c.provider) = lower(l.scope_value))
                              or (l.scope = 'cost_category' and c.cost_category = l.scope_value))), 0) as "spentUsd"
       from public.spending_limits l where l.organization_id = $1
      order by case l.scope when 'organization' then 0 else 1 end, l.scope_value`,
    [orgId, since],
  );
  return rows.map((r) => ({ ...r, utilization: r.limitUsd > 0 ? r.spentUsd / r.limitUsd : 0, state: limitState(r.spentUsd, r.limitUsd, r.alertThresholdPct) }));
}

export async function getBudgetStatus(tx: Queryable, orgId: string): Promise<BudgetStatus> {
  const limits = await fetchLimits(tx, orgId);
  const org = limits.find((l) => l.scope === "organization");
  const spent = (await one<{ s: number }>(tx, `select coalesce(sum(cost_usd), 0)::float8 as s from public.cost_events where organization_id = $1 and occurred_at >= $2`, [orgId, monthStartUtc()]))!.s;
  const hardLimitReached = limits.some((l) => l.isHardLimit && l.state === "exceeded");
  if (!org) return { monthlyBudgetUsd: null, spentUsd: spent, remainingUsd: null, utilization: null, alertThresholdPct: null, state: "no_budget", hardLimitReached };
  return {
    monthlyBudgetUsd: org.limitUsd,
    spentUsd: spent,
    remainingUsd: org.limitUsd - spent,
    utilization: spent / org.limitUsd,
    alertThresholdPct: org.alertThresholdPct,
    state: limitState(spent, org.limitUsd, org.alertThresholdPct),
    hardLimitReached,
  };
}

export interface CostEvent {
  id: string;
  occurredAt: Date;
  costCategory: string;
  provider: string;
  model: string | null;
  usageType: string;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: number;
  isEstimate: boolean;
  source: string;
  description: string | null;
  agentName: string | null;
  agentRunId: string | null;
  ventureName: string | null;
  opportunityTitle: string | null;
}

export async function listCostEvents(
  ctx: AuthContext,
  f: { limit?: number; ventureId?: string; agentRunId?: string; category?: string } = {},
): Promise<CostEvent[]> {
  authorize(ctx, "workspace.read");
  const uuidOrNull = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
  const category = f.category && COST_CATEGORIES.some((c) => c.value === f.category) ? f.category : null;
  return asUser(ctx, (tx) =>
    tx.query<CostEvent>(
      `select c.id, c.occurred_at as "occurredAt", c.cost_category as "costCategory", c.provider, c.model, c.usage_type as "usageType",
              c.input_tokens as "inputTokens", c.output_tokens as "outputTokens", c.cost_usd::float8 as "costUsd", c.is_estimate as "isEstimate",
              c.source, c.description, a.name as "agentName", c.agent_run_id as "agentRunId", v.name as "ventureName", o.title as "opportunityTitle"
         from public.cost_events c
         left join public.agents a on a.id = c.agent_id
         left join public.ventures v on v.id = c.venture_id
         left join public.opportunities o on o.id = c.opportunity_id
        where c.organization_id = $1
          and ($3::uuid is null or c.venture_id = $3) and ($4::uuid is null or c.agent_run_id = $4) and ($5::text is null or c.cost_category = $5)
        order by c.occurred_at desc limit $2`,
      [ctx.orgId, Math.min(Math.max(f.limit ?? 200, 1), 1000), uuidOrNull(f.ventureId), uuidOrNull(f.agentRunId), category],
    ),
  );
}

export interface FinanceSummary {
  monthStart: Date;
  budget: BudgetStatus;
  limits: SpendingLimit[];
  aiSpendUsd: number;
  byProvider: { key: string; costUsd: number; events: number; inputTokens: number; outputTokens: number }[];
  byCategory: { key: string; costUsd: number }[];
  byAgent: { key: string; costUsd: number }[];
  byVenture: { key: string; costUsd: number }[];
  daily: { day: string; costUsd: number }[];
  alerts: { level: "warning" | "exceeded"; message: string }[];
  allTimeSpendUsd: number;
}

export async function getFinanceSummary(ctx: AuthContext): Promise<FinanceSummary> {
  authorize(ctx, "workspace.read");
  const since = monthStartUtc();
  return asUser(ctx, async (tx) => {
    const budget = await getBudgetStatus(tx, ctx.orgId);
    const limits = await fetchLimits(tx, ctx.orgId);
    const group = (expr: string, join = "") =>
      tx.query<{ key: string; costUsd: number }>(
        `select ${expr} as key, sum(c.cost_usd)::float8 as "costUsd" from public.cost_events c ${join}
          where c.organization_id = $1 and c.occurred_at >= $2 group by 1 order by 2 desc`,
        [ctx.orgId, since],
      );
    const byProvider = await tx.query<FinanceSummary["byProvider"][number]>(
      `select c.provider as key, sum(c.cost_usd)::float8 as "costUsd", count(*)::int as events,
              coalesce(sum(c.input_tokens), 0)::int as "inputTokens", coalesce(sum(c.output_tokens), 0)::int as "outputTokens"
         from public.cost_events c where c.organization_id = $1 and c.occurred_at >= $2 group by 1 order by 2 desc`,
      [ctx.orgId, since],
    );
    const byCategory = await group("c.cost_category");
    const byAgent = await group("a.name", "join public.agents a on a.id = c.agent_id");
    const byVenture = await group("v.name", "join public.ventures v on v.id = c.venture_id");
    const daily = await tx.query<{ day: string; costUsd: number }>(
      `select to_char(date_trunc('day', c.occurred_at at time zone 'UTC'), 'YYYY-MM-DD') as day, sum(c.cost_usd)::float8 as "costUsd"
         from public.cost_events c where c.organization_id = $1 and c.occurred_at >= $2 group by 1 order by 1`,
      [ctx.orgId, since],
    );
    const allTime = (await one<{ s: number }>(tx, `select coalesce(sum(cost_usd), 0)::float8 as s from public.cost_events where organization_id = $1`, [ctx.orgId]))!.s;
    const alerts: FinanceSummary["alerts"] = [];
    for (const l of limits) {
      if (l.state === "ok") continue;
      const label = l.scope === "organization" ? "Monthly organization budget" : `${l.scope === "provider" ? "Provider" : "Category"} limit (${l.scopeValue})`;
      alerts.push({
        level: l.state,
        message: l.state === "exceeded"
          ? `${label} exceeded: $${l.spentUsd.toFixed(2)} of $${l.limitUsd.toFixed(2)}${l.isHardLimit ? " — live agent execution is blocked" : ""}.`
          : `${label} at ${Math.round(l.utilization * 100)}% (alert threshold ${l.alertThresholdPct}%).`,
      });
    }
    return {
      monthStart: since,
      budget,
      limits,
      aiSpendUsd: byCategory.find((c) => c.key === "ai_model")?.costUsd ?? 0,
      byProvider,
      byCategory,
      byAgent,
      byVenture,
      daily,
      alerts,
      allTimeSpendUsd: allTime,
    };
  });
}

export async function recordCostEvent(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "cost.record");
  const d = parse(costEventSchema, input);
  return asUser(ctx, async (tx) => {
    const before = await getBudgetStatus(tx, ctx.orgId);
    const row = await one<{ id: string }>(
      tx,
      `insert into public.cost_events (organization_id, occurred_at, cost_category, provider, model, usage_type, input_tokens, output_tokens,
         cost_usd, is_estimate, source, description, agent_id, venture_id, opportunity_id, created_by)
       values ($1, coalesce($2::timestamptz, now()), $3,$4,$5,$6,$7,$8,$9,$10,'manual',$11,$12,$13,$14,$15) returning id`,
      [ctx.orgId, d.occurredAt, d.costCategory, d.provider, d.model, d.usageType, d.inputTokens, d.outputTokens, d.costUsd, d.isEstimate,
        d.description, d.agentId, d.ventureId, d.opportunityId, ctx.userId],
    );
    await audit(tx, ctx, {
      action: "cost.recorded", entityType: "cost_event", entityId: row!.id,
      summary: `Recorded ${d.isEstimate ? "estimated " : ""}cost $${d.costUsd.toFixed(2)} (${d.provider}${d.model ? ` / ${d.model}` : ""})`,
      metadata: { costCategory: d.costCategory, costUsd: d.costUsd },
    });
    const after = await getBudgetStatus(tx, ctx.orgId);
    if (after.state !== before.state && (after.state === "warning" || after.state === "exceeded")) {
      await audit(tx, ctx, {
        action: "budget.threshold_crossed", entityType: "spending_limit", actorType: "system",
        summary: `Monthly budget ${after.state === "exceeded" ? "exceeded" : "alert threshold reached"}: $${after.spentUsd.toFixed(2)} of $${after.monthlyBudgetUsd?.toFixed(2)}`,
        metadata: { state: after.state },
      });
    }
    return row!;
  });
}

export async function saveSpendingLimit(ctx: AuthContext, input: unknown) {
  authorize(ctx, "budget.manage");
  const d = parse(spendingLimitSchema, input);
  await asUser(ctx, async (tx) => {
    const existing = await one<{ id: string; limit_usd: string; is_hard_limit: boolean; alert_threshold_pct: number }>(
      tx,
      `select id, limit_usd, is_hard_limit, alert_threshold_pct from public.spending_limits where organization_id = $1 and scope = $2 and coalesce(scope_value, '') = coalesce($3, '') and period = 'monthly'`,
      [ctx.orgId, d.scope, d.scopeValue],
    );
    if (existing) {
      await tx.query(`update public.spending_limits set limit_usd = $2, alert_threshold_pct = $3, is_hard_limit = $4 where id = $1`, [existing.id, d.limitUsd, d.alertThresholdPct, d.isHardLimit]);
    } else {
      await tx.query(
        `insert into public.spending_limits (organization_id, scope, scope_value, limit_usd, alert_threshold_pct, is_hard_limit, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
        [ctx.orgId, d.scope, d.scopeValue, d.limitUsd, d.alertThresholdPct, d.isHardLimit, ctx.userId],
      );
    }
    await audit(tx, ctx, {
      action: "budget.limit_saved", entityType: "spending_limit",
      summary: `Set ${d.scope === "organization" ? "monthly organization budget" : `${d.scope} limit for ${d.scopeValue}`} to $${d.limitUsd.toFixed(2)} (alert ${d.alertThresholdPct}%, ${d.isHardLimit ? "hard" : "soft"})`,
      changes: existing ? { limitUsd: { from: Number(existing.limit_usd), to: d.limitUsd }, isHardLimit: { from: existing.is_hard_limit, to: d.isHardLimit } } : null,
    });
  });
}

export async function deleteSpendingLimit(ctx: AuthContext, id: string) {
  authorize(ctx, "budget.manage");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ scope: string; scope_value: string | null }>(`delete from public.spending_limits where id = $1 and organization_id = $2 returning scope, scope_value`, [id, ctx.orgId]);
    if (!rows.length) throw notFound("Spending limit");
    await audit(tx, ctx, { action: "budget.limit_removed", entityType: "spending_limit", entityId: id, summary: `Removed ${rows[0].scope} limit${rows[0].scope_value ? ` (${rows[0].scope_value})` : ""}` });
  });
}

export interface ModelPrice {
  id: string;
  provider: string;
  model: string;
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
  sourceNote: string | null;
  effectiveFrom: string;
}

export async function listModelPricing(ctx: AuthContext): Promise<ModelPrice[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<ModelPrice>(
      `select id, provider, model, input_usd_per_million::float8 as "inputUsdPerMillion", output_usd_per_million::float8 as "outputUsdPerMillion",
              source_note as "sourceNote", to_char(effective_from, 'YYYY-MM-DD') as "effectiveFrom"
         from public.model_pricing where organization_id = $1 order by provider, model, effective_from desc`,
      [ctx.orgId],
    ),
  );
}

export async function saveModelPricing(ctx: AuthContext, input: unknown) {
  authorize(ctx, "budget.manage");
  const d = parse(modelPricingSchema, input);
  await asUser(ctx, async (tx) => {
    await tx.query(
      `insert into public.model_pricing (organization_id, provider, model, input_usd_per_million, output_usd_per_million, source_note, effective_from, created_by)
       values ($1,$2,$3,$4,$5,$6, coalesce($7::date, current_date), $8)
       on conflict (organization_id, provider, model, effective_from) do update
         set input_usd_per_million = excluded.input_usd_per_million, output_usd_per_million = excluded.output_usd_per_million, source_note = excluded.source_note`,
      [ctx.orgId, d.provider, d.model, d.inputUsdPerMillion, d.outputUsdPerMillion, d.sourceNote, d.effectiveFrom, ctx.userId],
    );
    await audit(tx, ctx, { action: "pricing.saved", entityType: "model_pricing", summary: `Set pricing for ${d.provider}/${d.model}: $${d.inputUsdPerMillion} in / $${d.outputUsdPerMillion} out per 1M tokens` });
  });
}

export async function deleteModelPricing(ctx: AuthContext, id: string) {
  authorize(ctx, "budget.manage");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ provider: string; model: string }>(`delete from public.model_pricing where id = $1 and organization_id = $2 returning provider, model`, [id, ctx.orgId]);
    if (!rows.length) throw notFound("Pricing entry");
    await audit(tx, ctx, { action: "pricing.removed", entityType: "model_pricing", entityId: id, summary: `Removed pricing for ${rows[0].provider}/${rows[0].model}` });
  });
}
