"use server";

/**
 * Server actions for AI Intelligence. Configuration and human review only:
 * nothing here calls a model, spends money or changes the paid budget (that
 * stays in Finance → AI execution controls, owner-only to raise).
 */
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { deleteModel, deleteUsageLimit, reviewEvaluation, saveModel, saveRoutingRule, saveUsageLimit } from "@/lib/services/ai-intelligence";

export async function saveModelAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd, ["capabilities"]);
  const r = await attempt(() => saveModel(ctx, values, id ?? undefined), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: id ? "Model updated." : "Model added to the catalog." } : r;
}

export async function deleteModelAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => deleteModel(ctx, id));
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Model removed." } : r;
}

export async function saveRuleAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd, ["fallbackModelIds"]);
  const r = await attempt(() => saveRoutingRule(ctx, values), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Routing rule saved." } : r;
}

export async function saveLimitAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => saveUsageLimit(ctx, values), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Usage limit saved." } : r;
}

export async function deleteLimitAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => deleteUsageLimit(ctx, id));
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Limit removed." } : r;
}

export async function reviewAction(evaluationId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => reviewEvaluation(ctx, evaluationId, values), values);
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Review recorded." } : r;
}
