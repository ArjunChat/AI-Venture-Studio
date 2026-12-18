/**
 * Pre-execution enforcement (pure, deterministic).
 *
 * Before ANY job runs — in a worker or a request — the same checks are made
 * and the decision is recorded in the audit history:
 *   1. permissions: the person who queued the job still belongs to the
 *      organization with a role that allows it (roles are re-read, not cached);
 *   2. boundaries: the job, its venture and the actor are in one organization;
 *   3. budget: paid (live-model) execution is refused while the emergency stop
 *      is engaged, the paid budget is $0 or no provider is configured;
 *   4. limits: per-organization concurrency and daily sandbox-run caps;
 *   5. approval: a job that requires approval has an APPROVED one;
 *   6. sandbox: code execution needs an available, verified sandbox provider.
 */
import { can, type Permission } from "@/lib/auth/permissions";
import type { Role } from "@/lib/domain/constants";
import type { ExecutorKind } from "@/lib/venture/orchestration";

export type ExecutionAction = "pipeline_step" | "sandbox_build" | "research_step" | "agent_mission";

export interface EnforcementInput {
  action: ExecutionAction;
  executor: ExecutorKind;
  /** The current role of the person who queued the job, or null if no longer a member. */
  actorRole: Role | null;
  jobOrgId: string;
  ventureOrgId: string | null;
  actorOrgId: string | null;
  budget: { emergencyStop: boolean; paidMonthlyBudgetUsd: number; liveProviderConfigured: boolean };
  limits: { runningInOrg: number; maxRunningPerOrg: number; sandboxRunsToday: number; maxSandboxRunsPerDay: number };
  approval: { required: boolean; approved: boolean };
  sandbox?: { available: boolean; provider: string | null; reason: string };
}

export interface EnforcementCheck { key: "permissions" | "boundaries" | "budget" | "limits" | "approval" | "sandbox"; ok: boolean; detail: string }
export interface EnforcementDecision { allowed: boolean; checks: EnforcementCheck[]; reason: string; retryable: boolean }

export const REQUIRED_PERMISSIONS: Record<ExecutionAction, Permission[]> = {
  pipeline_step: ["agent.run", "research.write"],
  sandbox_build: ["agent.run", "research.write"],
  research_step: ["agent.run", "research.write"],
  // Each tool a mission calls is checked again against the actor's role by the agent runtime.
  agent_mission: ["agent.run"],
};

export const DEFAULT_EXECUTION_LIMITS = { maxRunningPerOrg: 2, maxSandboxRunsPerDay: 50 };

export function enforce(i: EnforcementInput): EnforcementDecision {
  const checks: EnforcementCheck[] = [];
  const perms = REQUIRED_PERMISSIONS[i.action];
  const missing = i.actorRole ? perms.filter((p) => !can(i.actorRole!, p)) : perms;
  checks.push({
    key: "permissions",
    ok: !!i.actorRole && missing.length === 0,
    detail: !i.actorRole ? "The person who queued this job is no longer a member of the organization" : missing.length ? `Role ${i.actorRole} lacks ${missing.join(", ")}` : `Role ${i.actorRole} may ${perms.join(" and ")}`,
  });
  const sameOrg = i.ventureOrgId === i.jobOrgId && i.actorOrgId === i.jobOrgId;
  checks.push({ key: "boundaries", ok: sameOrg, detail: sameOrg ? "Job, venture and actor are in the same organization" : "Organization boundary violation: job, venture and actor do not match" });

  // The emergency stop blocks every model-calling (live) execution, as its
  // policy defines; rule-based steps and sandbox builds make no model call.
  let budgetOk = true;
  let budgetDetail = "";
  if (i.executor === "live_model") {
    budgetOk = false;
    budgetDetail = i.budget.emergencyStop ? "The AI emergency stop is engaged: no model-calling execution" : !i.budget.liveProviderConfigured ? "Live model execution is not available: no model provider is configured"
      : i.budget.paidMonthlyBudgetUsd <= 0 ? "Live model execution is blocked by the $0 AI spending limit" : "Live model execution is not enabled in this phase";
  }
  if (budgetOk) budgetDetail = i.executor === "rule_based" ? "No model call: $0 AI cost" : "Allowed";
  checks.push({ key: "budget", ok: budgetOk, detail: budgetDetail });

  const overConc = i.limits.runningInOrg >= i.limits.maxRunningPerOrg;
  const overDaily = i.action === "sandbox_build" && i.limits.sandboxRunsToday >= i.limits.maxSandboxRunsPerDay;
  checks.push({
    key: "limits", ok: !overConc && !overDaily,
    detail: overConc ? `Organization already has ${i.limits.runningInOrg} running job(s) (limit ${i.limits.maxRunningPerOrg})`
      : overDaily ? `Daily sandbox run limit reached (${i.limits.maxSandboxRunsPerDay})` : "Within concurrency and daily limits",
  });
  checks.push({ key: "approval", ok: !i.approval.required || i.approval.approved, detail: !i.approval.required ? "No approval required" : i.approval.approved ? "Approved" : "Needs an APPROVED approval before it can run" });
  if (i.action === "sandbox_build") {
    const s = i.sandbox ?? { available: false, provider: null, reason: "No sandbox provider" };
    checks.push({ key: "sandbox", ok: s.available, detail: s.available ? `Sandbox provider ${s.provider} verified` : `No usable sandbox: ${s.reason}` });
  }

  const failed = checks.filter((c) => !c.ok);
  // Only capacity limits clear by themselves; everything else needs a person.
  const retryable = failed.length > 0 && failed.every((c) => c.key === "limits" && !overDaily);
  return { allowed: failed.length === 0, checks, reason: failed.length ? failed.map((c) => c.detail).join("; ") : "All execution checks passed", retryable };
}
