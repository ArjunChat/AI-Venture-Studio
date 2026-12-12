"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { addDocument, createVenture, removeDocument, updateVenture } from "@/lib/services/ventures";

export async function createVentureAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let id = "";
  const r = await attempt(async () => (id = (await createVenture(ctx, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/ventures/${id}`);
}

export async function updateVentureAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => updateVenture(ctx, id, values), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/ventures/${id}`);
}

export async function addVentureDocumentAction(ventureId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = { ...formDataToObject(fd), ventureId };
  const r = await attempt(() => addDocument(ctx, values), values);
  if (r.ok) mutated();
  return r;
}

export async function removeDocumentAction(documentId: string, _p: ActionState): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => removeDocument(ctx, documentId));
  if (r.ok) mutated();
  return r;
}
