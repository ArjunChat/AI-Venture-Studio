"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import {
  addCompetitor, addNote, archiveOpportunity, changeOpportunityStage, createOpportunity, deleteAssumption, deleteCompetitor,
  restoreOpportunity, saveAssumption, updateOpportunity,
} from "@/lib/services/opportunities";
import { saveScores } from "@/lib/services/scoring";

export async function createOpportunityAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let id = "";
  const r = await attempt(async () => (id = (await createOpportunity(ctx, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/opportunities/${id}`);
}

export async function updateOpportunityAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => updateOpportunity(ctx, id, values), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/opportunities/${id}`);
}

export async function changeStageAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => changeOpportunityStage(ctx, id, { stage: fd.get("stage") }));
  if (r.ok) mutated();
  return r;
}

export async function archiveAction(id: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => archiveOpportunity(ctx, id));
  if (r.ok) mutated();
  return r;
}

export async function restoreAction(id: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => restoreOpportunity(ctx, id));
  if (r.ok) mutated();
  return r;
}

export async function addNoteAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => addNote(ctx, id, values), values);
  if (r.ok) mutated();
  return r;
}

export async function saveAssumptionAction(oppId: string, assumptionId: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => saveAssumption(ctx, oppId, assumptionId, values), values);
  if (r.ok) mutated();
  return r;
}

export async function deleteAssumptionAction(oppId: string, assumptionId: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => deleteAssumption(ctx, oppId, assumptionId));
  if (r.ok) mutated();
  return r;
}

export async function addCompetitorAction(oppId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => addCompetitor(ctx, oppId, values), values);
  if (r.ok) mutated();
  return r;
}

export async function deleteCompetitorAction(oppId: string, competitorId: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => deleteCompetitor(ctx, oppId, competitorId));
  if (r.ok) mutated();
  return r;
}

/** Score sheet: fields score_<dimId>, confidence_<dimId>, rationale_<dimId>, evidence_<dimId> (multi). */
export async function saveScoresAction(oppId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const entries: Record<string, unknown>[] = [];
  for (const [key, value] of fd.entries()) {
    const m = /^score_(.+)$/.exec(key);
    if (!m || typeof value !== "string" || value === "") continue;
    const dimId = m[1];
    entries.push({
      dimensionId: dimId,
      score: value,
      confidence: fd.get(`confidence_${dimId}`) || "medium",
      rationale: (fd.get(`rationale_${dimId}`) as string | null) || undefined,
      evidenceIds: fd.getAll(`evidence_${dimId}`).filter((x): x is string => typeof x === "string" && x !== ""),
    });
  }
  const r = await attempt(() => saveScores(ctx, oppId, { entries }));
  if (!r.ok) return r;
  mutated();
  redirect(`/opportunities/${oppId}?tab=scoring`);
}
