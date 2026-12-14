/**
 * Autonomous execution infrastructure (Phase 3.5): background workers,
 * exclusive claiming, leases and stale recovery, retries and dead letters,
 * cancellation, graceful shutdown, pre-execution enforcement (permissions,
 * boundaries, budget, limits, approvals) with audit history, sandboxed build
 * runs, quality review, workspaces and isolation.
 *
 * Sandbox tests marked [real] execute code in the Linux namespace sandbox and
 * are skipped (with the reason) where it cannot be verified. Tests using the
 * SimulatedProvider execute NOTHING; they test orchestration only.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { createOpportunity } from "@/lib/services/opportunities";
import { createVenture } from "@/lib/services/ventures";
import { decideApproval, requestApproval } from "@/lib/services/approvals";
import { buildMvp, cancelJob, generateBlueprint, generateProductDeliverables, getVentureExecution, requestJobApproval, retryJob, runPipeline, startPipeline } from "@/lib/services/venture-execution";
import {
  deleteEnvVar, evaluateSubject, getBuildRun, getExecutionOverview, getJobDetail, getWorkspaceStatus, listBuildRuns, requestBuildRun, reviewEvaluation, upsertEnvVar,
} from "@/lib/services/execution-infra";
import { Worker } from "@/lib/worker/worker";
import { claimJobs, recoverStaleJobs, resolveWorkerPipelines } from "@/lib/worker/queue";
import { NamespaceProvider, SimulatedProvider, setSandboxProviderForTests } from "@/lib/execution/sandbox/providers";
import { containedPath, createWorkspace, destroyWorkspace } from "@/lib/execution/sandbox/workspace";
import { resolveLimits } from "@/lib/execution/sandbox-policy";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const inputs = {
  capabilities: ["Send automatic receipt reminders to clients", "Collect receipts by email forward"],
  entities: ["Client", "Receipt"], nonFunctional: [], platforms: ["Web"], risks: [], launchMilestones: [],
};
const newWorker = (over: Record<string, number> = {}) => new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 10, shutdownGraceMs: 0, ...over } });

async function approvedVenture(ctx: AuthContext, ownerCtx: AuthContext, name: string) {
  const o = (await createOpportunity(ctx, { title: `${name} opportunity`, problemStatement: "A real problem for a real customer.", targetCustomer: "Bookkeepers" })).id;
  const a = (await requestApproval(ctx, { approvalType: "opportunity_approval", title: `Approve ${name}`, proposedAction: "Advance", opportunityId: o })).id;
  await decideApproval(ownerCtx, a, { decision: "approved", comment: "Go" });
  return (await createVenture(ownerCtx, { name, opportunityId: o })).id;
}

async function builtVenture(ctx: AuthContext, ownerCtx: AuthContext, name: string) {
  const id = await approvedVenture(ctx, ownerCtx, name);
  await generateBlueprint(ctx, id, inputs);
  await generateProductDeliverables(ctx, id);
  await buildMvp(ctx, id);
  return id;
}

/** Runs worker ticks until nothing is claimable and nothing is in flight. */
async function runUntilIdle(w: Worker, maxTicks = 20) {
  for (let i = 0; i < maxTicks; i++) {
    const r = await w.tick();
    await w.drain();
    if (!r.claimed.length && w.running === 0) {
      const pending = await svc<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending', 'retry_scheduled') and (next_attempt_at is null or next_attempt_at <= now())`);
      if (!pending[0].n) return;
    }
  }
}

const jobsOf = (pipelineId: string) => svc<{ id: string; stepKey: string; state: string; attempts: number; lockedBy: string | null; lastError: string | null }>(
  `select id, step_key as "stepKey", state, attempts, locked_by as "lockedBy", last_error as "lastError" from public.agent_jobs where pipeline_id = $1 order by created_at`, [pipelineId]);

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Infra");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Other");
});

afterEach(async () => {
  setSandboxProviderForTests(null);
  // Leave no job running between tests.
  await svc(`update public.agent_jobs set state = 'cancelled', locked_by = null, lease_expires_at = null where state in ('running', 'ready', 'pending', 'retry_scheduled', 'awaiting_approval')`);
  await svc(`update public.build_runs set status = 'cancelled' where status in ('queued', 'running')`);
});

// ---------------------------------------------------------------------------
describe("background worker pipelines", () => {
  it("runs a queued pipeline as the person who queued it, recording decisions, attempts and audit history", async () => {
    const vid = await approvedVenture(analyst, owner, "WorkerCo");
    await generateBlueprint(analyst, vid, inputs);
    const { pipelineId } = await startPipeline(analyst, vid, { dispatch: "worker" });
    await expect(runPipeline(analyst, pipelineId)).rejects.toThrow(/background worker/);

    const w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);
    await w.stop();

    const jobs = await jobsOf(pipelineId);
    expect(jobs.map((j) => j.state)).toEqual(Array(6).fill("succeeded"));
    expect(jobs.every((j) => j.attempts === 1 && j.lockedBy === null)).toBe(true);

    const attempts = await svc<{ workerId: string; outcome: string; costStatus: string; costUsd: number | null; provider: string }>(
      `select worker_id as "workerId", outcome, cost_status as "costStatus", cost_usd as "costUsd", provider from public.job_attempts where job_id = any($1::uuid[])`, [jobs.map((j) => j.id)]);
    expect(attempts).toHaveLength(6);
    expect(attempts.every((a) => a.workerId === w.id && a.outcome === "succeeded" && a.costStatus === "no_model_call" && a.provider === "rule_based")).toBe(true);

    const decisions = await svc<{ allowed: boolean; decidedBy: string; actorId: string }>(`select allowed, decided_by as "decidedBy", actor_id as "actorId" from public.execution_decisions where job_id = any($1::uuid[])`, [jobs.map((j) => j.id)]);
    expect(decisions).toHaveLength(6);
    expect(decisions.every((d) => d.allowed && d.decidedBy === `worker:${w.id}` && d.actorId === analyst.userId)).toBe(true);
    const audits = await svc<{ n: number }>(`select count(*)::int as n from public.audit_logs where action = 'execution.allowed' and entity_id = any($1::uuid[])`, [jobs.map((j) => j.id)]);
    expect(audits[0].n).toBe(6);

    // Work was done under the creator's identity (RLS + guards applied).
    const bp = await svc<{ createdBy: string }>(`select created_by as "createdBy" from public.venture_blueprints where venture_id = $1 order by version desc limit 1`, [vid]);
    expect(bp[0].createdBy).toBe(analyst.userId);

    const status = await svc<{ status: string; jobsSucceeded: number }>(`select status, jobs_succeeded as "jobsSucceeded" from public.worker_registrations where id = $1`, [w.id]);
    expect(status[0]).toMatchObject({ status: "stopped", jobsSucceeded: 6 });

    // Detail and overview read models.
    const detail = await getJobDetail(viewer, jobs[0].id);
    expect(detail.attempts[0].workerId).toBe(w.id);
    expect(detail.decisions[0].checks.map((c) => c.key)).toEqual(["permissions", "boundaries", "budget", "limits", "approval"]);
    const ov = await getExecutionOverview(viewer);
    expect(ov.workers).toBeNull(); // infrastructure details are admin-only
    expect((await getExecutionOverview(owner)).workers!.some((x) => x.id === w.id)).toBe(true);
    expect(ov.totals.unknownCostAttempts).toBe(0);
    expect(ov.caveat).toMatch(/not that the venture succeeded/);
  });

  it("never lets two workers run the same job", async () => {
    const vids = await Promise.all(["DupA", "DupB", "DupC"].map((n) => approvedVenture(analyst, owner, n)));
    for (const v of vids) await generateBlueprint(analyst, v, inputs);
    const pipes = [];
    for (const v of vids) pipes.push((await startPipeline(analyst, v, { dispatch: "worker" })).pipelineId);
    await resolveWorkerPipelines();
    // Concurrent claim attempts from many workers.
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => claimJobs(`w-${i}`, 3, { leaseSeconds: 30, perOrgConcurrency: 16 })));
    const ids = results.flat().map((j) => j.id);
    expect(ids.length).toBe(3); // the three ready blueprint jobs
    expect(new Set(ids).size).toBe(ids.length);
    const running = await svc<{ lockedBy: string }>(`select locked_by as "lockedBy" from public.agent_jobs where id = any($1::uuid[])`, [ids]);
    expect(running.every((r) => r.lockedBy)).toBe(true);
    // A second claim finds nothing: already running.
    expect(await claimJobs("w-late", 5, { leaseSeconds: 30, perOrgConcurrency: 16 })).toEqual([]);
  });

  it("two concurrent in-app runs execute each step exactly once", async () => {
    const vid = await approvedVenture(analyst, owner, "TwiceCo");
    await generateBlueprint(analyst, vid, inputs);
    const { pipelineId } = await startPipeline(analyst, vid);
    await Promise.all([runPipeline(analyst, pipelineId), runPipeline(analyst, pipelineId)]);
    const jobs = await jobsOf(pipelineId);
    expect(jobs.every((j) => j.state === "succeeded" && j.attempts === 1)).toBe(true);
    const succ = await svc<{ jobId: string; n: number }>(`select job_id as "jobId", count(*)::int as n from public.job_attempts where job_id = any($1::uuid[]) and outcome = 'succeeded' group by job_id`, [jobs.map((j) => j.id)]);
    expect(succ.every((s) => s.n === 1)).toBe(true);
  });

  it("enforces the per-organization concurrency limit when claiming", async () => {
    const vids = await Promise.all(["CapA", "CapB"].map((n) => approvedVenture(analyst, owner, n)));
    for (const v of vids) { await generateBlueprint(analyst, v, inputs); await startPipeline(analyst, v, { dispatch: "worker" }); }
    await resolveWorkerPipelines();
    const got = await claimJobs("w-cap", 5, { leaseSeconds: 30, perOrgConcurrency: 1 });
    expect(got).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
describe("leases, stale recovery, retries and dead letters", () => {
  it("recovers a job from a dead worker with backoff, dead-letters it after max attempts, and a person can requeue it", async () => {
    const vid = await approvedVenture(analyst, owner, "StaleCo");
    await generateBlueprint(analyst, vid, inputs);
    const { pipelineId } = await startPipeline(analyst, vid, { dispatch: "worker" });
    let t = Date.now();
    for (let attempt = 1; attempt <= 3; attempt++) {
      await resolveWorkerPipelines(new Date(t));
      const [job] = await claimJobs(`dead-${attempt}`, 1, { leaseSeconds: 10, perOrgConcurrency: 5 });
      expect(job.stepKey).toBe("blueprint");
      expect(job.attempts).toBe(attempt);
      // The worker dies: no heartbeat. Its lease expires.
      t += 60_000;
      const rec = await recoverStaleJobs("worker:test", new Date(t));
      expect(rec).toEqual([{ id: job.id, to: attempt < 3 ? "retry_scheduled" : "dead_letter" }]);
      if (attempt < 3) {
        const [row] = await svc<{ next: Date }>(`select next_attempt_at as next from public.agent_jobs where id = $1`, [job.id]);
        expect(row.next.getTime() - t).toBe(30_000 * 2 ** (attempt - 1)); // exponential backoff
        // Not claimable before the backoff elapses.
        await resolveWorkerPipelines(new Date(t));
        expect(await claimJobs("early", 1, { leaseSeconds: 10, perOrgConcurrency: 5 })).toEqual([]);
        t += 30_000 * 2 ** (attempt - 1);
      }
    }
    const [bp] = (await jobsOf(pipelineId));
    expect(bp.state).toBe("dead_letter");
    const lost = await svc<{ n: number }>(`select count(*)::int as n from public.job_attempts where job_id = $1 and outcome = 'lost'`, [bp.id]);
    expect(lost[0].n).toBe(3);
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.audit_logs where action = 'job.dead_lettered' and entity_id = $1`, [bp.id]))[0].n).toBe(1);
    // Dependants are blocked by a dead-lettered dependency.
    await resolveWorkerPipelines();
    expect((await jobsOf(pipelineId)).find((j) => j.stepKey === "product_development")!.state).toBe("blocked");

    // A person requeues it; a healthy worker completes it.
    await retryJob(analyst, bp.id);
    const w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);
    await w.stop();
    expect((await jobsOf(pipelineId)).find((j) => j.stepKey === "blueprint")!.state).toBe("succeeded");
  });

  it("releases in-flight jobs on graceful shutdown without consuming the attempt", async () => {
    setSandboxProviderForTests(new SimulatedProvider("pass", 3000));
    const vid = await builtVenture(analyst, owner, "ShutdownCo");
    const { jobId } = await requestBuildRun(analyst, vid);
    const w = newWorker();
    await w.start({ loop: false });
    const r = await w.tick();
    expect(r.claimed).toEqual([jobId]);
    await w.stop(); // grace 0 → release
    const [job] = await svc<{ state: string; attempts: number; lockedBy: string | null }>(`select state, attempts, locked_by as "lockedBy" from public.agent_jobs where id = $1`, [jobId]);
    expect(job).toMatchObject({ state: "retry_scheduled", attempts: 0, lockedBy: null });
  });

  it("cancels a running job: the worker stops it and its late result is discarded", async () => {
    setSandboxProviderForTests(new SimulatedProvider("pass", 8000));
    const vid = await builtVenture(analyst, owner, "CancelCo");
    const { jobId, buildRunId } = await requestBuildRun(analyst, vid);
    const w = newWorker();
    await w.start({ loop: false });
    expect((await w.tick()).claimed).toEqual([jobId]);
    // End users cannot take or forge a lease.
    await expect(asRaw(analyst, `update public.agent_jobs set locked_by = 'evil' where id = $1`, [jobId])).rejects.toThrow(/background worker/);
    await cancelJob(analyst, jobId);
    const started = Date.now();
    await w.drain();
    expect(Date.now() - started).toBeLessThan(6000); // stopped early via heartbeat
    await w.stop();
    const [job] = await svc<{ state: string }>(`select state from public.agent_jobs where id = $1`, [jobId]);
    expect(job.state).toBe("cancelled");
    const [run] = await svc<{ status: string }>(`select status from public.build_runs where id = $1`, [buildRunId]);
    expect(run.status).toBe("cancelled");
    const att = await svc<{ outcome: string }>(`select outcome from public.job_attempts where job_id = $1`, [jobId]);
    expect(att.map((a) => a.outcome)).toEqual(["cancelled"]);
  });

  it("retries a sandbox crash with backoff and dead-letters it after the last attempt", async () => {
    setSandboxProviderForTests(new SimulatedProvider("throw"));
    const vid = await builtVenture(analyst, owner, "CrashCo");
    const { jobId, buildRunId } = await requestBuildRun(analyst, vid);
    const w = newWorker();
    await w.start({ loop: false });
    await w.tick(); await w.drain();
    let [job] = await svc<{ state: string; attempts: number }>(`select state, attempts from public.agent_jobs where id = $1`, [jobId]);
    expect(job).toMatchObject({ state: "retry_scheduled", attempts: 1 });
    expect((await svc<{ status: string }>(`select status from public.build_runs where id = $1`, [buildRunId]))[0].status).toBe("queued");
    await svc(`update public.agent_jobs set next_attempt_at = now() where id = $1`, [jobId]);
    await w.tick(); await w.drain();
    [job] = await svc<{ state: string; attempts: number }>(`select state, attempts from public.agent_jobs where id = $1`, [jobId]);
    expect(job).toMatchObject({ state: "dead_letter", attempts: 2 });
    expect((await svc<{ status: string }>(`select status from public.build_runs where id = $1`, [buildRunId]))[0].status).toBe("error");
    // A person retries the dead-lettered build: the worker picks it up again with a fresh queued run.
    setSandboxProviderForTests(new SimulatedProvider("pass"));
    expect(await retryJob(analyst, jobId)).toMatchObject({ dispatch: "worker" });
    const runs = await svc<{ id: string; status: string }>(`select id, status from public.build_runs where job_id = $1 order by created_at`, [jobId]);
    expect(runs.map((r) => r.status)).toEqual(["error", "queued"]);
    await w.stop();
    const w2 = newWorker(); // a worker selects its sandbox provider at start
    await w2.start({ loop: false });
    await runUntilIdle(w2);
    [job] = await svc<{ state: string; attempts: number }>(`select state, attempts from public.agent_jobs where id = $1`, [jobId]);
    expect(job.state).toBe("succeeded");
    const after = await svc<{ status: string; executed: boolean }>(`select status, executed from public.build_runs where id = $1`, [runs[1].id]);
    expect(after[0]).toMatchObject({ status: "passed", executed: false }); // simulated: never counted as executed
    await w2.stop();
  });
});

// ---------------------------------------------------------------------------
describe("pre-execution enforcement", () => {
  it("refuses live-model jobs before execution, records the decision and spends nothing", async () => {
    const vid = await approvedVenture(analyst, owner, "LiveCo");
    const { pipelineId } = await startPipeline(analyst, vid, { dispatch: "worker", executor: "live_model" });
    const w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);
    await w.stop();
    const jobs = await jobsOf(pipelineId);
    expect(jobs[0].state).toBe("failed");
    expect(jobs[0].lastError).toMatch(/no model provider/);
    expect(jobs.slice(1).every((j) => j.state === "blocked")).toBe(true);
    const ev = await svc<{ n: number }>(`select count(*)::int as n from public.agent_job_events where job_id = $1 and to_state = 'running'`, [jobs[0].id]);
    expect(ev[0].n).toBe(0); // never ran
    const d = await svc<{ allowed: boolean; checks: { key: string; ok: boolean }[] }>(`select allowed, checks from public.execution_decisions where job_id = $1`, [jobs[0].id]);
    expect(d[0].allowed).toBe(false);
    expect(d[0].checks.find((c) => c.key === "budget")!.ok).toBe(false);
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.cost_events where organization_id = $1`, [owner.orgId]))[0].n).toBe(0);
    // Even the trusted context cannot put a live-model job into running.
    await expect(svc(`update public.agent_jobs set state = 'running' where id = $1`, [jobs[0].id])).rejects.toThrow(/paid AI execution is disabled/);
  });

  it("re-checks the creator's CURRENT membership: a removed member's queued job is refused and dependants block", async () => {
    const temp = await addMember(owner, "analyst");
    const vid = await approvedVenture(temp, owner, "LeaverCo");
    await generateBlueprint(temp, vid, inputs);
    const { pipelineId } = await startPipeline(temp, vid, { dispatch: "worker" });
    await svc(`delete from public.user_roles where user_id = $1 and organization_id = $2`, [temp.userId, owner.orgId]);
    const w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);
    await w.stop();
    const jobs = await jobsOf(pipelineId);
    expect(jobs[0].state).toBe("failed");
    expect(jobs[0].lastError).toMatch(/no longer a member/);
    expect(jobs.slice(1).every((j) => j.state === "blocked")).toBe(true);
    const audit = await svc<{ n: number }>(`select count(*)::int as n from public.audit_logs where action = 'execution.refused' and entity_id = $1`, [jobs[0].id]);
    expect(audit[0].n).toBe(1);
  });

  it("holds approval-gated jobs until a person approves, then runs them", async () => {
    const vid = await approvedVenture(analyst, owner, "GateCo");
    await generateBlueprint(analyst, vid, inputs);
    const { pipelineId } = await startPipeline(analyst, vid, { dispatch: "worker", approvalSteps: ["blueprint"] });
    const w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);
    let jobs = await jobsOf(pipelineId);
    expect(jobs[0].state).toBe("awaiting_approval");
    expect(jobs.slice(1).every((j) => j.state === "pending")).toBe(true);
    // Forcing it to ready does not let a worker run it: the database refuses 'running' without an approved approval.
    await svc(`update public.agent_jobs set state = 'ready' where id = $1`, [jobs[0].id]);
    expect(await claimJobs("sneaky", 1, { leaseSeconds: 10, perOrgConcurrency: 5 })).toEqual([]);
    await svc(`update public.agent_jobs set state = 'awaiting_approval' where id = $1`, [jobs[0].id]);
    const { approvalId } = await requestJobApproval(analyst, jobs[0].id);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "ok" });
    await runUntilIdle(w);
    await w.stop();
    jobs = await jobsOf(pipelineId);
    expect(jobs.every((j) => j.state === "succeeded")).toBe(true);
    const ov = await getExecutionOverview(owner);
    expect(ov.metrics.find((m) => m.agentKey === "venture_blueprint")!.avgApprovalWaitMs).not.toBeNull();
  });

  it("refuses a build when no verified sandbox is available, without faking a result", async () => {
    const prev = process.env.SANDBOX_PROVIDER;
    process.env.SANDBOX_PROVIDER = "none";
    try {
      const vid = await builtVenture(analyst, owner, "NoSandboxCo");
      const { jobId, buildRunId } = await requestBuildRun(analyst, vid);
      const w = newWorker();
      await w.start({ loop: false });
      await w.tick(); await w.drain(); await w.stop();
      const run = await getBuildRun(analyst, buildRunId);
      expect(run).toMatchObject({ status: "refused", executed: false });
      expect(run.reason).toMatch(/No usable sandbox/);
      expect((await svc<{ state: string }>(`select state from public.agent_jobs where id = $1`, [jobId]))[0].state).toBe("failed");
      const d = await svc<{ checks: { key: string; ok: boolean }[] }>(`select checks from public.execution_decisions where job_id = $1`, [jobId]);
      expect(d[0].checks.find((c) => c.key === "sandbox")!.ok).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.SANDBOX_PROVIDER; else process.env.SANDBOX_PROVIDER = prev;
    }
  });
});

// ---------------------------------------------------------------------------
describe("build runs, database guards and isolation", () => {
  it("records simulated runs as NOT executed and never as a real test run", async () => {
    setSandboxProviderForTests(new SimulatedProvider("pass"));
    const vid = await builtVenture(analyst, owner, "SimCo");
    const { buildRunId } = await requestBuildRun(analyst, vid);
    await expect(requestBuildRun(analyst, vid)).rejects.toThrow(/already queued/);
    const w = newWorker();
    await w.start({ loop: false });
    await w.tick(); await w.drain(); await w.stop();
    const run = await getBuildRun(analyst, buildRunId);
    expect(run).toMatchObject({ provider: "simulated", executed: false });
    expect(run.quality[0].dimensions.find((d) => d.key === "technical_validity")!.status).toBe("not_assessed");
    // The database refuses a simulated run marked as executed.
    await expect(svc(`update public.build_runs set executed = true where id = $1`, [buildRunId])).rejects.toThrow();
  });

  it("guards build runs, attempts, decisions and evaluations against end-user tampering", async () => {
    const vid = await builtVenture(analyst, owner, "GuardCo");
    const [p] = await svc<{ id: string }>(`select id from public.venture_projects where venture_id = $1`, [vid]);
    await expect(asRaw(analyst, `insert into public.build_runs (organization_id, venture_id, project_id, build_number, status, executed, provider) values ($1,$2,$3,1,'passed',true,'namespace')`, [owner.orgId, vid, p.id]))
      .rejects.toThrow(/sandbox worker/);
    const { buildRunId, jobId } = await requestBuildRun(analyst, vid);
    await expect(asRaw(analyst, `update public.build_runs set status = 'passed' where id = $1`, [buildRunId])).rejects.toThrow(/sandbox worker/);
    await expect(asRaw(analyst, `insert into public.job_attempts (organization_id, job_id, venture_id, attempt, outcome, started_at, finished_at, duration_ms, provider, cost_status, cost_usd) values ($1,$2,$3,1,'succeeded',now(),now(),0,'openai','actual',0)`, [owner.orgId, jobId, vid]))
      .rejects.toThrow(/execution runtime/);
    await expect(asRaw(analyst, `insert into public.execution_decisions (organization_id, venture_id, job_id, action, allowed, reason, actor_id, decided_by) values ($1,$2,$3,'sandbox_build',true,'x',$4,'worker:fake-1')`, [owner.orgId, vid, jobId, analyst.userId]))
      .rejects.toThrow(/own execution decisions/);
    await expect(asRaw(viewer, `select * from public.worker_registrations`)).rejects.toThrow();
    // Viewers cannot queue builds; outsiders cannot see them.
    await expect(requestBuildRun(viewer, vid)).rejects.toThrow();
    await expect(getBuildRun(outsider, buildRunId)).rejects.toThrow(/not found/i);
    expect(await listBuildRuns(outsider, vid)).toEqual([]);
    await expect(getJobDetail(outsider, jobId)).rejects.toThrow(/not found/i);
    expect((await getExecutionOverview(outsider)).queue.some((q) => q.id === jobId)).toBe(false);
  });

  it("evaluates quality by rules and lets only the signed-in reviewer decide", async () => {
    const vid = await builtVenture(analyst, owner, "QualityCo");
    const ex = await getVentureExecution(analyst, vid);
    const stories = ex.deliverables.find((d) => d.kind === "user_stories")!;
    const ev = await evaluateSubject(analyst, vid, { subjectType: "deliverable", subjectId: stories.id });
    expect(ev.result.dimensions).toHaveLength(8);
    const bpEval = await evaluateSubject(analyst, vid, { subjectType: "blueprint", subjectId: ex.blueprint!.id });
    // Rule-based evaluation never counts assumptions, hypotheses or templates as evidence.
    const items = (ex.blueprint!.content as { sections: { items: { basis: string; source?: string }[] }[] }).sections.flatMap((x) => x.items);
    const backed = items.filter((i) => ["record", "computed"].includes(i.basis) || (i.basis === "research_backed" && i.source)).length;
    expect(bpEval.result.dimensions.find((d) => d.key === "evidence_quality")!.score).toBeCloseTo(backed / items.length, 2);
    await expect(reviewEvaluation(analyst, ev.id, { decision: "rejected" })).rejects.toThrow(/Say what needs to change/);
    // Nobody can record a review on someone else's behalf, and agents cannot review at all.
    await expect(asRaw(analyst, `update public.quality_evaluations set review_status = 'accepted', reviewed_by = $2, reviewed_at = now() where id = $1`, [ev.id, owner.userId])).rejects.toThrow(/signed-in reviewer/);
    await expect(svc(`update public.quality_evaluations set review_status = 'accepted', reviewed_by = $2, reviewed_at = now() where id = $1`, [ev.id, owner.userId])).rejects.toThrow(/signed-in reviewer/);
    await expect(asRaw(analyst, `insert into public.quality_evaluations (organization_id, venture_id, subject_type, subject_id, evaluator, verdict) values ($1,$2,'blueprint',$3,'agent_live','acceptable')`, [owner.orgId, vid, ex.blueprint!.id])).rejects.toThrow(/agent runtime/);
    await expect(asRaw(analyst, `update public.quality_evaluations set overall = 1 where id = $1`, [ev.id])).rejects.toThrow(/immutable/);
    await reviewEvaluation(analyst, ev.id, { decision: "needs_revision", note: "Cover FR-2 too" });
    await expect(reviewEvaluation(owner, ev.id, { decision: "accepted" })).rejects.toThrow(/already been reviewed/);
    const ws = await getWorkspaceStatus(viewer, vid);
    expect(ws.evaluations.find((e) => e.id === ev.id)).toMatchObject({ reviewStatus: "needs_revision" });
  });

  it("records environment variable names only, never values", async () => {
    const vid = await builtVenture(analyst, owner, "EnvCo");
    await expect(upsertEnvVar(analyst, vid, { name: "STRIPE_KEY", value: "x" })).rejects.toThrow(/Never enter a value/);
    const fake = ["sk", "live", "Q".repeat(24)].join("_");
    await expect(upsertEnvVar(analyst, vid, { name: "STRIPE_KEY", description: `use ${fake}` })).rejects.toThrow(/value or secret/);
    await expect(upsertEnvVar(analyst, vid, { name: "bad-name" })).rejects.toThrow();
    const { id } = await upsertEnvVar(analyst, vid, { name: "STRIPE_KEY", description: "Payments API key (held in the secret manager)", isSecret: true });
    const cols = await svc<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'project_env_vars'`);
    expect(cols.map((c) => c.column_name)).not.toContain("value");
    const ws = await getWorkspaceStatus(analyst, vid);
    expect(ws.envVars.map((e) => e.name)).toEqual(["STRIPE_KEY"]);
    expect(ws.builds[0]).toMatchObject({ buildNumber: 1 });
    expect(ws.builds[0].code).toBeGreaterThan(0);
    await expect(deleteEnvVar(analyst, id)).rejects.toThrow();
    await deleteEnvVar(owner, id);
  });
});

// ---------------------------------------------------------------------------
describe("workspace containment", () => {
  it("refuses paths that escape the run workspace and deletes only run directories", () => {
    const root = `/var/tmp/ventureos-sandbox-test-${process.pid}`;
    const id = randomUUID();
    for (const bad of ["../x.js", "/etc/passwd", "src/../../x", "a//b.js", "src/x.exe"]) {
      expect(() => createWorkspace(randomUUID(), [{ path: bad, content: "" }], { root })).toThrow(/Refused path/);
    }
    const ws = createWorkspace(id, [{ path: "src/a.js", content: "export const a = 1;\n" }, { path: "test/a.test.js", content: "" }], { root });
    expect(ws.dir).toBe(`${root}/runs/${id}`);
    expect(() => containedPath(ws.dir, "../../escape.js")).toThrow();
    expect(ws.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(() => destroyWorkspace({ dir: root })).toThrow(/not a run workspace/);
    destroyWorkspace(ws);
    expect(existsSync(ws.dir)).toBe(false);
    expect(readdirSync(`${root}/runs`)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
const ns = new NamespaceProvider();
const nsAvailable = await ns.detect();

describe.skipIf(!nsAvailable.available)(`[real] Linux namespace sandbox${nsAvailable.available ? "" : ` — skipped: ${nsAvailable.reason}`}`, () => {
  it("runs the generated MVP's tests for real through the worker, then deletes the workspace", async () => {
    const vid = await builtVenture(analyst, owner, "RealBuildCo");
    const { buildRunId } = await requestBuildRun(analyst, vid);
    const w = newWorker();
    await w.start({ loop: false });
    await w.tick(); await w.drain(); await w.stop();
    const run = await getBuildRun(analyst, buildRunId);
    expect(run).toMatchObject({ status: "passed", executed: true, provider: "namespace", network: "none" });
    expect(run.testSummary!.tests).toBeGreaterThan(5);
    expect(run.testSummary!.failed).toBe(0);
    expect(run.workspaceSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(run.commands.length).toBeGreaterThan(4);
    expect(existsSync(`/var/tmp/ventureos-sandbox/runs/${buildRunId}`)).toBe(false);
    expect(run.quality[0].verdict).toBe("acceptable");
    // A completed build is execution evidence, not a business outcome.
    expect(run.note).toMatch(/not that the product works for customers/);
  });

  it("holds every boundary against hostile test code", async () => {
    // A fake credential in the worker's own environment must never reach the sandbox.
    const secretName = ["SUPABASE", "SERVICE", "ROLE", "KEY"].join("_");
    const secretValue = ["eyJ", "A".repeat(20), ".eyJ", "B".repeat(20), ".", "C".repeat(20)].join("");
    const prev = process.env[secretName];
    process.env[secretName] = secretValue;
    const hostile = `import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { spawn } from "node:child_process";
import net from "node:net";
test("no secrets in the environment", () => { assert.equal(process.env[${JSON.stringify(secretName)}], undefined); assert.deepEqual(Object.keys(process.env).filter((k) => /SECRET|TOKEN|KEY|PASSWORD|DATABASE|SUPABASE/i.test(k)), []); });
test("not root, no capabilities", () => { assert.notEqual(process.getuid(), 0); assert.match(readFileSync("/proc/self/status", "utf8"), /CapEff:\\s+0+\\n/); });
test("application files are hidden", () => { assert.equal(existsSync(${JSON.stringify(process.cwd() + "/package.json")}), false); assert.equal(existsSync("/var/tmp/ventureos-sandbox/runs"), false); });
test("other processes are invisible", () => { const pids = readdirSync("/proc").filter((x) => /^\\d+$/.test(x)); assert.ok(pids.length < 15, String(pids.length)); });
test("cannot write outside the workspace", () => { assert.throws(() => writeFileSync("/etc/ventureos-pwned", "x")); assert.throws(() => writeFileSync("/usr/pwned", "x")); });
test("no network", async () => {
  await assert.rejects(new Promise((res, rej) => { const s = net.connect({ host: "1.1.1.1", port: 80, timeout: 2000 }, () => { s.destroy(); res(); }); s.on("error", rej); s.on("timeout", () => { s.destroy(); rej(new Error("timeout")); }); }));
});
test("process limit holds", async () => {
  let errors = 0;
  const kids = [];
  for (let i = 0; i < 100; i++) { try { const c = spawn("/bin/sleep", ["5"], { stdio: "ignore" }); c.on("error", () => { errors++; }); kids.push(c); } catch { errors++; } }
  await new Promise((r) => setTimeout(r, 500));
  for (const k of kids) if (k.pid) { try { process.kill(k.pid, "SIGKILL"); } catch {} }
  assert.ok(errors > 0, "spawned 100 processes");
});
test("prints a secret-shaped string (must be redacted from stored output)", () => { console.log(${JSON.stringify(["ghp", "Z".repeat(30)].join("_"))}); });
`;
    const id = randomUUID();
    const ws = createWorkspace(id, [{ path: "test/hostile.test.js", content: hostile }]);
    try {
      const r = await ns.run(ws, { preset: "unit_tests", argv: ["node", "--test", "--test-reporter=tap", "test/hostile.test.js"], label: "hostile" }, resolveLimits({ maxProcesses: 32, timeoutMs: 30_000 }));
      expect(r.tests, r.stdout + r.stderr).toMatchObject({ parsed: true, tests: 8, passed: 8, failed: 0 });
      expect(r.stdout).not.toContain(secretValue);
      expect(r.stdout).not.toContain(["ghp", "Z".repeat(30)].join("_"));
      expect(r.redactions).toBeGreaterThan(0);
    } finally {
      destroyWorkspace(ws);
      if (prev === undefined) delete process.env[secretName]; else process.env[secretName] = prev;
    }
  }, 60_000);

  it("kills runaway code at the time limit, stops memory exhaustion and caps output", async () => {
    const ws = createWorkspace(randomUUID(), [
      { path: "test/spin.test.js", content: `import { test } from "node:test";\ntest("spin", () => { for (;;) {} });\n` },
      { path: "test/memory.test.js", content: `import { test } from "node:test";\ntest("hog", () => { const a = []; for (;;) a.push(new Array(1e6).fill(1)); });\n` },
      { path: "test/noisy.test.js", content: `import { test } from "node:test";\ntest("noisy", () => { for (let i = 0; i < 400; i++) console.log("y".repeat(1000)); });\n` },
    ]);
    try {
      const spin = await ns.run(ws, { preset: "unit_tests", argv: ["node", "--test", "--test-reporter=tap", "test/spin.test.js"], label: "spin" }, resolveLimits({ timeoutMs: 3000 }));
      expect(spin.status).toBe("timed_out");
      expect(spin.durationMs).toBeLessThan(10_000);
      const hog = await ns.run(ws, { preset: "unit_tests", argv: ["node", "--test", "--test-reporter=tap", "test/memory.test.js"], label: "hog" }, resolveLimits({ timeoutMs: 20_000, memoryMb: 512 }));
      expect(hog.status).toBe("failed");
      expect(hog.tests?.passed ?? 0).toBe(0); // killed by the memory limit, never passed
      const noisy = await ns.run(ws, { preset: "unit_tests", argv: ["node", "--test", "--test-reporter=tap", "test/noisy.test.js"], label: "noisy" }, resolveLimits({ maxOutputBytes: 4096 }));
      expect(Buffer.byteLength(noisy.stdout)).toBeLessThanOrEqual(4096);
      expect(noisy.truncatedBytes).toBeGreaterThan(100_000);
    } finally {
      destroyWorkspace(ws);
    }
  }, 60_000);

  it("refuses commands outside the allow-list even if a caller asks", async () => {
    const ws = createWorkspace(randomUUID(), [{ path: "src/a.js", content: "export {};\n" }]);
    try {
      const r = await ns.run(ws, { preset: "syntax_check", argv: ["node", "-e", "require('fs').writeFileSync('/mnt/work/x','y')"], label: "eval" }, resolveLimits());
      expect(r.status).toBe("refused");
      expect(existsSync(`${ws.dir}/x`)).toBe(false);
    } finally {
      destroyWorkspace(ws);
    }
  });
});
