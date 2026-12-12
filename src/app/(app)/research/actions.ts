"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { saveResearchDocument } from "@/lib/services/evidence";

export async function saveResearchDocumentAction(id: string | null, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let docId = id ?? "";
  const r = await attempt(async () => (docId = (await saveResearchDocument(ctx, id, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/research/${docId}`);
}
