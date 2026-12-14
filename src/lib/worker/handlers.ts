/**
 * Job handlers run by the background worker.
 *
 * Pipeline steps execute AS the person who queued the job, through the same
 * services the app uses, so row-level security and every database guard
 * still apply with that person's CURRENT role. Sandbox builds load the build's
 * stored artifacts, run the allow-listed commands in the sandbox provider and
 * write results through the service context (results are not writable by end
 * users).
 */
import { getDb } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/types";
import type { Role } from "@/lib/domain/constants";
import { isPipelineStep } from "@/lib/venture/orchestration";
import { executeStep, StepFailure } from "@/lib/services/venture-execution";
import { DEFAULT_LIMITS, planCommands, resolveLimits, summarizeRun, type CommandResult } from "@/lib/execution/sandbox-policy";
import { createWorkspace, destroyWorkspace, type Workspace } from "@/lib/execution/sandbox/workspace";
import type { ProviderAvailability, SandboxProvider } from "@/lib/execution/sandbox/providers";
import { evaluateBuildRun } from "@/lib/execution/quality";
import type { ClaimedJob } from "./queue";

export interface HandlerResult { output: Record<string, unknown>; agentRunId: string | null; message?: string }
export class HandlerFailure extends Error {
  constructor(message: string, readonly retryable: boolean, readonly agentRunId: string | null = null) { super(message); }
}

/** The job creator's identity with their CURRENT membership (null when they left the organization). */
export async function actorContext(job: Pick<ClaimedJob, "organizationId" | "createdBy">): Promise<AuthContext | null> {
  if (!job.createdBy) return null;
  const r = await (await getDb()).withService((tx) => tx.query<{ email: string; fullName: string | null; role: Role; orgName: string; orgSlug: string }>(
    `select u.email, u.full_name as "fullName", ur.role, o.name as "orgName", o.slug as "orgSlug"
       from public.user_roles ur join public.users u on u.id = ur.user_id join public.organizations o on o.id = ur.organization_id
      where ur.organization_id = $1 and ur.user_id = $2`, [job.organizationId, job.createdBy]));
  const m = r[0];
  return m ? { userId: job.createdBy, email: m.email, fullName: m.fullName, orgId: job.organizationId, orgName: m.orgName, orgSlug: m.orgSlug, role: m.role } : null;
}

export async function runPipelineStep(ctx: AuthContext, job: ClaimedJob): Promise<HandlerResult> {
  if (!isPipelineStep(job.stepKey) || !job.ventureId) throw new HandlerFailure(`Unknown step ${job.stepKey}`, false);
  try {
    const r = await executeStep(ctx, job.ventureId, job.stepKey);
    return { output: r.output, agentRunId: r.runId };
  } catch (e) {
    if (e instanceof StepFailure) throw new HandlerFailure(e.message, e.retryable, e.runId);
    const code = (e as { code?: string }).code;
    throw new HandlerFailure(e instanceof Error ? e.message : String(e), !["validation", "forbidden", "not_found"].includes(code ?? ""));
  }
}

const OUTPUT_PER_COMMAND = 8 * 1024;

function storedCommand(r: CommandResult) {
  const cut = (t: string) => (Buffer.byteLength(t) > OUTPUT_PER_COMMAND ? Buffer.from(t).subarray(-OUTPUT_PER_COMMAND).toString("utf8") : t);
  return { label: r.label, preset: r.preset, argv: r.argv, status: r.status, exitCode: r.exitCode, signal: r.signal, durationMs: r.durationMs,
    stdout: cut(r.stdout), stderr: cut(r.stderr), truncatedBytes: r.truncatedBytes, redactions: r.redactions, tests: r.tests ?? null };
}

/**
 * Runs a sandbox build. Returns normally for any build OUTCOME (passed,
 * failed, timed out): the job ran. Throws HandlerFailure only when the run
 * could not be carried out (retryable) or was refused.
 */
export async function runSandboxBuild(job: ClaimedJob, workerId: string, sel: { provider: SandboxProvider | null; availability: ProviderAvailability }, signal: AbortSignal): Promise<HandlerResult> {
  const db = await getDb();
  const run = (await db.withService((tx) => tx.query<{ id: string; projectId: string; buildNumber: number; status: string; limits: Record<string, unknown> }>(
    `select id, project_id as "projectId", build_number as "buildNumber", status, limits from public.build_runs where job_id = $1 and organization_id = $2 order by created_at desc limit 1`, [job.id, job.organizationId])))[0];
  if (!run || !job.ventureId) throw new HandlerFailure("No build run is linked to this job", false);
  if (run.status !== "queued" && run.status !== "running") throw new HandlerFailure(`Build run is already ${run.status}`, false);
  if (!sel.provider || !sel.availability.available) {
    await db.withService((tx) => tx.query(`update public.build_runs set status = 'refused', reason = $2, finished_at = now(), worker_id = $3 where id = $1`, [run.id, `No usable sandbox: ${sel.availability.reason}`.slice(0, 4000), workerId]));
    throw new HandlerFailure(`No usable sandbox: ${sel.availability.reason}`, false);
  }
  const provider = sel.provider;
  const limits = resolveLimits(run.limits ?? DEFAULT_LIMITS);
  // Only this venture's artifacts for this build, scoped by organization.
  const files = await db.withService((tx) => tx.query<{ path: string; content: string }>(
    `select path, content from public.project_artifacts where project_id = $1 and build_number = $2 and organization_id = $3 and venture_id = $4 order by path`,
    [run.projectId, run.buildNumber, job.organizationId, job.ventureId]));
  const cmds = planCommands(files.map((f) => f.path), limits);
  await db.withService((tx) => tx.query(
    `update public.build_runs set status = 'running', provider = $2, limits = $3::jsonb, started_at = now(), worker_id = $4, files = $5 where id = $1 and status = 'queued'`,
    [run.id, provider.name, JSON.stringify(limits), workerId, files.length]));

  let ws: Workspace | null = null;
  const results: CommandResult[] = [];
  let failure: string | null = null;
  try {
    ws = createWorkspace(run.id, files);
    for (const c of cmds) {
      if (signal.aborted) break;
      results.push(await provider.run(ws, c, limits, signal));
    }
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e);
  } finally {
    if (ws) { try { destroyWorkspace(ws); } catch { /* best effort; the root is private */ } }
  }

  const cancelled = signal.aborted;
  const summary = summarizeRun(results);
  const status = cancelled ? "cancelled" : summary.status;
  const reason = cancelled ? "Cancelled while running" : summary.reason;
  const executed = provider.executes && results.some((r) => r.status !== "refused");
  const redactions = results.reduce((n, r) => n + r.redactions, 0);
  if (failure && !cancelled) {
    // The run could not be carried out: put it back in the queue for the job's retry.
    await db.withService((tx) => tx.query(`update public.build_runs set status = 'queued', reason = $2, started_at = null where id = $1 and status = 'running'`,
      [run.id, `Attempt ${job.attempts} could not run: ${failure}`.slice(0, 4000)]));
    throw new HandlerFailure(`Sandbox error: ${failure}`, true);
  }
  await db.withService(async (tx) => {
    await tx.query(
      `update public.build_runs set status = $2, executed = $3, commands = $4::jsonb, test_summary = $5::jsonb, reason = $6, workspace_sha256 = $7, finished_at = now()
        where id = $1 and status = 'running'`,
      [run.id, status, executed, JSON.stringify(results.map(storedCommand)), summary.tests ? JSON.stringify(summary.tests) : null, reason.slice(0, 4000), ws?.sha256 ?? null]);
    const q = evaluateBuildRun({ status, executed, tests: summary.tests, commands: results.length, redactions, workspaceSha256: ws?.sha256 ?? null, requirementIds: [], testOutput: "" });
    await tx.query(
      `insert into public.quality_evaluations (organization_id, venture_id, subject_type, subject_id, evaluator, dimensions, overall, verdict)
       values ($1,$2,'build_run',$3,'rule_based',$4::jsonb,$5,$6)`,
      [job.organizationId, job.ventureId, run.id, JSON.stringify(q.dimensions), q.overall, q.verdict]);
  });
  return {
    output: { buildRunId: run.id, status, executed, provider: provider.name, tests: summary.tests ? { total: summary.tests.tests, passed: summary.tests.passed, failed: summary.tests.failed } : null },
    agentRunId: null,
    message: `Sandbox build ${status}${executed ? "" : " (NOT executed — simulated)"}: ${reason}`,
  };
}
