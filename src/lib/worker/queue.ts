/**
 * Database-backed job queue for background workers (trusted service context).
 *
 * Exclusive execution: a job is claimed with ONE atomic statement —
 *   UPDATE agent_jobs SET state='running', locked_by=<worker>, lease...
 *    WHERE id = (SELECT id ... WHERE state='ready' ... FOR UPDATE SKIP LOCKED LIMIT 1)
 *      AND state = 'ready'
 * — so two workers can never hold the same job. Every later write by a worker
 * is fenced on (state='running' AND locked_by=<worker>): once a lease has
 * expired and the job was recovered or cancelled, the old worker's writes
 * change nothing.
 */
import { getDb } from "@/lib/db";
import type { Database, Queryable } from "@/lib/db/types";
import { canTransition, onJobFailure, DEFAULT_RETRY, resolveJobs, type JobState, type JobView } from "@/lib/venture/orchestration";
import { recoverStale, type WorkerStatus } from "@/lib/execution/worker-policy";

export interface ClaimedJob {
  id: string; organizationId: string; ventureId: string | null; researchRunId: string | null; agentMissionId: string | null; pipelineId: string; stepKey: string; agentKey: string; label: string;
  executor: "rule_based" | "live_model"; requiresApproval: boolean; approvalId: string | null; attempts: number; maxAttempts: number;
  timeoutSeconds: number; createdBy: string | null; startedAt: Date;
}

const db = (): Promise<Database> => getDb();

export async function event(tx: Queryable, j: { id: string; organizationId: string; ventureId: string | null }, from: string | null, to: string, message: string, data: Record<string, unknown> = {}) {
  await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,$4,$5,$6,$7::jsonb,null)`,
    [j.organizationId, j.id, j.ventureId, from, to, message.slice(0, 4000), JSON.stringify(data)]);
}

async function systemAudit(tx: Queryable, orgId: string, action: string, jobId: string, summary: string, metadata: Record<string, unknown> = {}) {
  await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system',$2,'agent_job',$3,$4,$5::jsonb)`,
    [orgId, action, jobId, summary.slice(0, 1000), JSON.stringify(metadata)]);
}

export async function recordWorkerAttempt(tx: Queryable, a: {
  orgId: string; jobId: string; ventureId: string | null; attempt: number; workerId: string | null; outcome: string; error: string | null; startedAt: Date; decisionId: string | null;
}) {
  const finishedAt = new Date();
  await tx.query(
    `insert into public.job_attempts (organization_id, job_id, venture_id, attempt, worker_id, outcome, error, started_at, finished_at, duration_ms, provider, cost_status, decision_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'rule_based','no_model_call',$11)`,
    [a.orgId, a.jobId, a.ventureId, Math.max(1, a.attempt), a.workerId, a.outcome, a.error?.slice(0, 4000) ?? null, a.startedAt, finishedAt,
      Math.max(0, finishedAt.getTime() - a.startedAt.getTime()), a.decisionId]);
}

// ---------------------------------------------------------------------------
// Worker registration
// ---------------------------------------------------------------------------
export async function registerWorker(w: { id: string; hostname: string; pid: number; version: string; concurrency: number; capabilities: Record<string, unknown> }) {
  await (await db()).withService((tx) => tx.query(
    `insert into public.worker_registrations (id, hostname, pid, version, status, concurrency, capabilities, started_at, heartbeat_at)
     values ($1,$2,$3,$4,'active',$5,$6::jsonb,now(),now())
     on conflict (id) do update set status = 'active', hostname = excluded.hostname, pid = excluded.pid, concurrency = excluded.concurrency,
       capabilities = excluded.capabilities, heartbeat_at = now(), stopped_at = null`,
    [w.id, w.hostname.slice(0, 200), w.pid, w.version.slice(0, 60), w.concurrency, JSON.stringify(w.capabilities)]));
}

/** Heartbeat: updates the worker and renews leases of the jobs it still holds. Returns the ids it still holds. */
export async function heartbeat(workerId: string, s: { status: WorkerStatus; inFlight: string[]; leaseSeconds: number; busyMsDelta?: number }): Promise<Set<string>> {
  return (await db()).withService(async (tx) => {
    await tx.query(`update public.worker_registrations set heartbeat_at = now(), status = $2, in_flight = $3, busy_ms = busy_ms + $4 where id = $1`,
      [workerId, s.status, s.inFlight.length, Math.max(0, Math.round(s.busyMsDelta ?? 0))]);
    if (!s.inFlight.length) return new Set<string>();
    const rows = await tx.query<{ id: string }>(
      `update public.agent_jobs set heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => $2)
        where locked_by = $1 and state = 'running' and id = any($3::uuid[]) returning id`, [workerId, s.leaseSeconds, s.inFlight]);
    return new Set(rows.map((r) => r.id));
  });
}

export async function stopWorker(workerId: string) {
  await (await db()).withService((tx) => tx.query(`update public.worker_registrations set status = 'stopped', stopped_at = now(), in_flight = 0, heartbeat_at = now() where id = $1`, [workerId]));
}

export async function countWorkerResult(workerId: string, ok: boolean) {
  await (await db()).withService((tx) => tx.query(`update public.worker_registrations set ${ok ? "jobs_succeeded = jobs_succeeded + 1" : "jobs_failed = jobs_failed + 1"} where id = $1`, [workerId]));
}

/** Marks workers without a heartbeat as lost (their jobs are recovered through lease expiry). */
export async function markLostWorkers(staleSeconds: number): Promise<number> {
  const rows = await (await db()).withService((tx) => tx.query<{ id: string }>(
    `update public.worker_registrations set status = 'lost' where status in ('starting', 'active', 'draining') and heartbeat_at < now() - make_interval(secs => $1) returning id`, [staleSeconds]));
  return rows.length;
}

// ---------------------------------------------------------------------------
// Stale-job recovery
// ---------------------------------------------------------------------------
export async function recoverStaleJobs(recoveredBy: string, now = new Date()): Promise<{ id: string; to: string }[]> {
  return (await db()).withService(async (tx) => {
    const stale = await tx.query<{ id: string; organizationId: string; ventureId: string | null; lockedBy: string | null; leaseExpiresAt: Date | null; attempts: number; maxAttempts: number; startedAt: Date | null; stepKey: string }>(
      `select id, organization_id as "organizationId", venture_id as "ventureId", locked_by as "lockedBy", lease_expires_at as "leaseExpiresAt",
              attempts, max_attempts as "maxAttempts", started_at as "startedAt", step_key as "stepKey"
         from public.agent_jobs where dispatch = 'worker' and state = 'running' and (lease_expires_at is null or lease_expires_at <= $1)
        order by lease_expires_at nulls first limit 50 for update skip locked`, [now]);
    const out: { id: string; to: string }[] = [];
    for (const j of stale) {
      const d = recoverStale({ state: "running", lockedBy: j.lockedBy, leaseExpiresAt: j.leaseExpiresAt, attempts: j.attempts, maxAttempts: j.maxAttempts }, now);
      await tx.query(
        `update public.agent_jobs set state = $2, next_attempt_at = $3, last_error = $4, locked_by = null, lease_expires_at = null, heartbeat_at = null,
                finished_at = case when $2 = 'dead_letter' then now() else null end, dead_letter_reason = case when $2 = 'dead_letter' then $4 else dead_letter_reason end
          where id = $1 and state = 'running'`, [j.id, d.to, d.nextAttemptAt, d.reason]);
      await event(tx, j, "running", d.to, d.reason, { recoveredBy, lostWorker: j.lockedBy });
      await recordWorkerAttempt(tx, { orgId: j.organizationId, jobId: j.id, ventureId: j.ventureId, attempt: j.attempts, workerId: j.lockedBy, outcome: "lost", error: d.reason, startedAt: j.startedAt ?? now, decisionId: null });
      await systemAudit(tx, j.organizationId, d.to === "dead_letter" ? "job.dead_lettered" : "job.recovered", j.id, `${j.stepKey}: ${d.reason}`, { recoveredBy, lostWorker: j.lockedBy });
      if (j.stepKey === "sandbox_build" && d.to === "dead_letter") {
        await tx.query(`update public.build_runs set status = 'error', reason = $2, finished_at = now() where job_id = $1 and status in ('queued', 'running')`, [j.id, d.reason]);
      }
      out.push({ id: j.id, to: d.to });
    }
    return out;
  });
}

// ---------------------------------------------------------------------------
// Dependency resolution for worker pipelines
// ---------------------------------------------------------------------------
export async function resolveWorkerPipelines(now = new Date()): Promise<number> {
  return (await db()).withService(async (tx) => {
    const pipelines = await tx.query<{ pipelineId: string }>(
      `select distinct pipeline_id as "pipelineId" from public.agent_jobs
        where dispatch = 'worker' and state in ('pending', 'awaiting_approval', 'retry_scheduled', 'ready') limit 200`);
    let changes = 0;
    for (const { pipelineId } of pipelines) {
      const jobs = await tx.query<{ id: string; organizationId: string; ventureId: string | null; stepKey: string; state: JobState; dependsOn: string[]; attempts: number; requiresApproval: boolean; approvalStatus: string | null; nextAttemptAt: Date | null; executor: string }>(
        `select j.id, j.organization_id as "organizationId", j.venture_id as "ventureId", j.step_key as "stepKey", j.state, j.depends_on as "dependsOn", j.attempts,
                j.requires_approval as "requiresApproval", a.status as "approvalStatus", j.next_attempt_at as "nextAttemptAt", j.executor
           from public.agent_jobs j left join public.approvals a on a.id = j.approval_id where j.pipeline_id = $1 for update of j skip locked`, [pipelineId]);
      const views: JobView[] = jobs.map((j) => ({ key: j.stepKey, state: j.state, dependsOn: j.dependsOn, attempts: j.attempts, requiresApproval: j.requiresApproval, approved: j.approvalStatus === "approved" }));
      for (const u of resolveJobs(views)) {
        const j = jobs.find((x) => x.stepKey === u.key)!;
        if (!canTransition(j.state, u.to)) continue;
        await tx.query(`update public.agent_jobs set state = $2 where id = $1 and state = $3`, [j.id, u.to, j.state]);
        await event(tx, j, j.state, u.to, u.reason);
        j.state = u.to;
        changes++;
      }
      // Due retries become claimable.
      for (const j of jobs) {
        if (j.state === "retry_scheduled" && (!j.nextAttemptAt || j.nextAttemptAt <= now)) {
          await tx.query(`update public.agent_jobs set state = 'ready' where id = $1 and state = 'retry_scheduled'`, [j.id]);
          await event(tx, j, "retry_scheduled", "ready", "Retry is due");
          changes++;
        }
      }
    }
    return changes;
  });
}

// ---------------------------------------------------------------------------
// Claiming
// ---------------------------------------------------------------------------
const CLAIMED_COLUMNS = `id, organization_id as "organizationId", venture_id as "ventureId", research_run_id as "researchRunId", agent_mission_id as "agentMissionId", pipeline_id as "pipelineId", step_key as "stepKey", agent_key as "agentKey",
  label, executor, requires_approval as "requiresApproval", approval_id as "approvalId", attempts, max_attempts as "maxAttempts",
  timeout_seconds as "timeoutSeconds", created_by as "createdBy", started_at as "startedAt"`;

/**
 * Atomically claims up to `max` ready jobs. Live-model jobs are never
 * claimed (the database refuses them in 'running'); they are failed by
 * refuseLiveJobs with a recorded decision instead.
 */
export async function claimJobs(workerId: string, max: number, opts: { leaseSeconds: number; perOrgConcurrency: number }): Promise<ClaimedJob[]> {
  const claimed: ClaimedJob[] = [];
  const d = await db();
  for (let i = 0; i < max; i++) {
    let row: ClaimedJob | undefined;
    try {
      row = await d.withService(async (tx) => {
        const r = await tx.query<ClaimedJob>(
          `update public.agent_jobs j
              set state = 'running', locked_by = $1, locked_at = now(), heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => $2),
                  started_at = now(), finished_at = null, attempts = j.attempts + 1
            where j.id = (
                    select c.id from public.agent_jobs c
                     where c.dispatch = 'worker' and c.state = 'ready' and c.executor = 'rule_based'
                       and (select count(*) from public.agent_jobs r where r.organization_id = c.organization_id and r.state = 'running') < $3
                     order by c.priority desc, c.created_at, c.id
                     limit 1
                     for update skip locked)
              and j.state = 'ready'
           returning ${CLAIMED_COLUMNS}`,
          [workerId, opts.leaseSeconds, opts.perOrgConcurrency]);
        const job = r[0];
        if (job) await event(tx, job, "ready", "running", `Claimed by worker ${workerId} (attempt ${job.attempts})`, { workerId });
        return job;
      });
    } catch (e) {
      // e.g. an approval revoked between resolution and claim: the database guard refuses 'running'.
      console.warn(`[worker ${workerId}] claim refused: ${(e as Error).message}`);
      break;
    }
    if (!row) break;
    claimed.push(row);
  }
  return claimed;
}

/** Ready live-model jobs: refused before any execution, with the refusal recorded. */
export async function readyLiveJobs(): Promise<ClaimedJob[]> {
  return (await db()).withService((tx) => tx.query<ClaimedJob>(
    `select ${CLAIMED_COLUMNS} from public.agent_jobs where dispatch = 'worker' and state = 'ready' and executor = 'live_model' limit 20`));
}

// ---------------------------------------------------------------------------
// Finishing (fenced on the lease)
// ---------------------------------------------------------------------------
export type Finish =
  | { kind: "succeeded"; output: Record<string, unknown>; agentRunId: string | null; message?: string }
  | { kind: "failed"; error: string; retryable: boolean; outcome?: "failed" | "timed_out" | "refused"; agentRunId?: string | null; nowOverride?: Date };

/**
 * Applies a job outcome if (and only if) this worker still holds the lease.
 * Returns the state written, or null when the lease was lost/cancelled.
 */
export async function finishJob(tx: Queryable, workerId: string, job: ClaimedJob, f: Finish): Promise<JobState | null> {
  const now = f.kind === "failed" && f.nowOverride ? f.nowOverride : new Date();
  if (f.kind === "succeeded") {
    const r = await tx.query(
      `update public.agent_jobs set state = 'succeeded', output = $3::jsonb, agent_run_id = coalesce($4, agent_run_id), last_error = null,
              locked_by = null, lease_expires_at = null, heartbeat_at = null, finished_at = now()
        where id = $1 and state = 'running' and locked_by = $2 returning id`, [job.id, workerId, JSON.stringify(f.output), f.agentRunId]);
    if (!r.length) return null;
    await event(tx, job, "running", "succeeded", f.message ?? "Succeeded", { workerId, ...f.output });
    return "succeeded";
  }
  const decision = onJobFailure(job.attempts, { ...DEFAULT_RETRY, maxAttempts: job.maxAttempts }, f.retryable, f.error);
  const next = decision.delaySeconds != null ? new Date(now.getTime() + decision.delaySeconds * 1000) : null;
  const r = await tx.query(
    `update public.agent_jobs set state = $3, last_error = $4, next_attempt_at = $5, agent_run_id = coalesce($6, agent_run_id),
            locked_by = null, lease_expires_at = null, heartbeat_at = null,
            finished_at = case when $3 in ('failed', 'dead_letter') then now() else null end,
            dead_letter_reason = case when $3 = 'dead_letter' then $4 else dead_letter_reason end
      where id = $1 and state = 'running' and locked_by = $2 returning id`, [job.id, workerId, decision.to, f.error.slice(0, 4000), next, f.agentRunId ?? null]);
  if (!r.length) return null;
  await event(tx, job, "running", decision.to, decision.reason, { workerId, retryable: f.retryable, delaySeconds: decision.delaySeconds });
  if (decision.to === "dead_letter") await systemAudit(tx, job.organizationId, "job.dead_lettered", job.id, `${job.stepKey}: ${decision.reason}`, { workerId });
  return decision.to;
}

/** Shutdown: releases a job this worker could not finish, without consuming the attempt. */
export async function releaseJob(workerId: string, job: ClaimedJob, reason: string): Promise<boolean> {
  return (await db()).withService(async (tx) => {
    const r = await tx.query(
      `update public.agent_jobs set state = 'retry_scheduled', next_attempt_at = now(), attempts = greatest(0, attempts - 1),
              locked_by = null, lease_expires_at = null, heartbeat_at = null
        where id = $1 and state = 'running' and locked_by = $2 returning id`, [job.id, workerId]);
    if (!r.length) return false;
    await event(tx, job, "running", "retry_scheduled", reason, { workerId, released: true });
    return true;
  });
}

/** Whether the job is still running under this worker (false after cancellation or recovery). */
export async function stillHeld(workerId: string, jobId: string): Promise<boolean> {
  const r = await (await db()).withService((tx) => tx.query(`select 1 from public.agent_jobs where id = $1 and state = 'running' and locked_by = $2`, [jobId, workerId]));
  return r.length > 0;
}
