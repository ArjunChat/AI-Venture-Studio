/**
 * Agent orchestration (pure, deterministic).
 *
 * A venture pipeline is a set of agent jobs with dependencies. Each job has
 * an execution state, a retry policy and, when it does something
 * consequential, an approval requirement. This module decides state changes;
 * the service layer persists them and writes an append-only event for each.
 *
 * Executors are provider-independent. Only the rule-based executor can run:
 * the live-model executor always fails preflight while paid AI is disabled
 * (spending limit $0, no provider configured), and that failure is not retried.
 */
import { analyzeGraph, dependentsOf } from "./graph";

export const JOB_STATES = ["pending", "ready", "awaiting_approval", "running", "succeeded", "failed", "retry_scheduled", "blocked", "cancelled", "dead_letter"] as const;
export type JobState = (typeof JOB_STATES)[number];
/**
 * dead_letter: a retryable job that exhausted its attempts (or kept losing its
 * worker). It stops there until a person re-queues it; dependents are blocked.
 */
export const TERMINAL_STATES: JobState[] = ["succeeded", "failed", "cancelled", "dead_letter"];

export const JOB_TRANSITIONS: Record<JobState, JobState[]> = {
  pending: ["ready", "awaiting_approval", "blocked", "cancelled"],
  ready: ["running", "awaiting_approval", "blocked", "cancelled", "failed"],
  awaiting_approval: ["ready", "blocked", "cancelled"],
  running: ["succeeded", "failed", "retry_scheduled", "dead_letter", "cancelled"],
  retry_scheduled: ["running", "cancelled", "failed", "blocked", "dead_letter", "ready"],
  blocked: ["pending", "cancelled"],
  succeeded: [],
  failed: ["pending"],
  cancelled: [],
  dead_letter: ["pending", "cancelled"],
};

export function canTransition(from: JobState, to: JobState): boolean {
  return JOB_TRANSITIONS[from].includes(to);
}

export type ExecutorKind = "rule_based" | "live_model";

export const PIPELINE_STEPS = [
  { key: "blueprint", agentKey: "venture_blueprint", label: "Assemble venture blueprint", dependsOn: [] as string[], requiresApproval: false },
  { key: "product_development", agentKey: "product_development", label: "Generate product deliverables", dependsOn: ["blueprint"], requiresApproval: false },
  { key: "mvp_build", agentKey: "mvp_factory", label: "Generate implementation package", dependsOn: ["product_development"], requiresApproval: false },
  { key: "static_checks", agentKey: "mvp_factory", label: "Run static checks", dependsOn: ["mvp_build"], requiresApproval: false },
  { key: "business_operations", agentKey: "business_operations", label: "Draft operating documents", dependsOn: ["blueprint"], requiresApproval: false },
  { key: "launch_assessment", agentKey: "launch_readiness", label: "Assess launch readiness", dependsOn: ["static_checks", "business_operations"], requiresApproval: false },
] as const;
export type PipelineStepKey = (typeof PIPELINE_STEPS)[number]["key"];
export const PIPELINE_STEP_KEYS = PIPELINE_STEPS.map((s) => s.key) as PipelineStepKey[];
export function isPipelineStep(v: unknown): v is PipelineStepKey {
  return typeof v === "string" && (PIPELINE_STEP_KEYS as string[]).includes(v);
}

export interface RetryPolicy { maxAttempts: number; baseDelaySeconds: number; maxDelaySeconds: number }
export const DEFAULT_RETRY: RetryPolicy = { maxAttempts: 3, baseDelaySeconds: 30, maxDelaySeconds: 900 };

/** Exponential backoff without jitter (deterministic): base × 2^(attempt−1), capped. */
export function retryDelaySeconds(policy: RetryPolicy, attempt: number): number {
  return Math.min(policy.maxDelaySeconds, policy.baseDelaySeconds * 2 ** Math.max(0, attempt - 1));
}

export interface JobView {
  key: string;
  state: JobState;
  dependsOn: string[];
  attempts: number;
  requiresApproval: boolean;
  /** Whether an approved approval exists for this job. */
  approved: boolean;
}

export type JobUpdate = { key: string; to: JobState; reason: string };

/**
 * Promotes pending jobs whose dependencies have all succeeded (to ready, or
 * awaiting_approval when they need approval), blocks jobs with a failed,
 * cancelled or blocked dependency, and releases approved jobs. Pure: returns
 * the updates to apply, in dependency order.
 */
export function resolveJobs(jobs: readonly JobView[]): JobUpdate[] {
  const g = analyzeGraph(jobs);
  const order = g.order.length ? g.order : jobs.map((j) => j.key);
  const state = new Map(jobs.map((j) => [j.key, j.state]));
  const updates: JobUpdate[] = [];
  const set = (key: string, to: JobState, reason: string) => {
    const from = state.get(key)!;
    if (from !== to && canTransition(from, to)) { state.set(key, to); updates.push({ key, to, reason }); }
  };
  if (g.cycle.length) for (const k of g.cycle) set(k, "blocked", "Dependency cycle");
  for (const key of order) {
    const j = jobs.find((x) => x.key === key)!;
    const s = state.get(key)!;
    const deps = j.dependsOn.map((d) => ({ key: d, state: state.get(d) }));
    const bad = deps.find((d) => d.state === undefined || d.state === "failed" || d.state === "cancelled" || d.state === "blocked" || d.state === "dead_letter");
    if ((s === "pending" || s === "ready" || s === "awaiting_approval") && bad) {
      set(key, "blocked", bad.state === undefined ? `Unknown dependency ${bad.key}` : `Dependency ${bad.key} is ${bad.state}`);
      continue;
    }
    if (s === "blocked" && !bad && deps.every((d) => d.state !== "blocked")) set(key, "pending", "Dependencies recovered");
    const now = state.get(key)!;
    const depsDone = deps.every((d) => d.state === "succeeded");
    if (now === "pending" && depsDone) set(key, j.requiresApproval && !j.approved ? "awaiting_approval" : "ready", j.requiresApproval && !j.approved ? "Needs an approved approval before it can run" : "Dependencies succeeded");
    if (now === "awaiting_approval" && j.approved) set(key, "ready", "Approval granted");
  }
  return updates;
}

export interface FailureDecision { to: "retry_scheduled" | "failed" | "dead_letter"; delaySeconds: number | null; reason: string }

export function onJobFailure(attempts: number, policy: RetryPolicy, retryable: boolean, message: string): FailureDecision {
  if (!retryable) return { to: "failed", delaySeconds: null, reason: `Not retryable: ${message}` };
  if (attempts >= policy.maxAttempts) return { to: "dead_letter", delaySeconds: null, reason: `Dead-lettered after ${attempts} attempt(s): ${message}` };
  const delay = retryDelaySeconds(policy, attempts);
  return { to: "retry_scheduled", delaySeconds: delay, reason: `Attempt ${attempts} failed; retry in ${delay}s: ${message}` };
}

/** Jobs to cancel when `key` is cancelled: all transitive dependents that have not finished. */
export function cascadeCancel(jobs: readonly JobView[], key: string): string[] {
  return dependentsOf(jobs, key).filter((k) => !TERMINAL_STATES.includes(jobs.find((j) => j.key === k)!.state));
}

// ---------------------------------------------------------------------------
// Executors (provider-independent)
// ---------------------------------------------------------------------------
export interface ExecutionPolicy { spendLimitUsd: number; liveProviderConfigured: boolean }
export interface PreflightResult { allowed: boolean; reason: string; retryable: boolean }

export function preflight(executor: ExecutorKind, policy: ExecutionPolicy): PreflightResult {
  if (executor === "rule_based") return { allowed: true, reason: "Deterministic rule-based execution: no model call, $0", retryable: true };
  if (!policy.liveProviderConfigured) return { allowed: false, reason: "Live model execution is not available: no model provider is configured", retryable: false };
  if (policy.spendLimitUsd <= 0) return { allowed: false, reason: "Live model execution is blocked by the $0 AI spending limit", retryable: false };
  return { allowed: false, reason: "Live model execution is not enabled in this phase", retryable: false };
}

/** The contract a future live executor must implement. Not implemented for paid providers. */
export interface AgentExecutor<I, O> {
  kind: ExecutorKind;
  preflight(policy: ExecutionPolicy): PreflightResult;
  execute(input: I): Promise<{ output: O; tokensUsed: number; costUsd: number; modelCalled: boolean }>;
}

export function pipelineProgress(jobs: readonly { state: JobState }[]): { done: number; total: number; failed: number; blocked: number; awaitingApproval: number; running: number } {
  return {
    done: jobs.filter((j) => j.state === "succeeded").length,
    total: jobs.length,
    failed: jobs.filter((j) => j.state === "failed" || j.state === "dead_letter").length,
    blocked: jobs.filter((j) => j.state === "blocked").length,
    awaitingApproval: jobs.filter((j) => j.state === "awaiting_approval").length,
    running: jobs.filter((j) => j.state === "running" || j.state === "retry_scheduled").length,
  };
}
