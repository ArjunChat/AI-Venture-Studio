"use server";

import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { createDimension, updateDimensions } from "@/lib/services/scoring";

/** Fields: weight_<id> and active_<id> (checkbox) for every dimension listed in dimension_ids. */
export async function saveWeightsAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const ids = fd.getAll("dimension_ids").filter((x): x is string => typeof x === "string");
  const updates = ids.map((id) => ({ id, weight: fd.get(`weight_${id}`), isActive: fd.get(`active_${id}`) === "on" }));
  const r = await attempt(() => updateDimensions(ctx, updates));
  if (r.ok) {
    mutated();
    return { ...r, message: "Weights saved. Weighted scores are recalculated everywhere." };
  }
  return r;
}

export async function createDimensionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => createDimension(ctx, values), values);
  if (r.ok) {
    mutated();
    return { ...r, message: "Dimension added." };
  }
  return r;
}
