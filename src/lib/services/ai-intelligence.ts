import "server-only";
/**
 * AI Intelligence — read models and admin configuration for the AI layer.
 *
 *   overview      providers (configured or not; never keys), catalog, routing
 *                 rules, usage limits, provider health, 30-day usage and
 *                 costs (unknown costs stay unknown), pending reviews,
 *                 discovery connector readiness
 *   invocations   the execution ledger (read-only; written by the gateway)
 *   evaluations   quality results; a PERSON accepts or rejects them. AI never
 *                 certifies its own work (also enforced by a DB trigger).
 *   config        catalog models, routing rules and usage limits (admin).
 *                 Configuring a model does not authorize spending: the paid
 *                 budget and every pre-flight check still apply per call.
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { providerConnections } from "@/lib/ai/providers";
import { routeModel, TASK_PROFILES } from "@/lib/ai/router";
import { MODEL_CAPABILITIES, MODEL_TIERS, PROVIDER_KINDS, TASK_TYPES, type TaskType } from "@/lib/ai/types";
import { EXECUTION_LABELS } from "@/lib/ai/labels";
import { CONNECTORS, DISCOVERY_JOBS, jobReadiness } from "@/lib/discovery/connectors";
import { loadCatalog, loadRule, providerHealth, DEFAULT_RULE } from "./ai-gateway";
import { readPolicy } from "./ai-controls";
import { asUser, audit, authorize, one, parse } from "./base";

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------
export async function aiOverview(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const [catalog, health, policy] = await Promise.all([loadCatalog(tx, ctx.orgId), providerHealth(tx, ctx.orgId), readPolicy(tx, ctx.orgId)]);
    const rules = await Promise.all(TASK_TYPES.map((t) => loadRule(tx, ctx.orgId, t)));
    const limits = await tx.query<{ id: string; scope: string; scopeId: string | null; period: string; maxCalls: number | null; maxTokens: number | null; maxCostUsd: number | null }>(
      `select id, scope, scope_id as "scopeId", period, max_calls as "maxCalls", max_tokens as "maxTokens", max_cost_usd::float8 as "maxCostUsd"
         from public.ai_usage_limits where organization_id = $1 order by scope, period`, [ctx.orgId]);
    const usage = (await tx.query<{ calls: number; succeeded: number; failed: number; refused: number; invalid: number; tokens: number; computedUsd: number; actualUsd: number; unknownCost: number; open: number }>(
      `select count(*) filter (where status <> 'refused')::int as calls,
              count(*) filter (where status = 'succeeded')::int as succeeded,
              count(*) filter (where status = 'failed')::int as failed,
              count(*) filter (where status = 'refused')::int as refused,
              count(*) filter (where status = 'invalid_output')::int as invalid,
              coalesce(sum(coalesce(input_tokens, 0) + coalesce(output_tokens, 0)), 0)::int as tokens,
              coalesce(sum(computed_cost_usd), 0)::float8 as "computedUsd",
              coalesce(sum(actual_cost_usd), 0)::float8 as "actualUsd",
              count(*) filter (where cost_status = 'unknown')::int as "unknownCost",
              count(*) filter (where status = 'reserved')::int as open
         from public.ai_invocations where organization_id = $1 and created_at >= now() - interval '30 days'`, [ctx.orgId]))[0];
    const pending = (await tx.query<{ n: number }>(`select count(*)::int as n from public.ai_evaluations where organization_id = $1 and verification_status = 'pending_review'`, [ctx.orgId]))[0].n;
    const byModel = await tx.query<{ provider: string; model: string; calls: number; failures: number; avgLatencyMs: number | null; computedUsd: number; unknownCost: number }>(
      `select provider, model_name as model, count(*)::int as calls,
              count(*) filter (where status in ('failed', 'invalid_output'))::int as failures,
              avg(latency_ms)::int as "avgLatencyMs", coalesce(sum(coalesce(actual_cost_usd, computed_cost_usd)), 0)::float8 as "computedUsd",
              count(*) filter (where cost_status = 'unknown')::int as "unknownCost"
         from public.ai_invocations where organization_id = $1 and status <> 'refused' and provider is not null and created_at >= now() - interval '30 days'
        group by provider, model_name order by calls desc limit 20`, [ctx.orgId]);
    return {
      providers: providerConnections().map((p) => ({ ...p, health: health.find((h) => h.kind === p.kind) ?? null })),
      catalog,
      rules,
      limits,
      policy: { emergencyStop: policy.emergencyStop, emergencyStopReason: policy.emergencyStopReason, paidMonthlyBudgetUsd: policy.paidMonthlyBudgetUsd, requireApprovalForPaidCalls: policy.requireApprovalForPaidCalls, dailyRunLimit: policy.dailyRunLimit },
      usage: { ...usage, costUsd: usage.unknownCost ? null : usage.actualUsd + usage.computedUsd },
      byModel,
      pendingReviews: pending,
      // Environment variable names stay in .env.example; the API says only what each is for and whether it is set.
      connectors: CONNECTORS.map(({ env, ...c }) => ({ ...c, env: env.map((e) => ({ purpose: e.purpose, required: e.required, configured: Boolean(process.env[e.name]?.trim()) })) })),
      discoveryJobs: DISCOVERY_JOBS.map((j) => ({ ...j, ...jobReadiness(j) })),
      labels: EXECUTION_LABELS,
    };
  });
}

/** What the router would do now for a task (no call is made). */
export async function routingPreview(ctx: AuthContext, task: string, inputTokens = 2000) {
  authorize(ctx, "workspace.read");
  const t = parse(z.enum(TASK_TYPES), task) as TaskType;
  return asUser(ctx, async (tx) => {
    const [catalog, health, rule] = await Promise.all([loadCatalog(tx, ctx.orgId), providerHealth(tx, ctx.orgId), loadRule(tx, ctx.orgId, t)]);
    const r = routeModel(catalog, { task: t, requiredCapabilities: [], estimatedInputTokens: inputTokens, maxOutputTokens: rule.maxOutputTokens, preferredModelId: rule.preferredModelId, fallbackModelIds: rule.fallbackModelIds }, health);
    return {
      task: t, why: TASK_PROFILES[t].why, rule,
      candidates: r.candidates.map((c) => ({ id: c.model.id, label: c.model.label, provider: c.model.provider, tier: c.model.tier, score: c.score, estimatedCostUsd: c.estimatedCostUsd, reasons: c.reasons })),
      rejected: r.rejected.map((x) => ({ id: x.model.id, label: x.model.label, provider: x.model.provider, reasons: x.reasons })),
    };
  });
}

// ---------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------
export interface InvocationRow {
  id: string; status: string; taskType: string; purpose: string; provider: string | null; modelName: string | null; servedModel: string | null;
  attempt: number; chainId: string; agentMissionId: string | null; agentKey: string | null; inputTokensEstimate: number | null; inputTokens: number | null; outputTokens: number | null;
  estimatedCostUsd: number | null; computedCostUsd: number | null; actualCostUsd: number | null; costStatus: string; latencyMs: number | null;
  errorKind: string | null; error: string | null; createdAt: Date; finishedAt: Date | null; evaluationId: string | null; verdict: string | null; verificationStatus: string | null;
}

const INVOCATION_COLS = `i.id, i.status, i.task_type as "taskType", i.purpose, i.provider, i.model_name as "modelName", i.served_model as "servedModel", i.attempt, i.chain_id as "chainId",
  i.agent_mission_id as "agentMissionId", i.agent_key as "agentKey", i.input_tokens_estimate as "inputTokensEstimate", i.input_tokens as "inputTokens", i.output_tokens as "outputTokens",
  i.estimated_cost_usd::float8 as "estimatedCostUsd", i.computed_cost_usd::float8 as "computedCostUsd", i.actual_cost_usd::float8 as "actualCostUsd", i.cost_status as "costStatus",
  i.latency_ms as "latencyMs", i.error_kind as "errorKind", i.error, i.created_at as "createdAt", i.finished_at as "finishedAt",
  e.id as "evaluationId", e.verdict, e.verification_status as "verificationStatus"`;

const listSchema = z.object({
  status: z.enum(["reserved", "succeeded", "failed", "refused", "invalid_output"]).optional().or(z.literal("")).transform((v) => v || null),
  missionId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function listInvocations(ctx: AuthContext, input: unknown = {}): Promise<InvocationRow[]> {
  authorize(ctx, "workspace.read");
  const f = parse(listSchema, input);
  return asUser(ctx, (tx) => tx.query<InvocationRow>(
    `select ${INVOCATION_COLS} from public.ai_invocations i left join public.ai_evaluations e on e.invocation_id = i.id
      where i.organization_id = $1 and ($2::text is null or i.status = $2) and ($3::uuid is null or i.agent_mission_id = $3)
      order by i.created_at desc, i.attempt desc limit $4`, [ctx.orgId, f.status, f.missionId, f.limit]));
}

export async function getInvocation(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const row = await one<InvocationRow & { preflight: Record<string, unknown>; routing: Record<string, unknown>; output: Record<string, unknown> | null; requestHash: string | null }>(tx,
      `select ${INVOCATION_COLS}, i.preflight, i.routing, i.output, i.request_hash as "requestHash"
         from public.ai_invocations i left join public.ai_evaluations e on e.invocation_id = i.id where i.organization_id = $1 and i.id = $2`, [ctx.orgId, id]);
    if (!row) throw notFound("AI invocation");
    const chain = await tx.query<InvocationRow>(
      `select ${INVOCATION_COLS} from public.ai_invocations i left join public.ai_evaluations e on e.invocation_id = i.id
        where i.organization_id = $1 and i.chain_id = $2 order by i.attempt`, [ctx.orgId, row.chainId]);
    const evaluation = row.evaluationId ? await getEvaluationRow(tx, ctx.orgId, row.evaluationId) : null;
    return { invocation: row, chain, evaluation };
  });
}

// ---------------------------------------------------------------------------
// Evaluations and human review
// ---------------------------------------------------------------------------
export interface EvaluationRow {
  id: string; invocationId: string; agentMissionId: string | null; agentKey: string | null; objective: string | null; verdict: string;
  dimensions: Record<string, { score: number; status: string; notes: string[] }>; grounding: Record<string, unknown>; verificationStatus: string;
  reviewedByName: string | null; reviewedAt: Date | null; reviewNote: string | null; createdAt: Date; modelName: string | null; provider: string | null;
}

const EVAL_SQL = `select e.id, e.invocation_id as "invocationId", e.agent_mission_id as "agentMissionId", m.agent_key as "agentKey", m.objective, e.verdict, e.dimensions, e.grounding,
    e.verification_status as "verificationStatus", coalesce(u.full_name, u.email) as "reviewedByName", e.reviewed_at as "reviewedAt", e.review_note as "reviewNote",
    e.created_at as "createdAt", i.model_name as "modelName", i.provider
  from public.ai_evaluations e
  join public.ai_invocations i on i.id = e.invocation_id
  left join public.agent_missions m on m.id = e.agent_mission_id
  left join public.users u on u.id = e.reviewed_by`;

async function getEvaluationRow(tx: Parameters<Parameters<typeof asUser>[1]>[0], orgId: string, id: string) {
  return one<EvaluationRow>(tx, `${EVAL_SQL} where e.organization_id = $1 and e.id = $2`, [orgId, id]);
}

export async function listEvaluations(ctx: AuthContext, input: unknown = {}): Promise<EvaluationRow[]> {
  authorize(ctx, "workspace.read");
  const f = parse(z.object({ status: z.enum(["pending_review", "accepted", "rejected"]).optional().or(z.literal("")).transform((v) => v || null), limit: z.coerce.number().int().min(1).max(200).default(50) }), input);
  return asUser(ctx, (tx) => tx.query<EvaluationRow>(
    `${EVAL_SQL} where e.organization_id = $1 and ($2::text is null or e.verification_status = $2) order by e.created_at desc limit $3`, [ctx.orgId, f.status, f.limit]));
}

const reviewSchema = z.object({
  decision: z.enum(["accepted", "rejected"]),
  note: z.string().trim().max(2000).optional().or(z.literal("")).transform((v) => v || null),
}).refine((d) => d.decision !== "rejected" || (d.note?.length ?? 0) >= 3, { message: "Say why the result is rejected", path: ["note"] });

/** A person (admin) accepts or rejects a model-backed result. Final; audited. */
export async function reviewEvaluation(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "approval.decide");
  parse(uuid, id);
  const d = parse(reviewSchema, input);
  await asUser(ctx, async (tx) => {
    const e = await one<{ status: string; missionId: string | null }>(tx, `select verification_status as status, agent_mission_id as "missionId" from public.ai_evaluations where organization_id = $1 and id = $2`, [ctx.orgId, id]);
    if (!e) throw notFound("AI evaluation");
    if (e.status !== "pending_review") throw validationError("This result has already been reviewed; review decisions are final.");
    await tx.query(
      `update public.ai_evaluations set verification_status = $3, reviewed_by = $4, reviewed_at = now(), review_note = $5 where organization_id = $1 and id = $2`,
      [ctx.orgId, id, d.decision, ctx.userId, d.note]);
    await audit(tx, ctx, {
      action: d.decision === "accepted" ? "ai.result_accepted" : "ai.result_rejected", entityType: "ai_evaluation", entityId: id,
      summary: `${d.decision === "accepted" ? "Accepted" : "Rejected"} a model-backed result${d.note ? `: ${d.note}` : ""}`, metadata: { missionId: e.missionId },
    });
  });
}

// ---------------------------------------------------------------------------
// Configuration (admin)
// ---------------------------------------------------------------------------
const checkbox = z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean());
const list = (v: unknown) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]).map(String);

const modelSchema = z.object({
  provider: z.enum(PROVIDER_KINDS),
  modelName: z.string().trim().min(1).max(120).regex(/^\S+$/, "No spaces"),
  label: z.string().trim().min(2).max(120),
  tier: z.enum(MODEL_TIERS),
  capabilities: z.preprocess(list, z.array(z.enum(MODEL_CAPABILITIES)).max(5)),
  contextWindow: z.coerce.number().int().min(1024).max(10_000_000),
  maxOutputTokens: z.coerce.number().int().min(64).max(1_000_000),
  latency: z.enum(["fast", "standard", "slow"]).default("standard"),
  isLocal: checkbox,
  enabled: checkbox,
  notes: z.string().trim().max(1000).optional().or(z.literal("")).transform((v) => v || null),
});

/** Add or update a catalog model. Price comes from Finance → model pricing; no price means the router refuses it. */
export async function saveModel(ctx: AuthContext, input: unknown, id?: string): Promise<{ id: string }> {
  authorize(ctx, "settings.manage");
  const d = parse(modelSchema, input);
  if (id) parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const caps = Array.from(new Set(d.capabilities.length ? d.capabilities : ["json_output"]));
    const params = [ctx.orgId, d.provider, d.modelName, d.label, d.tier, caps, d.contextWindow, d.maxOutputTokens, d.latency, d.isLocal, d.enabled, d.notes];
    const row = id
      ? await one<{ id: string }>(tx,
          `update public.ai_models set provider=$2, model_name=$3, label=$4, tier=$5, capabilities=$6, context_window=$7, max_output_tokens=$8, latency=$9, is_local=$10, enabled=$11, notes=$12, updated_at = now()
            where organization_id = $1 and id = $13 returning id`, [...params, id])
      : await one<{ id: string }>(tx,
          `insert into public.ai_models (organization_id, provider, model_name, label, tier, capabilities, context_window, max_output_tokens, latency, is_local, enabled, notes, created_by)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`, [...params, ctx.userId]);
    if (!row) throw notFound("Model");
    await audit(tx, ctx, { action: id ? "ai.model_updated" : "ai.model_added", entityType: "ai_model", entityId: row.id, summary: `${id ? "Updated" : "Added"} AI model ${d.label} (${d.provider}, ${d.enabled ? "enabled" : "disabled"})`, metadata: { provider: d.provider, model: d.modelName, tier: d.tier } });
    return row;
  });
}

export async function deleteModel(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const r = await one<{ label: string }>(tx, `delete from public.ai_models where organization_id = $1 and id = $2 returning label`, [ctx.orgId, id]);
    if (!r) throw notFound("Model");
    await audit(tx, ctx, { action: "ai.model_removed", entityType: "ai_model", entityId: id, summary: `Removed AI model ${r.label}` });
  });
}

const ruleSchema = z.object({
  taskType: z.enum(TASK_TYPES),
  preferredModelId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  fallbackModelIds: z.preprocess((v) => list(v).filter(Boolean), z.array(uuid).max(5)),
  maxAttempts: z.coerce.number().int().min(1).max(4).default(DEFAULT_RULE.maxAttempts),
  timeoutMs: z.coerce.number().int().min(1000).max(300_000).default(DEFAULT_RULE.timeoutMs),
  maxOutputTokens: z.coerce.number().int().min(64).max(32_000).default(DEFAULT_RULE.maxOutputTokens),
});

export async function saveRoutingRule(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  const d = parse(ruleSchema, input);
  await asUser(ctx, async (tx) => {
    const ids = [d.preferredModelId, ...d.fallbackModelIds].filter(Boolean) as string[];
    if (ids.length) {
      const found = await tx.query<{ id: string }>(`select id from public.ai_models where organization_id = $1 and id = any($2::uuid[])`, [ctx.orgId, ids]);
      if (found.length !== new Set(ids).size) throw validationError("Choose models from this workspace's catalog.");
    }
    await tx.query(
      `insert into public.ai_routing_rules (organization_id, task_type, preferred_model_id, fallback_model_ids, max_attempts, timeout_ms, max_output_tokens, created_by)
       values ($1,$2,$3,$4::uuid[],$5,$6,$7,$8)
       on conflict (organization_id, task_type) do update set preferred_model_id = excluded.preferred_model_id, fallback_model_ids = excluded.fallback_model_ids,
         max_attempts = excluded.max_attempts, timeout_ms = excluded.timeout_ms, max_output_tokens = excluded.max_output_tokens, updated_at = now()`,
      [ctx.orgId, d.taskType, d.preferredModelId, d.fallbackModelIds, d.maxAttempts, d.timeoutMs, d.maxOutputTokens, ctx.userId]);
    await audit(tx, ctx, { action: "ai.routing_rule_saved", entityType: "ai_routing_rule", entityId: null, summary: `Saved routing rule for ${d.taskType} (${d.maxAttempts} attempt(s), ${d.timeoutMs} ms timeout)`, metadata: d });
  });
}

const limitSchema = z.object({
  scope: z.enum(["organization", "venture", "agent", "mission"]),
  scopeId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  period: z.enum(["daily", "monthly", "total"]),
  maxCalls: z.coerce.number().int().min(0).optional().or(z.literal("")).transform((v) => (v === "" || v == null ? null : v)),
  maxTokens: z.coerce.number().int().min(0).optional().or(z.literal("")).transform((v) => (v === "" || v == null ? null : v)),
  maxCostUsd: z.coerce.number().min(0).max(1_000_000).optional().or(z.literal("")).transform((v) => (v === "" || v == null ? null : v)),
}).refine((d) => (d.scope === "organization") === !d.scopeId, { message: "Organization limits have no target; other scopes need one", path: ["scopeId"] })
  .refine((d) => d.maxCalls != null || d.maxTokens != null || d.maxCostUsd != null, { message: "Set at least one limit", path: ["maxCalls"] });

export async function saveUsageLimit(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "budget.manage");
  const d = parse(limitSchema, input);
  return asUser(ctx, async (tx) => {
    const existing = await one<{ id: string }>(tx,
      `select id from public.ai_usage_limits where organization_id = $1 and scope = $2 and scope_id is not distinct from $3::uuid and period = $4`, [ctx.orgId, d.scope, d.scopeId, d.period]);
    const row = existing
      ? await one<{ id: string }>(tx, `update public.ai_usage_limits set max_calls = $2, max_tokens = $3, max_cost_usd = $4, updated_at = now() where id = $1 returning id`, [existing.id, d.maxCalls, d.maxTokens, d.maxCostUsd])
      : await one<{ id: string }>(tx,
          `insert into public.ai_usage_limits (organization_id, scope, scope_id, period, max_calls, max_tokens, max_cost_usd, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
          [ctx.orgId, d.scope, d.scopeId, d.period, d.maxCalls, d.maxTokens, d.maxCostUsd, ctx.userId]);
    await audit(tx, ctx, { action: "ai.usage_limit_saved", entityType: "ai_usage_limit", entityId: row!.id, summary: `Set ${d.period} AI usage limit for ${d.scope}`, metadata: d });
    return row!;
  });
}

export async function deleteUsageLimit(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "budget.manage");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const r = await one<{ id: string }>(tx, `delete from public.ai_usage_limits where organization_id = $1 and id = $2 returning id`, [ctx.orgId, id]);
    if (!r) throw notFound("Usage limit");
    await audit(tx, ctx, { action: "ai.usage_limit_removed", entityType: "ai_usage_limit", entityId: id, summary: "Removed an AI usage limit" });
  });
}
