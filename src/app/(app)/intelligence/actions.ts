"use server";

/**
 * Server actions for the Intelligence Engine (Phase 4). Every action goes
 * through the research / market-intel / decisions services (authorization,
 * validation, audit, database guards). Research runs only queue jobs for the
 * background worker; nothing here fetches pages, calls a model, spends money,
 * contacts anyone or executes a decision.
 */
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { cancelResearch, promoteFinding, reviewCandidate, setWebRetrieval, startResearch } from "@/lib/services/research";
import { addCompetitorObservation, linkCompetitor, saveCompetitorProfile, saveProblem } from "@/lib/services/market-intel";
import {
  createInsight, generateRecommendation, harvestExperimentLessons, requestRecommendationApproval, reviewRecommendation, setStrategicFit, updateInsight,
} from "@/lib/services/decisions";

async function run(fn: () => Promise<unknown>, message: string, values?: Record<string, unknown>): Promise<ActionState> {
  const r = await attempt(fn, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message } : r;
}

export async function startResearchAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd, ["dimensions"]);
  let runId = "";
  const r = await attempt(async () => { runId = (await startResearch(ctx, values)).runId; }, values);
  if (!r.ok) return r;
  mutated();
  redirect(`/intelligence/research/${runId}`);
}

export async function cancelResearchAction(runId: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => cancelResearch(ctx, runId), "Research run cancelled.");
}

export async function setWebRetrievalAction(enabled: boolean): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => setWebRetrieval(ctx, enabled), enabled ? "Web retrieval of listed URLs enabled." : "Web retrieval disabled.");
}

export async function promoteFindingAction(findingId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => promoteFinding(ctx, findingId, values), "Recorded as UNVERIFIED evidence. Verify it against the source before relying on it.", values);
}

export async function reviewCandidateAction(candidateId: string, decision: "accepted" | "rejected"): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => reviewCandidate(ctx, candidateId, { decision }), decision === "accepted" ? "Accepted: a new opportunity was created at the first stage." : "Candidate rejected.");
}

export async function saveCompetitorAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  if (!id) {
    let newId = "";
    const r = await attempt(async () => { newId = (await saveCompetitorProfile(ctx, null, values)).id; }, values);
    if (!r.ok) return r;
    mutated();
    redirect(`/intelligence/competitors/${newId}`);
  }
  return run(() => saveCompetitorProfile(ctx, id, values), "Competitor analysis saved.", values);
}

export async function addObservationAction(competitorId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => addCompetitorObservation(ctx, competitorId, values), "Recorded.", values);
}

export async function linkCompetitorAction(competitorId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const [kind, id] = String(values.subject ?? "").split(":");
  const input = { relationship: values.relationship, opportunityId: kind === "opportunity" ? id : "", ventureId: kind === "venture" ? id : "" };
  return run(() => linkCompetitor(ctx, competitorId, input), "Linked.", values);
}

export async function saveProblemAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const [kind, subjectId] = String(values.subjectLink ?? "").split(":");
  const input = { ...values, opportunityId: kind === "opportunity" ? subjectId : undefined, ventureId: kind === "venture" ? subjectId : undefined };
  return run(() => saveProblem(ctx, id, input), id ? "Problem updated." : "Problem recorded.", values);
}

export async function generateRecommendationAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const [type, id] = String(values.subject ?? "").split(":");
  return run(() => generateRecommendation(ctx, { type, id }), "Recommendation generated for review. It changes nothing until a person decides.", values);
}

export async function requestRecommendationApprovalAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestRecommendationApproval(ctx, id), "Approval requested. An admin decides it under Human Approvals.");
}

export async function reviewRecommendationAction(id: string, decision: "accepted" | "rejected", _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => reviewRecommendation(ctx, id, { decision, note: values.note }), decision === "accepted" ? "Decision recorded. Nothing was executed." : "Recommendation rejected.", values);
}

export async function setStrategicFitAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const [type, id] = String(values.subject ?? "").split(":");
  const fit = String(values.strategicFit ?? "").trim();
  return run(() => setStrategicFit(ctx, { type, id, strategicFit: fit === "" ? null : fit, rationale: values.rationale }), "Strategic fit saved.", values);
}

export async function createInsightAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => createInsight(ctx, values), "Lesson recorded as a draft. It informs nothing until an admin validates it.", values);
}

export async function updateInsightAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => updateInsight(ctx, id, values), "Lesson updated.", values);
}

export async function harvestLessonsAction(): Promise<ActionState> {
  const ctx = await requireAuth();
  let n = 0;
  const r = await run(async () => { n = (await harvestExperimentLessons(ctx)).created; }, "");
  return r.ok ? { ...r, message: n ? `Drafted ${n} lesson(s) from finished experiments.` : "No finished experiment without a lesson." } : r;
}
