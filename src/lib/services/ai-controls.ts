import type { AuthContext } from "@/lib/auth/types";
import { getProviders } from "@/lib/agents/providers";
import type { ModelProviderId } from "@/lib/domain/constants";
import { DEFAULT_EXECUTION_POLICY, preflight, type ExecutionPolicy, type Limit, type PreflightAgent, type PreflightResult } from "@/lib/domain/execution-policy";
import { forbidden, notFound } from "@/lib/errors";
import { emergencyStopSchema, executionPolicySchema, preflightRequestSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, monthStartUtc, one, parse, type Queryable } from "./base";

// ---------------------------------------------------------------------------
// Policy
// ---------------------------------------------------------------------------
export interface StoredExecutionPolicy extends ExecutionPolicy {
  isDefault: boolean;
  updatedAt: Date | null;
  updatedByName: string | null;
}

export async function readPolicy(tx: Queryable, orgId: string): Promise<StoredExecutionPolicy> {
  const row = await one<ExecutionPolicy & { updatedAt: Date; updatedByName: string | null }>(
    tx,
    `select p.emergency_stop as "emergencyStop", p.emergency_stop_reason as "emergencyStopReason",
            p.paid_monthly_budget_usd::float8 as "paidMonthlyBudgetUsd", p.require_approval_for_paid_calls as "requireApprovalForPaidCalls",
            p.approval_threshold_usd::float8 as "approvalThresholdUsd", p.daily_run_limit as "dailyRunLimit",
            p.max_tokens_per_run as "maxTokensPerRun", p.updated_at as "updatedAt", coalesce(u.full_name, u.email) as "updatedByName"
       from public.ai_execution_policies p left join public.users u on u.id = p.updated_by
      where p.organization_id = $1`,
    [orgId],
  );
  if (!row) return { ...DEFAULT_EXECUTION_POLICY, isDefault: true, updatedAt: null, updatedByName: null };
  return { ...row, isDefault: false };
}

export async function getExecutionPolicy(ctx: AuthContext): Promise<StoredExecutionPolicy> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => readPolicy(tx, ctx.orgId));
}

/**
 * Plain UPDATE when a row exists, INSERT otherwise. (INSERT … ON CONFLICT
 * would fire the insert guard against the $0 defaults rather than the stored
 * row, wrongly treating an unchanged budget as "raised".)
 */
async function upsertPolicy(tx: Queryable, ctx: AuthContext, next: ExecutionPolicy, exists: boolean) {
  const params = [ctx.orgId, next.emergencyStop, next.emergencyStopReason, next.paidMonthlyBudgetUsd, next.requireApprovalForPaidCalls,
    next.approvalThresholdUsd, next.dailyRunLimit, next.maxTokensPerRun];
  if (exists) {
    await tx.query(
      `update public.ai_execution_policies set emergency_stop = $2, emergency_stop_reason = $3, paid_monthly_budget_usd = $4,
          require_approval_for_paid_calls = $5, approval_threshold_usd = $6, daily_run_limit = $7, max_tokens_per_run = $8
        where organization_id = $1`,
      params,
    );
  } else {
    await tx.query(
      `insert into public.ai_execution_policies (organization_id, emergency_stop, emergency_stop_reason, paid_monthly_budget_usd,
          require_approval_for_paid_calls, approval_threshold_usd, daily_run_limit, max_tokens_per_run)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      params,
    );
  }
}

const POLICY_FIELDS: (keyof ExecutionPolicy)[] = [
  "paidMonthlyBudgetUsd", "requireApprovalForPaidCalls", "approvalThresholdUsd", "dailyRunLimit", "maxTokensPerRun",
];

/**
 * Admins may tighten limits; only owners may loosen them (raise budgets or
 * caps, relax approval). Enforced again by a database trigger.
 */
export async function saveExecutionPolicy(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "budget.manage");
  const d = parse(executionPolicySchema, input);
  await asUser(ctx, async (tx) => {
    const before = await readPolicy(tx, ctx.orgId);
    const next: ExecutionPolicy = { ...before, ...d };
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of POLICY_FIELDS) if (before[k] !== next[k]) changes[k] = { from: before[k], to: next[k] };
    if (!Object.keys(changes).length && !before.isDefault) return;
    await upsertPolicy(tx, ctx, next, !before.isDefault);
    await audit(tx, ctx, {
      action: "ai.policy_updated", entityType: "ai_policy", entityId: ctx.orgId, changes,
      summary: `Updated AI execution policy (${Object.keys(changes).join(", ") || "saved defaults"})`,
    });
  });
}

/** Engage (admin+) or release (owner) the emergency stop for all live AI execution. */
export async function setEmergencyStop(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "budget.manage");
  const d = parse(emergencyStopSchema, input);
  if (!d.engaged && ctx.role !== "owner") throw forbidden("Only an owner can release the emergency stop.");
  await asUser(ctx, async (tx) => {
    const before = await readPolicy(tx, ctx.orgId);
    if (before.emergencyStop === d.engaged) return;
    await upsertPolicy(tx, ctx, { ...before, emergencyStop: d.engaged, emergencyStopReason: d.engaged ? d.reason : null }, !before.isDefault);
    await audit(tx, ctx, {
      action: d.engaged ? "ai.emergency_stop_engaged" : "ai.emergency_stop_released", entityType: "ai_policy", entityId: ctx.orgId,
      summary: d.engaged ? `Engaged AI emergency stop${d.reason ? `: ${d.reason}` : ""}` : "Released AI emergency stop",
    });
  });
}

// ---------------------------------------------------------------------------
// Pre-flight
// ---------------------------------------------------------------------------
interface AgentRow extends PreflightAgent {
  id: string;
  key: string;
}

async function findAgent(tx: Queryable, orgId: string, ref: string): Promise<AgentRow | null> {
  const byId = uuid.safeParse(ref).success;
  return one<AgentRow>(
    tx,
    `select id, key, name, enabled, implementation_status as "implementationStatus", provider, model,
            max_output_tokens as "maxOutputTokens", max_runs_per_day as "maxRunsPerDay", max_tokens_per_run as "maxTokensPerRun",
            monthly_budget_usd::float8 as "monthlyBudgetUsd", requires_approval as "requiresApproval"
       from public.agents where organization_id = $1 and ${byId ? "id = $2::uuid" : "key = $2"}`,
    [orgId, ref],
  );
}

/** Gathers usage, limits and pricing, then applies the pure pre-flight rules. */
export async function evaluatePreflight(
  tx: Queryable,
  orgId: string,
  agent: AgentRow,
  request: { inputTokens: number; maxOutputTokens?: number | null; runId?: string | null },
): Promise<PreflightResult> {
  const since = monthStartUtc();
  const dayStart = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const policy = await readPolicy(tx, orgId);
  const pricing = agent.provider && agent.model
    ? await one<{ inputUsdPerMillion: number; outputUsdPerMillion: number }>(
        tx,
        `select input_usd_per_million::float8 as "inputUsdPerMillion", output_usd_per_million::float8 as "outputUsdPerMillion"
           from public.model_pricing where organization_id = $1 and lower(provider) = lower($2) and lower(model) = lower($3)
            and effective_from <= current_date order by effective_from desc limit 1`,
        [orgId, agent.provider, agent.model],
      )
    : null;
  const u = (await one<{
    orgRuns: number; agentRuns: number; paid: number; agentSpend: number; providerSpend: number; orgSpend: number;
  }>(
    tx,
    `select
       (select count(*)::int from public.agent_runs where organization_id = $1 and mode = 'live' and created_at >= $3) as "orgRuns",
       (select count(*)::int from public.agent_runs where organization_id = $1 and agent_id = $2 and mode = 'live' and created_at >= $3) as "agentRuns",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and cost_category = 'ai_model' and occurred_at >= $4) as paid,
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and agent_id = $2 and occurred_at >= $4) as "agentSpend",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and lower(provider) = lower(coalesce($5, '')) and occurred_at >= $4) as "providerSpend",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and occurred_at >= $4) as "orgSpend"`,
    [orgId, agent.id, dayStart, since, agent.provider],
  ))!;
  const limitRows = await tx.query<{ scope: string; scopeValue: string | null; limitUsd: number; isHardLimit: boolean }>(
    `select scope, scope_value as "scopeValue", limit_usd::float8 as "limitUsd", is_hard_limit as "isHardLimit" from public.spending_limits where organization_id = $1`,
    [orgId],
  );
  const pick = (f: (l: (typeof limitRows)[number]) => boolean): Limit | null => {
    const l = limitRows.find(f);
    return l ? { limitUsd: l.limitUsd, isHardLimit: l.isHardLimit } : null;
  };
  const approvedForRun = request.runId
    ? !!(await one(tx, `select 1 from public.approvals where organization_id = $1 and agent_run_id = $2 and status = 'approved'`, [orgId, request.runId]))
    : false;
  return preflight({
    policy,
    agent,
    providerConfigured: agent.provider ? getProviders()[agent.provider as ModelProviderId]?.isConfigured() ?? false : false,
    pricing,
    request,
    usage: {
      orgLiveRunsToday: u.orgRuns, agentLiveRunsToday: u.agentRuns, paidAiSpendThisMonthUsd: u.paid,
      agentSpendThisMonthUsd: u.agentSpend, providerSpendThisMonthUsd: u.providerSpend, orgSpendThisMonthUsd: u.orgSpend,
    },
    limits: {
      organization: pick((l) => l.scope === "organization"),
      provider: pick((l) => l.scope === "provider" && l.scopeValue?.toLowerCase() === agent.provider?.toLowerCase()),
      aiModelCategory: pick((l) => l.scope === "cost_category" && l.scopeValue === "ai_model"),
    },
    approvedForRun,
  });
}

/**
 * Pre-flight check for a live call (used by the UI and by the agent runtime
 * before every model call). Every decision is written to the audit log.
 */
export async function preflightAgentRun(ctx: AuthContext, agentRef: string, input: unknown): Promise<PreflightResult & { agentId: string; agentKey: string }> {
  authorize(ctx, "agent.run");
  const req = parse(preflightRequestSchema, input);
  return asUser(ctx, async (tx) => {
    const agent = await findAgent(tx, ctx.orgId, agentRef);
    if (!agent) throw notFound("Agent");
    const result = await evaluatePreflight(tx, ctx.orgId, agent, req);
    await audit(tx, ctx, {
      action: `ai.preflight_${result.decision}`, entityType: "agent", entityId: agent.id,
      summary: `Pre-flight for ${agent.name}: ${result.decision.replace("_", " ")}${result.estimate.costUsd != null ? ` (est. $${result.estimate.costUsd.toFixed(4)})` : " (cost unknown)"}`,
      metadata: { estimate: result.estimate, blockers: result.blockers, runId: req.runId ?? null },
    });
    return { ...result, agentId: agent.id, agentKey: agent.key };
  });
}

export async function findAgentForPreflight(tx: Queryable, orgId: string, ref: string) {
  return findAgent(tx, orgId, ref);
}

/** Usage snapshot for the Finance page. */
export async function getAiUsageSummary(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const dayStart = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
    const policy = await readPolicy(tx, ctx.orgId);
    const r = (await one<{ paid: number; liveToday: number; blockedToday: number }>(
      tx,
      `select (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and cost_category = 'ai_model' and occurred_at >= $2) as paid,
              (select count(*)::int from public.agent_runs where organization_id = $1 and mode = 'live' and created_at >= $3) as "liveToday",
              (select count(*)::int from public.audit_logs where organization_id = $1 and action = 'ai.preflight_blocked' and created_at >= $3) as "blockedToday"`,
      [ctx.orgId, monthStartUtc(), dayStart],
    ))!;
    return {
      policy,
      paidAiSpendThisMonthUsd: r.paid,
      paidAiRemainingUsd: Math.max(0, policy.paidMonthlyBudgetUsd - r.paid),
      liveRunsToday: r.liveToday,
      blockedPreflightsToday: r.blockedToday,
    };
  });
}

/**
 * Read-only pre-flight preview for the agent page (no audit entry): what a
 * live run with the current configuration would cost and whether it could go.
 */
export async function previewAgentPreflight(ctx: AuthContext, agentId: string, inputTokens = 1000): Promise<PreflightResult> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const agent = await findAgent(tx, ctx.orgId, agentId);
    if (!agent) throw notFound("Agent");
    return evaluatePreflight(tx, ctx.orgId, agent, { inputTokens });
  });
}
