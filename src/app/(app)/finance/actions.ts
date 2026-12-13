"use server";

import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { deleteModelPricing, deleteSpendingLimit, recordCostEvent, saveModelPricing, saveSpendingLimit } from "@/lib/services/finance";
import { saveExecutionPolicy, setEmergencyStop } from "@/lib/services/ai-controls";

type Ctx = Awaited<ReturnType<typeof requireAuth>>;

async function run(fn: (ctx: Ctx, values: Record<string, unknown>) => Promise<unknown>, fd: FormData | null, message: string): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = fd ? formDataToObject(fd) : {};
  const r = await attempt(() => fn(ctx, values), values);
  if (!r.ok) return r;
  mutated();
  return { ...r, message };
}

export async function recordCostAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => recordCostEvent(ctx, v), fd, "Cost recorded.");
}
export async function saveLimitAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => saveSpendingLimit(ctx, v), fd, "Spending limit saved.");
}
export async function deleteLimitAction(id: string, _p: ActionState) {
  return run((ctx) => deleteSpendingLimit(ctx, id), null, "Limit removed.");
}
export async function savePricingAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => saveModelPricing(ctx, v), fd, "Pricing saved.");
}
export async function deletePricingAction(id: string, _p: ActionState) {
  return run((ctx) => deleteModelPricing(ctx, id), null, "Pricing removed.");
}
export async function saveAiPolicyAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => saveExecutionPolicy(ctx, v), fd, "AI execution policy saved.");
}
export async function emergencyStopAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => setEmergencyStop(ctx, v), fd, "Emergency stop updated.");
}
