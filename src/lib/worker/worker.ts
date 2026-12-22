/**
 * Background worker: a long-running process, never a web request.
 *
 * Loop (every poll interval):
 *   1. heartbeat + renew leases of in-flight jobs; abort jobs no longer held
 *      (cancelled by a person, or recovered after a lost lease)
 *   2. mark silent workers lost; recover jobs whose lease expired
 *   3. resolve dependencies of worker pipelines; refuse live-model jobs
 *   4. claim up to the free slots (atomic, SKIP LOCKED, per-org cap)
 *   5. for each claimed job: enforcement (recorded) -> handler with timeout
 *      -> fenced finish + attempt record
 * SIGTERM/SIGINT: stop claiming, wait up to the grace period, then release
 * unfinished jobs back to the queue without consuming their attempt.
 */
import { hostname } from "node:os";
import { randomBytes } from "node:crypto";
import { getDb } from "@/lib/db";
import { DEFAULT_WORKER_CONFIG, freeSlots, resolveWorkerConfig, type WorkerConfig, type WorkerStatus } from "@/lib/execution/worker-policy";
import { selectSandboxProvider, type ProviderAvailability, type SandboxProvider } from "@/lib/execution/sandbox/providers";
import { decideExecution } from "@/lib/services/execution-enforcement";
import {
  claimJobs, countWorkerResult, finishJob, heartbeat, markLostWorkers, readyLiveJobs, recordWorkerAttempt, recoverStaleJobs, registerWorker,
  releaseJob, resolveWorkerPipelines, stopWorker, type ClaimedJob, type Finish,
} from "./queue";
import { actorContext, HandlerFailure, runPipelineStep, runSandboxBuild, type HandlerResult } from "./handlers";
import { runMissionStep } from "./mission-handlers";
import { runResearchStep } from "./research-handlers";
import { isDiscoveryStep, runDiscoveryStep, scheduleDiscovery } from "./discovery-handlers";
import { isAssessmentStep, runAssessmentStep } from "./assessment-handlers";

export const WORKER_VERSION = "6.0.0";

interface InFlight { job: ClaimedJob; controller: AbortController; promise: Promise<void>; startedAt: number }

export class Worker {
  readonly id: string;
  readonly config: WorkerConfig;
  private status: WorkerStatus = "starting";
  private inFlight = new Map<string, InFlight>();
  private timer: NodeJS.Timeout | null = null;
  private lastBeat = 0;
  private busyMs = 0;
  private sandbox: { provider: SandboxProvider | null; availability: ProviderAvailability } | null = null;
  private readonly log: (msg: string) => void;

  constructor(opts: { id?: string; config?: Partial<WorkerConfig>; log?: (msg: string) => void } = {}) {
    this.id = opts.id ?? `${hostname().replace(/[^A-Za-z0-9.-]/g, "").slice(0, 60) || "host"}:${process.pid}:${randomBytes(3).toString("hex")}`;
    this.config = resolveWorkerConfig(opts.config ?? {});
    this.log = opts.log ?? ((m) => console.log(`[worker ${this.id}] ${m}`));
  }

  get running(): number { return this.inFlight.size; }
  get currentStatus(): WorkerStatus { return this.status; }

  async start(opts: { loop?: boolean } = { loop: true }) {
    this.sandbox = await selectSandboxProvider();
    await registerWorker({
      id: this.id, hostname: hostname(), pid: process.pid, version: WORKER_VERSION, concurrency: this.config.concurrency,
      capabilities: { sandbox: { provider: this.sandbox.availability.provider, available: this.sandbox.availability.available, executes: this.sandbox.availability.executes, reason: this.sandbox.availability.reason, checks: this.sandbox.availability.checks }, paidAi: false },
    });
    this.status = "active";
    this.log(`started (concurrency ${this.config.concurrency}; sandbox: ${this.sandbox.availability.reason})`);
    if (opts.loop !== false) this.schedule();
  }

  private schedule() {
    if (this.status !== "active") return;
    this.timer = setTimeout(async () => {
      try { await this.tick(); } catch (e) { this.log(`tick failed: ${(e as Error).message}`); }
      this.schedule();
    }, this.config.pollIntervalMs);
  }

  /** One scheduling pass. Exposed for deterministic tests. */
  async tick(now = new Date()): Promise<{ claimed: string[]; recovered: number }> {
    await this.beat(true);
    await markLostWorkers(this.config.workerStaleSeconds);
    const recovered = await recoverStaleJobs(`worker:${this.id}`, now);
    // Discovery: reconcile stopped cycles and queue cycles for due sources (about once a minute; tests force it).
    if (this.status === "active") await scheduleDiscovery(now).catch((e) => this.log(`discovery scheduling failed: ${(e as Error).message}`));
    await resolveWorkerPipelines(now);
    await this.refuseLive();
    if (this.status !== "active") return { claimed: [], recovered: recovered.length };
    const slots = freeSlots(this.config, this.inFlight.size);
    const jobs = slots ? await claimJobs(this.id, slots, { leaseSeconds: this.config.leaseSeconds, perOrgConcurrency: this.config.perOrgConcurrency }) : [];
    for (const job of jobs) this.launch(job);
    return { claimed: jobs.map((j) => j.id), recovered: recovered.length };
  }

  /** Waits for every in-flight job (tests and shutdown). */
  async drain(): Promise<void> {
    await Promise.allSettled([...this.inFlight.values()].map((f) => f.promise));
  }

  private async beat(force = false) {
    if (!force && Date.now() - this.lastBeat < this.config.heartbeatIntervalMs) return;
    this.lastBeat = Date.now();
    const busy = this.busyMs; this.busyMs = 0;
    const held = await heartbeat(this.id, { status: this.status, inFlight: [...this.inFlight.keys()], leaseSeconds: this.config.leaseSeconds, busyMsDelta: busy });
    for (const [id, f] of this.inFlight) {
      if (!held.has(id) && !f.controller.signal.aborted) {
        this.log(`job ${id} is no longer held (cancelled or recovered); stopping it`);
        f.controller.abort();
      }
    }
  }

  private async refuseLive() {
    for (const job of await readyLiveJobs()) {
      await (await getDb()).withService(async (tx) => {
        const d = await decideExecution(tx, { orgId: job.organizationId, ventureId: job.ventureId, researchRunId: job.researchRunId, agentMissionId: job.agentMissionId, jobId: job.id, action: job.agentMissionId ? "agent_mission" : job.researchRunId ? "research_step" : "pipeline_step", executor: job.executor, actorUserId: job.createdBy, requiresApproval: job.requiresApproval, approvalId: job.approvalId, decidedBy: `worker:${this.id}` });
        const r = await tx.query(`update public.agent_jobs set state = 'failed', last_error = $2, finished_at = now() where id = $1 and state = 'ready' returning id`, [job.id, d.reason.slice(0, 4000)]);
        if (r.length) {
          await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,'ready','failed',$4,$5::jsonb,null)`,
            [job.organizationId, job.id, job.ventureId, `Preflight refused: ${d.reason}`.slice(0, 4000), JSON.stringify({ decisionId: d.decisionId, workerId: this.id })]);
          await recordWorkerAttempt(tx, { orgId: job.organizationId, jobId: job.id, ventureId: job.ventureId, attempt: job.attempts + 1, workerId: this.id, outcome: "refused", error: d.reason, startedAt: new Date(), decisionId: d.decisionId });
        }
      });
    }
  }

  private launch(job: ClaimedJob) {
    const controller = new AbortController();
    const startedAt = Date.now();
    const promise = this.execute(job, controller).catch((e) => this.log(`job ${job.id} crashed: ${(e as Error).message}`)).finally(() => {
      this.busyMs += Date.now() - startedAt;
      this.inFlight.delete(job.id);
    });
    this.inFlight.set(job.id, { job, controller, promise, startedAt });
  }

  private async execute(job: ClaimedJob, controller: AbortController) {
    const startedAt = new Date();
    const db = await getDb();
    const isBuild = job.stepKey === "sandbox_build";
    const isResearch = job.researchRunId != null;
    const isMission = job.agentMissionId != null;
    const sandbox = isBuild ? (this.sandbox ?? (this.sandbox = await selectSandboxProvider())) : undefined;

    // 1. Enforcement, before any work. Recorded in execution_decisions + audit_logs.
    const decision = await db.withService((tx) => decideExecution(tx, {
      orgId: job.organizationId, ventureId: job.ventureId, researchRunId: job.researchRunId, agentMissionId: job.agentMissionId, jobId: job.id,
      action: isBuild ? "sandbox_build" : isResearch ? "research_step" : isMission ? "agent_mission" : "pipeline_step", executor: job.executor,
      actorUserId: job.createdBy, requiresApproval: job.requiresApproval, approvalId: job.approvalId, decidedBy: `worker:${this.id}`, sandbox: sandbox?.availability,
    }));
    if (!decision.allowed) {
      if (decision.retryable) {
        await releaseJob(this.id, job, `Waiting for capacity: ${decision.reason}`);
        return;
      }
      await db.withService(async (tx) => {
        const to = await finishJob(tx, this.id, job, { kind: "failed", error: `Refused: ${decision.reason}`, retryable: false });
        if (to) await recordWorkerAttempt(tx, { orgId: job.organizationId, jobId: job.id, ventureId: job.ventureId, attempt: job.attempts, workerId: this.id, outcome: "refused", error: decision.reason, startedAt, decisionId: decision.decisionId });
        if (isBuild) await tx.query(`update public.build_runs set status = 'refused', reason = $2, finished_at = now() where job_id = $1 and status in ('queued', 'running')`, [job.id, `Refused: ${decision.reason}`.slice(0, 4000)]);
      });
      await countWorkerResult(this.id, false);
      return;
    }

    // 2. Run with a deadline. Heartbeats keep the lease while it runs.
    const beat = setInterval(() => { this.beat().catch(() => undefined); }, Math.max(250, Math.floor(this.config.heartbeatIntervalMs / 2)));
    let result: Finish;
    let outcome: string;
    try {
      const timeout = new Promise<never>((_, rej) => {
        const t = setTimeout(() => { controller.abort(); rej(new HandlerFailure(`Timed out after ${job.timeoutSeconds}s`, true)); }, job.timeoutSeconds * 1000);
        controller.signal.addEventListener("abort", () => clearTimeout(t), { once: true });
      });
      const work = (async (): Promise<HandlerResult> => {
        if (isBuild) return runSandboxBuild(job, this.id, sandbox!, controller.signal);
        const ctx = await actorContext(job);
        if (!ctx) throw new HandlerFailure("The person who queued this job is no longer a member", false);
        if (isResearch) return isDiscoveryStep(job.stepKey) ? runDiscoveryStep(ctx, job, controller.signal) : isAssessmentStep(job.stepKey) ? runAssessmentStep(ctx, job, controller.signal) : runResearchStep(ctx, job, controller.signal);
        if (isMission) return runMissionStep(ctx, job, controller.signal);
        return runPipelineStep(ctx, job);
      })();
      const r = await Promise.race([work, timeout]);
      result = { kind: "succeeded", output: r.output, agentRunId: r.agentRunId, message: r.message };
      outcome = "succeeded";
    } catch (e) {
      const f = e instanceof HandlerFailure ? e : new HandlerFailure(e instanceof Error ? e.message : String(e), true);
      const timedOut = /^Timed out/.test(f.message);
      result = { kind: "failed", error: f.message, retryable: f.retryable, outcome: timedOut ? "timed_out" : "failed", agentRunId: f.agentRunId };
      outcome = timedOut ? "timed_out" : "failed";
    } finally {
      clearInterval(beat);
    }

    // 3. Fenced finish: ignored if the job was cancelled or recovered meanwhile.
    const written = await db.withService(async (tx) => {
      const to = await finishJob(tx, this.id, job, result);
      await recordWorkerAttempt(tx, {
        orgId: job.organizationId, jobId: job.id, ventureId: job.ventureId, attempt: job.attempts, workerId: this.id,
        outcome: to == null ? (controller.signal.aborted ? "cancelled" : "lost") : to === "succeeded" ? "succeeded" : to === "dead_letter" ? "dead_letter" : to === "retry_scheduled" ? (outcome === "timed_out" ? "timed_out" : "retry_scheduled") : outcome === "timed_out" ? "timed_out" : "failed",
        error: result.kind === "failed" ? result.error : null, startedAt, decisionId: decision.decisionId,
      });
      if (to == null && isBuild) await tx.query(`update public.build_runs set status = 'cancelled', reason = 'Cancelled while running', finished_at = now() where job_id = $1 and status in ('queued', 'running')`, [job.id]);
      if ((to === "failed" || to === "dead_letter") && isBuild && result.kind === "failed") {
        await tx.query(`update public.build_runs set status = 'error', reason = $2, finished_at = now() where job_id = $1 and status in ('queued', 'running')`, [job.id, result.error.slice(0, 4000)]);
      }
      return to;
    });
    await countWorkerResult(this.id, written === "succeeded");
  }

  /** Graceful shutdown: stop claiming, let in-flight jobs finish within the grace period, release the rest. */
  async stop(): Promise<void> {
    if (this.status === "stopped") return;
    this.status = "draining";
    if (this.timer) clearTimeout(this.timer);
    this.log(`draining ${this.inFlight.size} job(s)`);
    await heartbeat(this.id, { status: "draining", inFlight: [...this.inFlight.keys()], leaseSeconds: this.config.leaseSeconds }).catch(() => undefined);
    const grace = new Promise((r) => setTimeout(r, this.config.shutdownGraceMs));
    await Promise.race([this.drain(), grace]);
    for (const f of this.inFlight.values()) {
      f.controller.abort();
      await releaseJob(this.id, f.job, "Released by a worker shutting down").catch(() => undefined);
    }
    this.status = "stopped";
    await stopWorker(this.id);
    this.log("stopped");
  }
}

export { DEFAULT_WORKER_CONFIG };
