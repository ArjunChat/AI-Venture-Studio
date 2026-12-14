/**
 * Background worker policy (pure, deterministic).
 *
 * Workers are separate processes (never a web request). They register, send
 * heartbeats, claim jobs with a lease and renew it while working. The
 * database claim is a single atomic UPDATE guarded by the job's state, so two
 * workers can never run the same job. If a worker dies its lease expires and
 * any worker recovers the job: back to retry, or to the dead-letter state
 * once its attempts are used up.
 */
import { DEFAULT_RETRY, retryDelaySeconds, type JobState, type RetryPolicy } from "@/lib/venture/orchestration";

export interface WorkerConfig {
  /** Jobs one worker runs at the same time. */
  concurrency: number;
  /** How often the worker looks for work. */
  pollIntervalMs: number;
  /** How often the worker heartbeats and renews leases. */
  heartbeatIntervalMs: number;
  /** A claimed job belongs to its worker for this long unless renewed. */
  leaseSeconds: number;
  /** A worker without a heartbeat for this long is considered lost. */
  workerStaleSeconds: number;
  /** Time allowed for in-flight jobs on shutdown before they are released. */
  shutdownGraceMs: number;
  /** Per-organization limit on concurrently running jobs (fairness). */
  perOrgConcurrency: number;
}

export const DEFAULT_WORKER_CONFIG: WorkerConfig = {
  concurrency: 2, pollIntervalMs: 2_000, heartbeatIntervalMs: 10_000, leaseSeconds: 60, workerStaleSeconds: 90, shutdownGraceMs: 30_000, perOrgConcurrency: 2,
};

const BOUNDS: Record<keyof WorkerConfig, [number, number]> = {
  concurrency: [1, 16], pollIntervalMs: [200, 60_000], heartbeatIntervalMs: [1_000, 60_000], leaseSeconds: [10, 3_600],
  workerStaleSeconds: [15, 7_200], shutdownGraceMs: [0, 600_000], perOrgConcurrency: [1, 16],
};

/** Validates a worker configuration; the heartbeat must comfortably beat the lease. */
export function resolveWorkerConfig(req: Partial<WorkerConfig> = {}): WorkerConfig {
  const c = { ...DEFAULT_WORKER_CONFIG };
  for (const k of Object.keys(BOUNDS) as (keyof WorkerConfig)[]) {
    const v = req[k];
    if (typeof v === "number" && Number.isFinite(v)) c[k] = Math.round(Math.min(BOUNDS[k][1], Math.max(BOUNDS[k][0], v)));
  }
  // At least three heartbeats per lease, so one missed beat never loses a job.
  c.heartbeatIntervalMs = Math.min(c.heartbeatIntervalMs, Math.floor((c.leaseSeconds * 1000) / 3));
  c.workerStaleSeconds = Math.max(c.workerStaleSeconds, c.leaseSeconds);
  return c;
}

export const DEFAULT_JOB_TIMEOUT_SECONDS: Record<string, number> = { sandbox_build: 600 };
export function jobTimeoutSeconds(stepKey: string, requested?: number | null): number {
  const base = DEFAULT_JOB_TIMEOUT_SECONDS[stepKey] ?? 300;
  return requested && requested > 0 ? Math.min(3_600, Math.max(10, Math.round(requested))) : base;
}

export interface LeaseView { state: JobState; lockedBy: string | null; leaseExpiresAt: Date | null; attempts: number; maxAttempts: number }

/** A running job whose lease has expired: its worker is gone or stuck. */
export function isStale(j: LeaseView, now: Date): boolean {
  return j.state === "running" && (!j.leaseExpiresAt || j.leaseExpiresAt.getTime() <= now.getTime());
}

export interface RecoveryDecision { to: "retry_scheduled" | "dead_letter"; nextAttemptAt: Date | null; reason: string }

/** What happens to a stale job: retried with backoff, or dead-lettered when attempts are used up. */
export function recoverStale(j: LeaseView, now: Date, policy: RetryPolicy = DEFAULT_RETRY): RecoveryDecision {
  const p = { ...policy, maxAttempts: j.maxAttempts };
  if (j.attempts >= p.maxAttempts) return { to: "dead_letter", nextAttemptAt: null, reason: `Lease expired on attempt ${j.attempts}/${p.maxAttempts} (worker ${j.lockedBy ?? "unknown"} stopped responding); dead-lettered` };
  const delay = retryDelaySeconds(p, j.attempts);
  return { to: "retry_scheduled", nextAttemptAt: new Date(now.getTime() + delay * 1000), reason: `Lease expired (worker ${j.lockedBy ?? "unknown"} stopped responding); retry in ${delay}s` };
}

export type WorkerStatus = "starting" | "active" | "draining" | "stopped" | "lost";
export const WORKER_STATUSES: WorkerStatus[] = ["starting", "active", "draining", "stopped", "lost"];

/** Status shown for a worker given its last heartbeat. */
export function effectiveWorkerStatus(w: { status: WorkerStatus; heartbeatAt: Date | null }, now: Date, staleSeconds = DEFAULT_WORKER_CONFIG.workerStaleSeconds): WorkerStatus {
  if (w.status === "stopped" || w.status === "lost") return w.status;
  if (!w.heartbeatAt || now.getTime() - w.heartbeatAt.getTime() > staleSeconds * 1000) return "lost";
  return w.status;
}

/** Free slots for a worker, given what it is running and the per-org cap. */
export function freeSlots(config: WorkerConfig, inFlight: number): number {
  return Math.max(0, config.concurrency - inFlight);
}

/** Whether the deadline for a job attempt has passed. */
export function timedOut(startedAt: Date, timeoutSeconds: number, now: Date): boolean {
  return now.getTime() - startedAt.getTime() > timeoutSeconds * 1000;
}
