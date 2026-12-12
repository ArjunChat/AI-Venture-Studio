"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { createEvidence, updateEvidence } from "@/lib/services/evidence";

const UUID = /^[0-9a-f-]{36}$/i;

export async function createEvidenceAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => createEvidence(ctx, values), values);
  if (!r.ok) return r;
  mutated();
  const opp = typeof values.opportunityId === "string" && UUID.test(values.opportunityId) ? values.opportunityId : null;
  redirect(opp ? `/opportunities/${opp}?tab=evidence` : "/evidence");
}

export async function updateEvidenceAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => updateEvidence(ctx, id, values), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/evidence?highlight=${id}`);
}
