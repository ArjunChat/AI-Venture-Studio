/**
 * Agent observability (pure). Aggregates job attempts and events into
 * operational metrics. Unknown costs stay unknown: they are counted, never
 * summed as zero. A succeeded job is an execution outcome, not evidence of a
 * business outcome.
 */
export type CostStatus = "no_model_call" | "estimated" | "actual" | "unknown";
export const COST_STATUSES: CostStatus[] = ["no_model_call", "estimated", "actual", "unknown"];

export interface AttemptRow {
  agentKey: string;
  stepKey: string;
  outcome: "succeeded" | "failed" | "retry_scheduled" | "dead_letter" | "timed_out" | "refused" | "cancelled" | "lost" | "running";
  durationMs: number | null;
  provider: string;
  model: string | null;
  tokensIn: number | null;
  tokensOut: number | null;
  costUsd: number | null;
  costStatus: CostStatus;
  workerId: string | null;
}

export interface JobFacts { agentKey: string; attempts: number; approvalWaitMs: number | null; humanInterventions: number; state: string }

export interface AgentMetrics {
  agentKey: string;
  jobs: number;
  attempts: number;
  succeeded: number;
  failed: number;
  deadLettered: number;
  retries: number;
  avgDurationMs: number | null;
  p95DurationMs: number | null;
  tokens: number | null;
  providers: string[];
  cost: { knownUsd: number; unknownAttempts: number; estimatedUsd: number; actualUsd: number; noModelCallAttempts: number };
  avgApprovalWaitMs: number | null;
  humanInterventions: number;
  avgQuality: number | null;
  qualityEvaluations: number;
}

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
function p95(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
}

export function agentMetrics(attempts: readonly AttemptRow[], jobs: readonly JobFacts[], quality: readonly { agentKey: string; overall: number | null }[] = []): AgentMetrics[] {
  const keys = [...new Set([...attempts.map((a) => a.agentKey), ...jobs.map((j) => j.agentKey)])].sort();
  return keys.map((agentKey) => {
    const at = attempts.filter((a) => a.agentKey === agentKey);
    const js = jobs.filter((j) => j.agentKey === agentKey);
    const durations = at.map((a) => a.durationMs).filter((d): d is number => d != null);
    const tokenRows = at.filter((a) => a.tokensIn != null || a.tokensOut != null);
    const known = at.filter((a) => a.costStatus !== "unknown" && a.costUsd != null);
    const q = quality.filter((x) => x.agentKey === agentKey && x.overall != null).map((x) => x.overall!);
    const waits = js.map((j) => j.approvalWaitMs).filter((w): w is number => w != null);
    return {
      agentKey,
      jobs: js.length,
      attempts: at.length,
      succeeded: at.filter((a) => a.outcome === "succeeded").length,
      failed: at.filter((a) => ["failed", "timed_out", "refused", "lost"].includes(a.outcome)).length,
      deadLettered: js.filter((j) => j.state === "dead_letter").length,
      retries: js.reduce((n, j) => n + Math.max(0, j.attempts - 1), 0),
      avgDurationMs: avg(durations),
      p95DurationMs: p95(durations),
      // Tokens are only reported when every attempt reported them; otherwise unknown.
      tokens: tokenRows.length === at.length && at.length ? tokenRows.reduce((n, a) => n + (a.tokensIn ?? 0) + (a.tokensOut ?? 0), 0) : at.every((a) => a.costStatus === "no_model_call") && at.length ? 0 : null,
      providers: [...new Set(at.map((a) => a.model ? `${a.provider}/${a.model}` : a.provider))].sort(),
      cost: {
        knownUsd: Math.round(known.reduce((n, a) => n + a.costUsd!, 0) * 10_000) / 10_000,
        unknownAttempts: at.filter((a) => a.costStatus === "unknown" || (a.costStatus !== "no_model_call" && a.costUsd == null)).length,
        estimatedUsd: Math.round(at.filter((a) => a.costStatus === "estimated").reduce((n, a) => n + (a.costUsd ?? 0), 0) * 10_000) / 10_000,
        actualUsd: Math.round(at.filter((a) => a.costStatus === "actual").reduce((n, a) => n + (a.costUsd ?? 0), 0) * 10_000) / 10_000,
        noModelCallAttempts: at.filter((a) => a.costStatus === "no_model_call").length,
      },
      avgApprovalWaitMs: avg(waits),
      humanInterventions: js.reduce((n, j) => n + j.humanInterventions, 0),
      avgQuality: q.length ? Math.round((q.reduce((a, b) => a + b, 0) / q.length) * 100) / 100 : null,
      qualityEvaluations: q.length,
    };
  });
}

/** Busy share of a worker's lifetime, from the attempts it ran. */
export function workerUtilization(busyMs: number, uptimeMs: number, concurrency: number): number | null {
  if (uptimeMs <= 0 || concurrency <= 0) return null;
  return Math.round(Math.min(1, busyMs / (uptimeMs * concurrency)) * 1000) / 1000;
}

/** Approval wait: from entering awaiting_approval to leaving it. Null when the job never waited. */
export function approvalWaitMs(events: readonly { toState: string; fromState: string | null; createdAt: Date }[]): number | null {
  const start = events.find((e) => e.toState === "awaiting_approval" && e.fromState !== "awaiting_approval");
  if (!start) return null;
  const end = events.find((e) => e.fromState === "awaiting_approval" && e.toState !== "awaiting_approval" && e.createdAt >= start.createdAt);
  return end ? end.createdAt.getTime() - start.createdAt.getTime() : null;
}

export const OBSERVABILITY_CAVEAT = "Execution metrics only. A completed job means the step ran, not that the venture succeeded. Unknown costs are shown as unknown, never as $0.";
