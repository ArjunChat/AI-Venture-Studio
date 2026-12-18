/**
 * Records pre-execution enforcement decisions.
 *
 * Used by BOTH execution paths (an in-request pipeline run and the background
 * worker) right before a job does any work. Gathers the facts from the
 * database — the actor's CURRENT role, organization boundaries, the AI
 * execution policy, running-job and sandbox-run counts, approval state — runs
 * the pure enforce() rules, and appends the decision to execution_decisions
 * and audit_logs in the same transaction.
 */
import type { Role } from "@/lib/domain/constants";
import { DEFAULT_EXECUTION_LIMITS, enforce, type EnforcementDecision, type ExecutionAction } from "@/lib/execution/enforcement";
import { liveProviderConfigured } from "@/lib/execution/model-providers";
import type { ProviderAvailability } from "@/lib/execution/sandbox/providers";
import type { ExecutorKind } from "@/lib/venture/orchestration";
import { one, type Queryable } from "./base";

export interface DecisionRequest {
  orgId: string;
  /** Exactly one of ventureId / researchRunId / agentMissionId: the boundary the job belongs to. */
  ventureId: string | null;
  researchRunId?: string | null;
  agentMissionId?: string | null;
  jobId: string;
  action: ExecutionAction;
  executor: ExecutorKind;
  actorUserId: string | null;
  requiresApproval: boolean;
  approvalId: string | null;
  /** "request" or "worker:<id>". */
  decidedBy: string;
  sandbox?: ProviderAvailability;
}

export async function currentRole(tx: Queryable, orgId: string, userId: string | null): Promise<Role | null> {
  if (!userId) return null;
  const r = await one<{ role: Role }>(tx, `select role from public.user_roles where organization_id = $1 and user_id = $2`, [orgId, userId]);
  return r?.role ?? null;
}

export async function decideExecution(tx: Queryable, req: DecisionRequest): Promise<EnforcementDecision & { decisionId: string }> {
  const role = await currentRole(tx, req.orgId, req.actorUserId);
  const venture = req.ventureId
    ? await one<{ organizationId: string }>(tx, `select organization_id as "organizationId" from public.ventures where id = $1`, [req.ventureId])
    : req.researchRunId
      ? await one<{ organizationId: string }>(tx, `select organization_id as "organizationId" from public.research_runs where id = $1`, [req.researchRunId])
      : req.agentMissionId
        ? await one<{ organizationId: string }>(tx, `select organization_id as "organizationId" from public.agent_missions where id = $1`, [req.agentMissionId])
        : null;
  const policy = await one<{ emergencyStop: boolean; paid: string }>(tx,
    `select emergency_stop as "emergencyStop", paid_monthly_budget_usd::text as paid from public.ai_execution_policies where organization_id = $1`, [req.orgId]);
  const counts = await one<{ running: number; sandboxToday: number }>(tx,
    `select (select count(*)::int from public.agent_jobs where organization_id = $1 and state = 'running' and id <> $2) as running,
            (select count(*)::int from public.build_runs where organization_id = $1 and status not in ('queued', 'cancelled') and created_at >= date_trunc('day', now())) as "sandboxToday"`,
    [req.orgId, req.jobId]);
  const approval = req.approvalId && req.ventureId
    ? await one<{ status: string }>(tx, `select status from public.approvals where id = $1 and organization_id = $2 and venture_id = $3`, [req.approvalId, req.orgId, req.ventureId])
    : null;

  const decision = enforce({
    action: req.action,
    executor: req.executor,
    actorRole: role,
    jobOrgId: req.orgId,
    ventureOrgId: venture?.organizationId ?? null,
    actorOrgId: role ? req.orgId : null,
    budget: { emergencyStop: policy?.emergencyStop ?? false, paidMonthlyBudgetUsd: Number(policy?.paid ?? 0), liveProviderConfigured: liveProviderConfigured() },
    limits: {
      runningInOrg: counts?.running ?? 0, maxRunningPerOrg: DEFAULT_EXECUTION_LIMITS.maxRunningPerOrg,
      sandboxRunsToday: Math.max(0, (counts?.sandboxToday ?? 0) - (req.action === "sandbox_build" ? 1 : 0)), maxSandboxRunsPerDay: DEFAULT_EXECUTION_LIMITS.maxSandboxRunsPerDay,
    },
    approval: { required: req.requiresApproval, approved: approval?.status === "approved" },
    sandbox: req.sandbox ? { available: req.sandbox.available, provider: req.sandbox.provider, reason: req.sandbox.reason } : undefined,
  });

  const row = await one<{ id: string }>(tx,
    `insert into public.execution_decisions (organization_id, venture_id, job_id, action, allowed, retryable, checks, reason, actor_id, decided_by)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10) returning id`,
    [req.orgId, req.ventureId, req.jobId, req.action, decision.allowed, decision.retryable, JSON.stringify(decision.checks), decision.reason.slice(0, 4000), req.actorUserId, req.decidedBy]);
  await tx.query(
    `insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata)
     values ($1, $2, $3, $4, 'agent_job', $5, $6, $7::jsonb)`,
    [req.orgId, req.actorUserId, req.decidedBy === "request" ? "user" : "system", decision.allowed ? "execution.allowed" : "execution.refused", req.jobId,
      `${decision.allowed ? "Allowed" : "Refused"} ${req.action.replace(/_/g, " ")}: ${decision.reason}`.slice(0, 1000),
      JSON.stringify({ decisionId: row!.id, decidedBy: req.decidedBy, checks: decision.checks.map((c) => ({ key: c.key, ok: c.ok })) })]);
  return { ...decision, decisionId: row!.id };
}
