"use server";

import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { CRITERION_KEYS } from "@/lib/intelligence/evaluation";
import {
  createExperiment, discoverProblems, requestExperimentApproval, runMarketResearch, saveEvaluation, updateExperiment,
} from "@/lib/services/intelligence";

export async function runResearchAction(opportunityId: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  let msg = "";
  const r = await attempt(async () => {
    const res = await runMarketResearch(ctx, opportunityId);
    msg = `Rule-based analysis complete (no AI model, no web research, $0). Added ${res.experimentsAdded} planned experiment(s) and ${res.hypothesesAdded} hypothesis(es) for review.`;
  });
  if (r.ok) mutated();
  return r.ok ? { ...r, message: msg } : r;
}

export async function saveEvaluationAction(opportunityId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const criteria = CRITERION_KEYS.map((criterion) => ({
    criterion, score: values[`score_${criterion}`] ?? null, rationale: values[`rationale_${criterion}`] ?? null,
  })).filter((c) => c.score != null || c.rationale != null);
  const hasCost = ["buildUsdMin", "buildUsdMax", "monthlyUsd", "costNotes"].some((k) => values[k] != null);
  const input = {
    businessModel: values.businessModel,
    criteria,
    costEstimate: hasCost ? { buildUsdMin: values.buildUsdMin, buildUsdMax: values.buildUsdMax, monthlyUsd: values.monthlyUsd, notes: values.costNotes } : null,
    notes: values.notes,
  };
  const r = await attempt(() => saveEvaluation(ctx, opportunityId, input), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Evaluation saved as a new version." } : r;
}

export async function createExperimentAction(opportunityId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => createExperiment(ctx, opportunityId, values), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Experiment planned." } : r;
}

export async function updateExperimentAction(experimentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => updateExperiment(ctx, experimentId, values), values);
  if (r.ok) mutated();
  return r;
}

export async function requestExperimentApprovalAction(experimentId: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => requestExperimentApproval(ctx, experimentId));
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Approval requested. An admin must approve it before the experiment may run." } : r;
}

export async function discoverProblemsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let msg = "";
  const r = await attempt(async () => {
    const res = await discoverProblems(ctx, values);
    msg = res.created.length
      ? `Added ${res.created.length} opportunit${res.created.length === 1 ? "y" : "ies"} to the Inbox as unvalidated hypotheses: ${res.created.map((c) => c.title).join("; ")}.`
      : "No new opportunities: every observation matched an existing one.";
  }, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: msg } : r;
}
