"use server";

/**
 * Server actions for the Discovery Command Center. Every action goes through
 * the discovery service (authorization, validation, audit, database guards).
 * Nothing here fetches a page or runs a cycle: cycles are queued for the
 * background worker. Promotion needs an approved approval request.
 */
import { requireAuth } from "@/lib/auth/current";
import { validationError } from "@/lib/errors";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { setWebRetrieval } from "@/lib/services/research";
import {
  cancelCycle, createSource, deleteSource, mergeCandidate, promoteCandidate, rejectCandidate, requestCandidatePromotion, requestCandidateResearch, runSourceNow, updateSource,
} from "@/lib/services/discovery";
import { decideRankingCalibration, proposeRankingCalibration, reassessCandidate, recordCandidateOutcome, setCandidateAssumptions } from "@/lib/services/assessments";

async function run(fn: () => Promise<unknown>, message: string, values?: Record<string, unknown>): Promise<ActionState> {
  const r = await attempt(fn, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message } : r;
}

export async function createSourceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => createSource(ctx, values), "Source added. A running worker picks it up at its next run.", values);
}
export async function toggleSourceAction(id: string, enabled: boolean): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => updateSource(ctx, id, { enabled, resetHealth: enabled }), enabled ? "Source enabled." : "Source disabled.");
}
export async function deleteSourceAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => deleteSource(ctx, id), "Source removed (its items and evidence are kept).");
}
export async function runSourceNowAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => runSourceNow(ctx, id), "Cycle queued for the background worker.");
}
export async function cancelCycleAction(runId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => cancelCycle(ctx, runId), "Cycle cancelled.");
}
export async function setWebRetrievalAction(enabled: boolean): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => setWebRetrieval(ctx, enabled), enabled ? "Public-source retrieval enabled." : "Public-source retrieval disabled.");
}
export async function requestResearchAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => requestCandidateResearch(ctx, id, values), "Research mission queued (deterministic; no model, $0).", values);
}
export async function requestPromotionAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestCandidatePromotion(ctx, id), "Promotion request sent to Human Approvals.");
}
export async function promoteAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => promoteCandidate(ctx, id), "Opportunity created from the approved candidate.");
}
export async function mergeAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => mergeCandidate(ctx, id, values), "Evidence attached to the existing opportunity.", values);
}
export async function rejectAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => rejectCandidate(ctx, id, values), "Candidate rejected.", values);
}

export async function reassessAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => reassessCandidate(ctx, id), "Re-assessment queued for the background worker (public data only, $0).");
}
export async function assumptionsAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => setCandidateAssumptions(ctx, id, values), "Assumptions saved and labelled as yours; re-assessment queued.", values);
}
export async function outcomeAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => recordCandidateOutcome(ctx, id, values), "Outcome recorded. It feeds ranking calibration only when an admin applies one.", values);
}
export async function proposeCalibrationAction(): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(async () => { const r = await proposeRankingCalibration(ctx); if (!r.sufficient) throw validationError(r.reason); return r; }, "Calibration proposed with its backtest. Nothing changes until it is applied.");
}
export async function decideCalibrationAction(id: string, decision: "apply" | "reject"): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => decideRankingCalibration(ctx, id, { decision }), decision === "apply" ? "Calibration applied; its impact is recorded." : "Calibration rejected.");
}
