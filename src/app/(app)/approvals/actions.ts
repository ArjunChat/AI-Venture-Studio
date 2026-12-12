"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { commentOnApproval, decideApproval, requestApproval, resubmitApproval, withdrawApproval } from "@/lib/services/approvals";

export async function requestApprovalAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = { ...formDataToObject(fd), evidenceIds: fd.getAll("evidenceIds").filter((x) => typeof x === "string" && x) };
  let id = "";
  const r = await attempt(async () => (id = (await requestApproval(ctx, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/approvals/${id}`);
}

export async function decideApprovalAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => decideApproval(ctx, id, values), values);
  if (r.ok) mutated();
  return r;
}

export async function resubmitApprovalAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => resubmitApproval(ctx, id, values), values);
  if (r.ok) mutated();
  return r;
}

export async function withdrawApprovalAction(id: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => withdrawApproval(ctx, id));
  if (r.ok) mutated();
  return r;
}

export async function commentApprovalAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => commentOnApproval(ctx, id, values), values);
  if (r.ok) mutated();
  return r;
}
