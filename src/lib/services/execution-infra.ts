/**
 * Execution infrastructure — services (Phase 3.5).
 *
 * The web application QUEUES work here; it never executes generated code.
 * Sandbox build runs are carried out by a background worker process
 * (`npm run worker`) with a verified sandbox provider. Reads are
 * organization-scoped through row-level security; worker registrations are
 * infrastructure data and are shown to admins only.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { getDb } from "@/lib/db";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";
import { DEFAULT_LIMITS, planCommands } from "@/lib/execution/sandbox-policy";
import { jobTimeoutSeconds, effectiveWorkerStatus, DEFAULT_WORKER_CONFIG, type WorkerStatus } from "@/lib/execution/worker-policy";
import { evaluateBlueprint, evaluateDeliverable, requirementIdsOf, QUALITY_CAVEAT, type QualityResult } from "@/lib/execution/quality";
import { agentMetrics, approvalWaitMs, OBSERVABILITY_CAVEAT, workerUtilization, type AttemptRow, type JobFacts } from "@/lib/execution/observability";
import { scanForSecrets } from "@/lib/venture/artifacts";
import type { Blueprint } from "@/lib/venture/blueprint";

export const BUILD_RUN_NOTE = "Build runs execute the stored build's code and tests in an isolated sandbox on a background worker, with no network and no access to application secrets. A passing run shows the generated scaffold's tests passed — not that the product works for customers.";

// ---------------------------------------------------------------------------
// Sandbox build runs
// ---------------------------------------------------------------------------
export async function requestBuildRun(ctx: AuthContext, ventureId: string): Promise<{ buildRunId: string; jobId: string }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await one<{ id: string; name: string }>(tx, `select id, name from public.ventures where id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!v) throw notFound("Venture");
    const p = await one<{ id: string; buildNumber: number }>(tx, `select id, build_number as "buildNumber" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!p || p.buildNumber < 1) throw validationError("Build the MVP package first: there is no build to run.");
    const paths = await tx.query<{ path: string }>(`select path from public.project_artifacts where project_id = $1 and build_number = $2`, [p.id, p.buildNumber]);
    if (!planCommands(paths.map((x) => x.path)).some((c) => c.preset === "unit_tests")) {
      throw validationError(`Build ${p.buildNumber} has no runnable tests. Rebuild the MVP package to generate the runnable scaffold.`);
    }
    const open = await one(tx, `select 1 from public.build_runs where venture_id = $1 and organization_id = $2 and status in ('queued', 'running')`, [ventureId, ctx.orgId]);
    if (open) throw validationError("A build run is already queued or running for this venture.");
    const pipelineId = randomUUID();
    const job = await one<{ id: string }>(tx,
      `insert into public.agent_jobs (organization_id, venture_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, requires_approval, max_attempts, created_by, dispatch, timeout_seconds)
       values ($1,$2,$3,'sandbox_build','mvp_factory',$4,'{}','pending','rule_based',false,2,$5,'worker',$6) returning id`,
      [ctx.orgId, ventureId, pipelineId, `Sandbox build ${p.buildNumber}`, ctx.userId, jobTimeoutSeconds("sandbox_build")]);
    const run = await one<{ id: string }>(tx,
      `insert into public.build_runs (organization_id, venture_id, project_id, build_number, job_id, status, limits, requested_by)
       values ($1,$2,$3,$4,$5,'queued',$6::jsonb,$7) returning id`,
      [ctx.orgId, ventureId, p.id, p.buildNumber, job!.id, JSON.stringify(DEFAULT_LIMITS), ctx.userId]);
    await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,null,'pending',$4,$5::jsonb,$6)`,
      [ctx.orgId, job!.id, ventureId, `Queued sandbox build of build ${p.buildNumber} for a background worker`, JSON.stringify({ buildRunId: run!.id }), ctx.userId]);
    await audit(tx, ctx, { action: "build_run.requested", entityType: "build_run", entityId: run!.id, summary: `Queued a sandbox build run of "${v.name}" build ${p.buildNumber}`, metadata: { jobId: job!.id, buildNumber: p.buildNumber } });
    return { buildRunId: run!.id, jobId: job!.id };
  });
}

const BUILD_RUN_COLUMNS = `r.id, r.venture_id as "ventureId", r.project_id as "projectId", r.build_number as "buildNumber", r.job_id as "jobId", r.status, r.executed, r.provider,
  r.network, r.limits, r.test_summary as "testSummary", r.reason, r.workspace_sha256 as "workspaceSha256", r.files, r.worker_id as "workerId",
  r.started_at as "startedAt", r.finished_at as "finishedAt", r.created_at as "createdAt", coalesce(u.full_name, u.email) as "requestedByName"`;

export interface BuildRunRow {
  id: string; ventureId: string; projectId: string; buildNumber: number; jobId: string | null; status: string; executed: boolean; provider: string | null;
  network: string; limits: Record<string, unknown>; testSummary: { tests: number; passed: number; failed: number; skipped: number; failures: string[] } | null;
  reason: string | null; workspaceSha256: string | null; files: number | null; workerId: string | null; startedAt: Date | null; finishedAt: Date | null; createdAt: Date; requestedByName: string | null;
}

export async function listBuildRuns(ctx: AuthContext, ventureId: string): Promise<BuildRunRow[]> {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  return asUser(ctx, (tx) => tx.query<BuildRunRow>(
    `select ${BUILD_RUN_COLUMNS} from public.build_runs r left join public.users u on u.id = r.requested_by
      where r.venture_id = $1 and r.organization_id = $2 order by r.created_at desc limit 30`, [ventureId, ctx.orgId]));
}

export async function getBuildRun(ctx: AuthContext, runId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, runId);
  return asUser(ctx, async (tx) => {
    const r = await one<BuildRunRow & { commands: unknown[]; ventureName: string }>(tx,
      `select ${BUILD_RUN_COLUMNS}, r.commands, v.name as "ventureName" from public.build_runs r left join public.users u on u.id = r.requested_by
         join public.ventures v on v.id = r.venture_id where r.id = $1 and r.organization_id = $2`, [runId, ctx.orgId]);
    if (!r) throw notFound("Build run");
    const quality = await tx.query<EvaluationRow>(`${EVAL_SELECT} where e.subject_type = 'build_run' and e.subject_id = $1 and e.organization_id = $2 order by e.created_at desc`, [runId, ctx.orgId]);
    return { ...r, quality, note: BUILD_RUN_NOTE };
  });
}

// ---------------------------------------------------------------------------
// Quality evaluations and human review
// ---------------------------------------------------------------------------
const EVAL_SELECT = `select e.id, e.venture_id as "ventureId", e.subject_type as "subjectType", e.subject_id as "subjectId", e.evaluator, e.dimensions,
  e.overall::float8 as overall, e.verdict, e.review_status as "reviewStatus", coalesce(u.full_name, u.email) as "reviewedByName", e.reviewed_at as "reviewedAt",
  e.review_note as "reviewNote", e.created_at as "createdAt"
  from public.quality_evaluations e left join public.users u on u.id = e.reviewed_by`;
export interface EvaluationRow {
  id: string; ventureId: string; subjectType: string; subjectId: string; evaluator: string; dimensions: QualityResult["dimensions"]; overall: number | null;
  verdict: string; reviewStatus: string; reviewedByName: string | null; reviewedAt: Date | null; reviewNote: string | null; createdAt: Date;
}

const evaluateSchema = z.object({ subjectType: z.enum(["deliverable", "blueprint"]), subjectId: uuid });

/** Rule-based evaluation of a deliverable or blueprint. Starts pending human review. */
export async function evaluateSubject(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string; result: QualityResult }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(evaluateSchema, input);
  return asUser(ctx, async (tx) => {
    const bp = await one<{ id: string; content: Blueprint; version: number }>(tx,
      `select id, content, version from public.venture_blueprints where venture_id = $1 and organization_id = $2 order by version desc limit 1`, [ventureId, ctx.orgId]);
    let result: QualityResult;
    if (d.subjectType === "blueprint") {
      const b = await one<{ content: Blueprint }>(tx, `select content from public.venture_blueprints where id = $1 and venture_id = $2 and organization_id = $3`, [d.subjectId, ventureId, ctx.orgId]);
      if (!b) throw notFound("Blueprint");
      result = evaluateBlueprint(b.content);
    } else {
      const del = await one<{ kind: string; category: "product" | "operations"; content: { sections: { heading: string; body: string }[]; data?: unknown; missing: string[] }; bodyMd: string; blueprintVersion: number | null }>(tx,
        `select d.kind, d.category, d.content, d.body_md as "bodyMd", b.version as "blueprintVersion" from public.venture_deliverables d left join public.venture_blueprints b on b.id = d.blueprint_id
          where d.id = $1 and d.venture_id = $2 and d.organization_id = $3`, [d.subjectId, ventureId, ctx.orgId]);
      if (!del) throw notFound("Deliverable");
      const fr = await one<{ content: { data?: unknown } }>(tx,
        `select content from public.venture_deliverables where venture_id = $1 and organization_id = $2 and kind = 'functional_requirements' order by version desc limit 1`, [ventureId, ctx.orgId]);
      result = evaluateDeliverable(del, { blueprint: bp?.content ?? null, requirementIds: requirementIdsOf(fr?.content?.data) });
    }
    const row = await one<{ id: string }>(tx,
      `insert into public.quality_evaluations (organization_id, venture_id, subject_type, subject_id, evaluator, dimensions, overall, verdict, created_by)
       values ($1,$2,$3,$4,'rule_based',$5::jsonb,$6,$7,$8) returning id`,
      [ctx.orgId, ventureId, d.subjectType, d.subjectId, JSON.stringify(result.dimensions), result.overall, result.verdict, ctx.userId]);
    await audit(tx, ctx, { action: "quality.evaluated", entityType: d.subjectType, entityId: d.subjectId, summary: `Rule-based quality evaluation: ${result.verdict.replace(/_/g, " ")}${result.overall != null ? ` (${Math.round(result.overall * 100)}%)` : ""}`, metadata: { evaluationId: row!.id } });
    return { id: row!.id, result };
  });
}

const reviewSchema = z.object({ decision: z.enum(["accepted", "needs_revision", "rejected"]), note: z.string().trim().max(4000).optional() });

/** A person records a review decision. Only the signed-in reviewer can (database-enforced). */
export async function reviewEvaluation(ctx: AuthContext, evaluationId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, evaluationId);
  const d = parse(reviewSchema, input);
  if (d.decision !== "accepted" && !d.note) throw validationError("Say what needs to change.", { note: ["Required when asking for a revision or rejecting"] });
  if (d.note && scanForSecrets(d.note).length) throw validationError("The note looks like it contains a secret. Remove it.");
  await asUser(ctx, async (tx) => {
    const e = await one<{ reviewStatus: string; subjectType: string; subjectId: string }>(tx,
      `select review_status as "reviewStatus", subject_type as "subjectType", subject_id as "subjectId" from public.quality_evaluations where id = $1 and organization_id = $2`, [evaluationId, ctx.orgId]);
    if (!e) throw notFound("Evaluation");
    if (e.reviewStatus !== "pending_review") throw validationError("This evaluation has already been reviewed. Record a new evaluation to review again.");
    await tx.query(`update public.quality_evaluations set review_status = $3, reviewed_by = $4, reviewed_at = now(), review_note = $5 where id = $1 and organization_id = $2`,
      [evaluationId, ctx.orgId, d.decision, ctx.userId, d.note ?? null]);
    await audit(tx, ctx, { action: "quality.reviewed", entityType: e.subjectType, entityId: e.subjectId, summary: `Review: ${d.decision.replace(/_/g, " ")}`, metadata: { evaluationId } });
  });
}

export async function listEvaluations(ctx: AuthContext, ventureId: string): Promise<EvaluationRow[]> {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  return asUser(ctx, (tx) => tx.query<EvaluationRow>(`${EVAL_SELECT} where e.venture_id = $1 and e.organization_id = $2 order by e.created_at desc limit 50`, [ventureId, ctx.orgId]));
}

// ---------------------------------------------------------------------------
// Environment variable NAMES (values are never accepted or stored)
// ---------------------------------------------------------------------------
const envSchema = z.object({
  name: z.string().trim().regex(/^[A-Z][A-Z0-9_]{1,63}$/, "Use UPPER_SNAKE_CASE, 2–64 characters"),
  description: z.string().trim().max(500).default(""),
  required: z.boolean().default(true),
  isSecret: z.boolean().default(false),
}).strict();

export async function listEnvVars(ctx: AuthContext, ventureId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  return asUser(ctx, (tx) => tx.query<{ id: string; name: string; description: string; required: boolean; isSecret: boolean }>(
    `select id, name, description, required, is_secret as "isSecret" from public.project_env_vars where venture_id = $1 and organization_id = $2 order by name`, [ventureId, ctx.orgId]));
}

export async function upsertEnvVar(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  if (input && typeof input === "object" && "value" in input) throw validationError("Only variable names are recorded. Never enter a value here.");
  const d = parse(envSchema, input);
  if (scanForSecrets(d.description).length || /=\s*\S/.test(d.description)) throw validationError("The description looks like it contains a value or secret. Describe the variable instead.");
  return asUser(ctx, async (tx) => {
    const p = await one<{ id: string }>(tx, `select id from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!p) throw validationError("Build the MVP package first: there is no project workspace yet.");
    const row = await one<{ id: string }>(tx,
      `insert into public.project_env_vars (organization_id, venture_id, project_id, name, description, required, is_secret, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (project_id, name) do update set description = excluded.description, required = excluded.required, is_secret = excluded.is_secret
       returning id`, [ctx.orgId, ventureId, p.id, d.name, d.description, d.required, d.isSecret, ctx.userId]);
    await audit(tx, ctx, { action: "env_var.recorded", entityType: "venture", entityId: ventureId, summary: `Recorded environment variable name ${d.name}${d.isSecret ? " (secret; value held outside VentureOS)" : ""}` });
    return { id: row!.id };
  });
}

export async function deleteEnvVar(ctx: AuthContext, envVarId: string): Promise<void> {
  authorize(ctx, "venture.write");
  parse(uuid, envVarId);
  await asUser(ctx, async (tx) => {
    const r = await one<{ name: string; ventureId: string }>(tx, `delete from public.project_env_vars where id = $1 and organization_id = $2 returning name, venture_id as "ventureId"`, [envVarId, ctx.orgId]);
    if (!r) throw notFound("Environment variable");
    await audit(tx, ctx, { action: "env_var.removed", entityType: "venture", entityId: r.ventureId, summary: `Removed environment variable name ${r.name}` });
  });
}

// ---------------------------------------------------------------------------
// Workspace status (one venture)
// ---------------------------------------------------------------------------
export async function getWorkspaceStatus(ctx: AuthContext, ventureId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  const [runs, envVars, evaluations] = [await listBuildRuns(ctx, ventureId), await listEnvVars(ctx, ventureId), await listEvaluations(ctx, ventureId)];
  return asUser(ctx, async (tx) => {
    const project = await one<{ id: string; name: string; status: string; buildNumber: number }>(tx,
      `select id, name, status, build_number as "buildNumber" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    const builds = project ? await tx.query<{ buildNumber: number; files: number; bytes: number; code: number; tests: number; createdAt: Date }>(
      `select build_number as "buildNumber", count(*)::int as files, sum(bytes)::int as bytes, count(*) filter (where kind = 'code')::int as code,
              count(*) filter (where kind = 'test_spec')::int as tests, min(created_at) as "createdAt"
         from public.project_artifacts where project_id = $1 group by build_number order by build_number desc limit 20`, [project.id]) : [];
    const tasks = project ? await one<{ total: number; done: number; blocked: number }>(tx,
      `select count(*)::int as total, count(*) filter (where status = 'done')::int as done, count(*) filter (where status = 'blocked')::int as blocked from public.project_tasks where project_id = $1`, [project.id]) : null;
    const history = await tx.query<{ id: string; stepKey: string; label: string; state: string; dispatch: string; attempts: number; createdAt: Date; finishedAt: Date | null }>(
      `select id, step_key as "stepKey", label, state, dispatch, attempts, created_at as "createdAt", finished_at as "finishedAt"
         from public.agent_jobs where venture_id = $1 and organization_id = $2 order by created_at desc limit 40`, [ventureId, ctx.orgId]);
    const latestRun = runs.find((r) => r.buildNumber === project?.buildNumber) ?? null;
    return { project, builds, tasks, envVars, runs, latestRun, evaluations, history, note: BUILD_RUN_NOTE, qualityCaveat: QUALITY_CAVEAT };
  });
}

// ---------------------------------------------------------------------------
// Observability (organization)
// ---------------------------------------------------------------------------
export interface WorkerView { id: string; status: WorkerStatus; concurrency: number; inFlight: number; jobsSucceeded: number; jobsFailed: number; heartbeatAt: Date; startedAt: Date; utilization: number | null; sandbox: { provider: string | null; available: boolean; executes: boolean; reason: string } | null; version: string }

/** Worker registrations are infrastructure: admins see them; others see only counts. */
async function workers(ctx: AuthContext): Promise<{ list: WorkerView[] | null; active: number }> {
  const rows = await (await getDb()).withService((tx) => tx.query<{ id: string; status: WorkerStatus; concurrency: number; inFlight: number; jobsSucceeded: number; jobsFailed: number; heartbeatAt: Date; startedAt: Date; stoppedAt: Date | null; busyMs: string; capabilities: { sandbox?: WorkerView["sandbox"] }; version: string }>(
    `select id, status, concurrency, in_flight as "inFlight", jobs_succeeded as "jobsSucceeded", jobs_failed as "jobsFailed", heartbeat_at as "heartbeatAt",
            started_at as "startedAt", stopped_at as "stoppedAt", busy_ms::text as "busyMs", capabilities, version
       from public.worker_registrations where coalesce(stopped_at, heartbeat_at) > now() - interval '7 days' order by heartbeat_at desc limit 50`));
  const now = new Date();
  const list = rows.map((w) => ({
    id: w.id, status: effectiveWorkerStatus(w, now, DEFAULT_WORKER_CONFIG.workerStaleSeconds), concurrency: w.concurrency, inFlight: w.inFlight,
    jobsSucceeded: w.jobsSucceeded, jobsFailed: w.jobsFailed, heartbeatAt: w.heartbeatAt, startedAt: w.startedAt, version: w.version,
    utilization: workerUtilization(Number(w.busyMs), (w.stoppedAt ?? now).getTime() - w.startedAt.getTime(), w.concurrency),
    sandbox: w.capabilities?.sandbox ?? null,
  }));
  return { list: can(ctx.role, "settings.manage") ? list : null, active: list.filter((w) => w.status === "active" || w.status === "draining").length };
}

export async function getExecutionOverview(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  const w = await workers(ctx);
  return asUser(ctx, async (tx) => {
    const states = await tx.query<{ state: string; n: number }>(`select state, count(*)::int as n from public.agent_jobs where organization_id = $1 group by state`, [ctx.orgId]);
    const queue = await tx.query<QueueRow>(
      `${QUEUE_SELECT} where j.organization_id = $1 and j.state in ('pending', 'ready', 'running', 'retry_scheduled', 'awaiting_approval', 'blocked')
        order by j.state = 'running' desc, j.priority desc, j.created_at limit 50`, [ctx.orgId]);
    const problems = await tx.query<QueueRow>(`${QUEUE_SELECT} where j.organization_id = $1 and j.state in ('failed', 'dead_letter') order by j.updated_at desc limit 30`, [ctx.orgId]);
    const attempts = await tx.query<AttemptRow & { createdAt: Date }>(
      `select j.agent_key as "agentKey", j.step_key as "stepKey", a.outcome, a.duration_ms as "durationMs", a.provider, a.model, a.tokens_in as "tokensIn",
              a.tokens_out as "tokensOut", a.cost_usd::float8 as "costUsd", a.cost_status as "costStatus", a.worker_id as "workerId", a.created_at as "createdAt"
         from public.job_attempts a join public.agent_jobs j on j.id = a.job_id where a.organization_id = $1 order by a.created_at desc limit 2000`, [ctx.orgId]);
    const jobRows = await tx.query<{ id: string; agentKey: string; attempts: number; state: string }>(
      `select id, agent_key as "agentKey", attempts, state from public.agent_jobs where organization_id = $1 order by created_at desc limit 1000`, [ctx.orgId]);
    const events = jobRows.length ? await tx.query<{ jobId: string; fromState: string | null; toState: string; createdAt: Date; actorId: string | null }>(
      `select job_id as "jobId", from_state as "fromState", to_state as "toState", created_at as "createdAt", actor_id as "actorId"
         from public.agent_job_events where job_id = any ($1::uuid[]) order by created_at, id`, [jobRows.map((j) => j.id)]) : [];
    const facts: JobFacts[] = jobRows.map((j) => {
      const ev = events.filter((e) => e.jobId === j.id);
      // Human intervention: a person retried, cancelled, or requested an approval for the job.
      const human = ev.filter((e) => e.actorId && e.fromState != null && (e.toState === "pending" || e.toState === "cancelled" || (e.fromState === "awaiting_approval" && e.toState === "awaiting_approval"))).length;
      return { agentKey: j.agentKey, attempts: j.attempts, state: j.state, approvalWaitMs: approvalWaitMs(ev), humanInterventions: human };
    });
    const quality = await tx.query<{ agentKey: string; overall: number | null }>(
      `select case e.subject_type when 'build_run' then 'mvp_factory' when 'blueprint' then 'venture_blueprint' else 'product_development' end as "agentKey",
              e.overall::float8 as overall from public.quality_evaluations e where e.organization_id = $1 order by e.created_at desc limit 500`, [ctx.orgId]);
    const decisions = await tx.query<{ id: string; jobId: string | null; action: string; allowed: boolean; reason: string; decidedBy: string; createdAt: Date }>(
      `select id, job_id as "jobId", action, allowed, reason, decided_by as "decidedBy", created_at as "createdAt" from public.execution_decisions where organization_id = $1 order by created_at desc limit 20`, [ctx.orgId]);
    const runs = await tx.query<BuildRunRow & { ventureName: string }>(
      `select ${BUILD_RUN_COLUMNS}, v.name as "ventureName" from public.build_runs r left join public.users u on u.id = r.requested_by join public.ventures v on v.id = r.venture_id
        where r.organization_id = $1 order by r.created_at desc limit 20`, [ctx.orgId]);
    const reviews = await one<{ pending: number; accepted: number; revision: number; rejected: number }>(tx,
      `select count(*) filter (where review_status = 'pending_review')::int as pending, count(*) filter (where review_status = 'accepted')::int as accepted,
              count(*) filter (where review_status = 'needs_revision')::int as revision, count(*) filter (where review_status = 'rejected')::int as rejected
         from public.quality_evaluations where organization_id = $1`, [ctx.orgId]);
    const metrics = agentMetrics(attempts, facts, quality);
    const totals = {
      jobs: jobRows.length,
      byState: Object.fromEntries(states.map((s) => [s.state, s.n])) as Record<string, number>,
      attempts: attempts.length,
      succeeded: attempts.filter((a) => a.outcome === "succeeded").length,
      failed: attempts.filter((a) => ["failed", "timed_out", "refused", "lost", "dead_letter"].includes(a.outcome)).length,
      retries: facts.reduce((n, f) => n + Math.max(0, f.attempts - 1), 0),
      knownCostUsd: metrics.reduce((n, m) => n + m.cost.knownUsd, 0),
      unknownCostAttempts: metrics.reduce((n, m) => n + m.cost.unknownAttempts, 0),
      noModelCallAttempts: metrics.reduce((n, m) => n + m.cost.noModelCallAttempts, 0),
    };
    return { totals, metrics, queue, problems, decisions, runs, reviews, workers: w.list, activeWorkers: w.active, caveat: OBSERVABILITY_CAVEAT };
  });
}

const QUEUE_SELECT = `select j.id, j.venture_id as "ventureId", coalesce(v.name, 'Research: ' || rr.segment) as "ventureName", j.research_run_id as "researchRunId", j.step_key as "stepKey", j.agent_key as "agentKey", j.label, j.state, j.dispatch,
  j.executor, j.attempts, j.max_attempts as "maxAttempts", j.next_attempt_at as "nextAttemptAt", j.locked_by as "lockedBy", j.lease_expires_at as "leaseExpiresAt",
  j.last_error as "lastError", j.dead_letter_reason as "deadLetterReason", j.created_at as "createdAt", j.updated_at as "updatedAt"
  from public.agent_jobs j left join public.ventures v on v.id = j.venture_id left join public.research_runs rr on rr.id = j.research_run_id`;
export interface QueueRow {
  id: string; ventureId: string | null; researchRunId: string | null; ventureName: string; stepKey: string; agentKey: string; label: string; state: string; dispatch: string; executor: string;
  attempts: number; maxAttempts: number; nextAttemptAt: Date | null; lockedBy: string | null; leaseExpiresAt: Date | null; lastError: string | null; deadLetterReason: string | null; createdAt: Date; updatedAt: Date;
}

export async function getJobDetail(ctx: AuthContext, jobId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, jobId);
  return asUser(ctx, async (tx: Queryable) => {
    const job = await one<QueueRow & { output: Record<string, unknown>; requiresApproval: boolean; approvalId: string | null; timeoutSeconds: number; startedAt: Date | null; finishedAt: Date | null; heartbeatAt: Date | null; createdByName: string | null; pipelineId: string }>(tx,
      `${QUEUE_SELECT.replace(" from public.agent_jobs j", `, j.output, j.requires_approval as "requiresApproval", j.approval_id as "approvalId", j.timeout_seconds as "timeoutSeconds",
        j.started_at as "startedAt", j.finished_at as "finishedAt", j.heartbeat_at as "heartbeatAt", j.pipeline_id as "pipelineId",
        (select coalesce(full_name, email) from public.users where id = j.created_by) as "createdByName" from public.agent_jobs j`)} where j.id = $1 and j.organization_id = $2`, [jobId, ctx.orgId]);
    if (!job) throw notFound("Job");
    const events = await tx.query<{ fromState: string | null; toState: string; message: string; data: Record<string, unknown>; createdAt: Date; actorName: string | null }>(
      `select e.from_state as "fromState", e.to_state as "toState", e.message, e.data, e.created_at as "createdAt", coalesce(u.full_name, u.email) as "actorName"
         from public.agent_job_events e left join public.users u on u.id = e.actor_id where e.job_id = $1 order by e.created_at, e.id`, [jobId]);
    const attempts = await tx.query<{ attempt: number; workerId: string | null; outcome: string; error: string | null; startedAt: Date; finishedAt: Date; durationMs: number; provider: string; model: string | null; tokensIn: number | null; tokensOut: number | null; costUsd: number | null; costStatus: string }>(
      `select attempt, worker_id as "workerId", outcome, error, started_at as "startedAt", finished_at as "finishedAt", duration_ms as "durationMs", provider, model,
              tokens_in as "tokensIn", tokens_out as "tokensOut", cost_usd::float8 as "costUsd", cost_status as "costStatus"
         from public.job_attempts where job_id = $1 order by created_at`, [jobId]);
    const decisions = await tx.query<{ id: string; allowed: boolean; retryable: boolean; checks: { key: string; ok: boolean; detail: string }[]; reason: string; decidedBy: string; createdAt: Date }>(
      `select id, allowed, retryable, checks, reason, decided_by as "decidedBy", created_at as "createdAt" from public.execution_decisions where job_id = $1 order by created_at`, [jobId]);
    const buildRun = await one<{ id: string; status: string; executed: boolean }>(tx, `select id, status, executed from public.build_runs where job_id = $1 order by created_at desc limit 1`, [jobId]);
    return { job, events, attempts, decisions, buildRun, caveat: OBSERVABILITY_CAVEAT };
  });
}
