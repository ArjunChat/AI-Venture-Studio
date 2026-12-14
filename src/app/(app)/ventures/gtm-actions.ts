"use server";

/**
 * Server actions for the venture GTM & Revenue workspace. Every action goes
 * through the GTM service (authorization, validation, audit, database
 * guards). Nothing here contacts anyone, spends money or calls an AI model.
 */
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { validationError } from "@/lib/errors";
import {
  createGrowthExperiment, createPartner, requestGtmApproval, runGtmAgent, saveChannelAssessment, saveGtmPlan, saveRevenueModel,
  updateChannelStatus, updateGrowthExperiment, updatePartnerStatus, type GtmApprovalKind,
} from "@/lib/services/gtm";

/** Structured editors submit one JSON field named "payload". */
function payloadOf(fd: FormData): unknown {
  const raw = fd.get("payload");
  if (typeof raw !== "string" || raw.length > 200_000) throw validationError("Missing or oversized form payload.");
  try {
    return JSON.parse(raw);
  } catch {
    throw validationError("The form payload is not valid JSON.");
  }
}

async function run(fn: () => Promise<unknown>, message: string, values?: Record<string, unknown>): Promise<ActionState> {
  const r = await attempt(fn, values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message } : r;
}

export async function saveBusinessModelAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => saveGtmPlan(ctx, ventureId, { businessModel: values.businessModel ?? null }), "Business model saved.", values);
}

export async function savePlanSectionAction(ventureId: string, section: "customer" | "strategy" | "funnel" | "kpis", _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const label = { customer: "Customer profile", strategy: "GTM strategy", funnel: "Acquisition funnel", kpis: "Commercial KPIs" }[section];
  return run(async () => saveGtmPlan(ctx, ventureId, { [section]: payloadOf(fd) }), `${label} saved.`);
}

export async function saveChannelAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(async () => saveChannelAssessment(ctx, ventureId, payloadOf(fd)), "Channel assessment saved.");
}

export async function updateChannelStatusAction(assessmentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => updateChannelStatus(ctx, assessmentId, values), "Channel status updated.", values);
}

export async function createPartnerAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(async () => createPartner(ctx, ventureId, payloadOf(fd)), "Partner added. Nobody was contacted.");
}

export async function updatePartnerStatusAction(partnerId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => updatePartnerStatus(ctx, partnerId, values), "Partner status updated.", values);
}

export async function saveRevenueModelAction(ventureId: string, modelId: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(async () => saveRevenueModel(ctx, ventureId, payloadOf(fd), modelId ?? undefined), "Revenue model saved. Figures are projections from your inputs.");
}

export async function createGrowthExperimentAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const input = { ...values, needsExternalExecution: values.needsExternalExecution === "on", needsSpending: values.needsSpending === "on" };
  return run(() => createGrowthExperiment(ctx, ventureId, input), "Growth experiment planned. Nothing runs until a person starts it.", values);
}

export async function updateGrowthExperimentAction(experimentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  return run(() => updateGrowthExperiment(ctx, experimentId, values), "Experiment updated.", values);
}

export async function requestGtmApprovalAction(kind: GtmApprovalKind, id: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  return run(() => requestGtmApproval(ctx, kind, id), "Approval requested. An admin or owner must approve it in Approvals; nothing is executed by VentureOS.");
}

export async function runGtmAgentAction(ventureId: string, agentKey: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  let summary = "";
  const r = await attempt(async () => {
    summary = (await runGtmAgent(ctx, ventureId, agentKey)).summary;
  });
  if (r.ok) mutated();
  return r.ok ? { ...r, message: `${summary} (Rule-based: no AI model, no web research, $0.)` } : r;
}
