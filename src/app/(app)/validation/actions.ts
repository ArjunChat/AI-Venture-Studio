"use server";

/**
 * Server actions for the Validation Workspace (Stage E). Every action goes
 * through services/validation (authorization, validation, audit, database
 * guards). Nothing here contacts anyone, publishes, spends, signs or charges:
 * experiments are plans until an admin approves them, and a person records
 * what happened.
 */
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { updateExperiment } from "@/lib/services/intelligence";
import {
  createValidationExperiment, decideSelection, decideSelectionWeights, decideValidation, declinePilot, deleteInterviewContact, proposeSelectionWeights,
  recordCommercialEvidence, recordInterview, recordValidationOutcome, regenerateProgramme, requestValidationExperimentApproval, requestValidationReview,
  runSelection, saveCompetitorEntry, startValidation, verifyCommercialEvidence,
} from "@/lib/services/validation";

async function run(fn: () => Promise<unknown>, message: string, values?: Record<string, unknown>): Promise<ActionState> {
  const r = await attempt(fn, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message } : r;
}
const form = (fd: FormData) => formDataToObject(fd);

export async function startValidationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => startValidation(ctx, String(values.candidateId ?? ""), values), "Validation started. The programme is prepared; nothing has been sent.", values);
}
export async function regenerateProgrammeAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => regenerateProgramme(ctx, id), "New programme version prepared (earlier versions are kept).");
}
export async function decideValidationAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => decideValidation(ctx, id, values), "Decision recorded in the history.", values);
}
export async function recordInterviewAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => recordInterview(ctx, id, values), "Interview recorded.", values);
}
export async function deleteContactAction(interviewId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => deleteInterviewContact(ctx, interviewId), "Contact details deleted; the anonymous interview is kept.");
}
export async function recordCommercialAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => recordCommercialEvidence(ctx, id, values), "Commercial evidence recorded. Nothing was invoiced or charged.", values);
}
export async function verifyCommercialAction(evidenceId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => verifyCommercialEvidence(ctx, evidenceId), "Marked verified against its document.");
}
export async function saveCompetitorAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => saveCompetitorEntry(ctx, id, values), "Alternative saved.", values);
}
export async function createExperimentAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => createValidationExperiment(ctx, id, values), "Experiment prepared ($0 unless you set a cost). It does not run until approved where needed.", values);
}
export async function requestExperimentApprovalAction(experimentId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestValidationExperimentApproval(ctx, experimentId), "Approval requested in Human Approvals.");
}
export async function updateExperimentAction(experimentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => updateExperiment(ctx, experimentId, values), "Experiment updated.", values);
}
export async function requestReviewAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestValidationReview(ctx, id), "Validation review queued for the background worker (deterministic, $0).");
}
export async function recordOutcomeAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => recordValidationOutcome(ctx, id, values), "Outcome recorded for learning.", values);
}
export async function runSelectionAction(): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => runSelection(ctx, {}), "Comparison stored as a proposal. An admin decides.");
}
export async function decideSelectionAction(runId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => decideSelection(ctx, runId, values), values.decision === "accept" ? "Pilot selected. Creating a venture still needs its own approval." : "Selection declined.", values);
}
export async function declinePilotAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  return run(() => declinePilot(ctx, id, values), "Returned to ready for selection.", values);
}
export async function proposeWeightsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = form(fd);
  let msg = "";
  const r = await attempt(async () => { const x = await proposeSelectionWeights(ctx, values); msg = x.stored ? `Proposed version ${x.version}: ${x.proposal.reason}` : `Nothing proposed: ${x.proposal.reason}`; }, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: msg } : r;
}
export async function decideWeightsAction(weightsId: string, decision: "apply" | "reject"): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => decideSelectionWeights(ctx, weightsId, { decision }), decision === "apply" ? "Weights applied; the previous version is kept as superseded." : "Proposal rejected.");
}
