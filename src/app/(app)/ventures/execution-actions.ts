"use server";

/**
 * Server actions for the venture Build & launch workspace (Phase 3). Every
 * action goes through the venture-execution service (authorization,
 * validation, audit, database guards). Nothing here deploys, publishes,
 * contacts anyone, spends money or calls an AI model.
 */
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import {
  acceptDeliverable, assessLaunchReadiness, attestLaunchItem, buildMvp, cancelJob, generateBlueprint, generateOperations, generateProductDeliverables,
  recordExternalTestRun, requestJobApproval, requestLaunchApproval, retryJob, runChecks, runPipeline, startPipeline, updateTaskStatus,
} from "@/lib/services/venture-execution";
import { deleteEnvVar, evaluateSubject, requestBuildRun, reviewEvaluation, upsertEnvVar } from "@/lib/services/execution-infra";

async function run(fn: () => Promise<unknown>, message: string, values?: Record<string, unknown>): Promise<ActionState> {
  const r = await attempt(fn, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message } : r;
}

const lines = (v: unknown) => (typeof v === "string" ? v.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : []);

export async function generateBlueprintAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const milestones = lines(values.launchMilestones).map((l) => {
    const m = l.match(/^(.*?)(?:\s*[|—–-]\s*(\d{4}-\d{2}-\d{2}))?$/);
    return { title: (m?.[1] ?? l).trim(), targetDate: m?.[2] ?? null };
  });
  const inputs = {
    capabilities: lines(values.capabilities), entities: lines(values.entities), nonFunctional: lines(values.nonFunctional),
    platforms: lines(values.platforms), risks: lines(values.risks), launchMilestones: milestones,
  };
  return run(async () => generateBlueprint(ctx, ventureId, inputs), "Blueprint generated. Missing sections are listed below.", values);
}

export async function regenerateBlueprintAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => generateBlueprint(ctx, ventureId), "New blueprint version generated from the latest records.");
}

export async function generateDeliverablesAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => generateProductDeliverables(ctx, ventureId), "Product deliverables generated (drafts for review).");
}

export async function generateOperationsAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => generateOperations(ctx, ventureId), "Operating documents drafted.");
}

export async function acceptDeliverableAction(deliverableId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => acceptDeliverable(ctx, deliverableId), "Deliverable accepted.");
}

export async function buildMvpAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  let msg = "Implementation package generated.";
  const r = await run(async () => {
    const b = await buildMvp(ctx, ventureId);
    msg = `Build ${b.buildNumber} generated: static checks ${b.report.status.replace(/_/g, " ")}. No code was compiled or deployed.`;
  }, "");
  return r.ok ? { ...r, message: msg } : r;
}

export async function runChecksAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  let msg = "";
  const r = await run(async () => { const c = await runChecks(ctx, ventureId); msg = `Static checks: ${c.report.status.replace(/_/g, " ")}.`; }, "");
  return r.ok ? { ...r, message: msg } : r;
}

export async function recordTestRunAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => recordExternalTestRun(ctx, ventureId, values), "External test run recorded.", values);
}

export async function updateTaskAction(taskId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => updateTaskStatus(ctx, taskId, values), "Task updated.", values);
}

export async function assessLaunchAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => assessLaunchReadiness(ctx, ventureId), "Launch readiness assessed and saved.");
}

export async function attestAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => attestLaunchItem(ctx, ventureId, values), "Attestation recorded in your name.", values);
}

export async function requestLaunchApprovalAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestLaunchApproval(ctx, ventureId), "Launch approval requested.");
}

export async function startPipelineAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const approvalSteps = Object.keys(values).filter((k) => k.startsWith("approve_") && values[k]).map((k) => k.slice("approve_".length));
  let msg = "";
  const r = await run(async () => {
    const dispatch = values.dispatch === "worker" ? "worker" : "request";
    const { pipelineId } = await startPipeline(ctx, ventureId, { executor: values.executor ?? "rule_based", approvalSteps, dispatch });
    if (dispatch === "worker") { msg = "Pipeline queued for the background worker. Jobs run when a worker claims them."; return; }
    const p = await runPipeline(ctx, pipelineId);
    msg = `Pipeline ran: ${p.progress.done}/${p.progress.total} succeeded${p.progress.awaitingApproval ? `, ${p.progress.awaitingApproval} awaiting approval` : ""}${p.progress.failed ? `, ${p.progress.failed} failed` : ""}${p.progress.blocked ? `, ${p.progress.blocked} blocked` : ""}.`;
  }, "", values);
  return r.ok ? { ...r, message: msg } : r;
}

export async function resumePipelineAction(pipelineId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  let msg = "";
  const r = await run(async () => { const p = await runPipeline(ctx, pipelineId); msg = `Pipeline advanced: ${p.progress.done}/${p.progress.total} succeeded.`; }, "");
  return r.ok ? { ...r, message: msg } : r;
}

export async function retryJobAction(jobId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  let msg = "Job retried.";
  const r = await run(async () => {
    const { pipelineId, dispatch } = await retryJob(ctx, jobId);
    if (dispatch === "worker") msg = "Job re-queued for the background worker.";
    else await runPipeline(ctx, pipelineId);
  }, "");
  return r.ok ? { ...r, message: msg } : r;
}

export async function cancelJobAction(jobId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => cancelJob(ctx, jobId), "Job and its dependents cancelled.");
}

export async function requestJobApprovalAction(jobId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestJobApproval(ctx, jobId), "Approval requested for this job.");
}

// ---------------------------------------------------------------------------
// Phase 3.5: sandbox build runs, quality review, environment variable names
// ---------------------------------------------------------------------------
export async function requestBuildRunAction(ventureId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestBuildRun(ctx, ventureId), "Build run queued. A background worker runs it in the sandbox.");
}

export async function evaluateSubjectAction(ventureId: string, subjectType: "deliverable" | "blueprint", subjectId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => evaluateSubject(ctx, ventureId, { subjectType, subjectId }), "Rule-based evaluation recorded. It needs a person's review.");
}

export async function reviewEvaluationAction(evaluationId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => reviewEvaluation(ctx, evaluationId, { decision: values.decision, note: values.note || undefined }), "Review recorded.", values);
}

export async function upsertEnvVarAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => upsertEnvVar(ctx, ventureId, { name: values.name, description: values.description ?? "", required: !!values.required, isSecret: !!values.isSecret }), "Variable name recorded (no value stored).", values);
}

export async function deleteEnvVarAction(envVarId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => deleteEnvVar(ctx, envVarId), "Variable name removed.");
}
