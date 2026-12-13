"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import {
  deleteFundingProgram, requestFundingApplicationApproval, saveFundingAssessment, saveFundingProgram, saveLegalEntity,
} from "@/lib/services/funding";

async function run(fn: (ctx: Awaited<ReturnType<typeof requireAuth>>, values: Record<string, unknown>) => Promise<unknown>, fd: FormData | null, message: string): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = fd ? formDataToObject(fd) : {};
  const r = await attempt(() => fn(ctx, values), values);
  if (!r.ok) return r;
  mutated();
  return { ...r, message };
}

export async function saveEntityAction(id: string | null, _p: ActionState, fd: FormData) {
  return run((ctx, v) => saveLegalEntity(ctx, id, v), fd, id ? "Entity updated." : "Entity recorded.");
}

export async function createProgramAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let id = "";
  const r = await attempt(async () => (id = (await saveFundingProgram(ctx, null, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/funding/programs/${id}`);
}

export async function updateProgramAction(id: string, _p: ActionState, fd: FormData) {
  return run((ctx, v) => saveFundingProgram(ctx, id, v), fd, "Program saved.");
}

export async function deleteProgramAction(id: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => deleteFundingProgram(ctx, id));
  if (!r.ok) return r;
  mutated();
  redirect("/funding?tab=programs");
}

export async function saveAssessmentAction(id: string | null, _p: ActionState, fd: FormData) {
  return run((ctx, v) => saveFundingAssessment(ctx, id, v), fd, id ? "Assessment updated." : "Assessment added.");
}

export async function requestApplicationApprovalAction(assessmentId: string, _p: ActionState, fd: FormData) {
  return run((ctx, v) => requestFundingApplicationApproval(ctx, assessmentId, { rationale: typeof v.rationale === "string" ? v.rationale : undefined }), fd, "Approval requested.");
}
