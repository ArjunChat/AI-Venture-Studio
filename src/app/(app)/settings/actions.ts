"use server";

import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { updateOrgSettings } from "@/lib/services/settings";
import { addExistingMember, addMemberLocal, changeMemberRole, removeMember, updateProfile } from "@/lib/services/accounts";

type Ctx = Awaited<ReturnType<typeof requireAuth>>;

async function run(fn: (ctx: Ctx, values: Record<string, unknown>) => Promise<unknown>, fd: FormData | null, message: string, keepValues = true): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = fd ? formDataToObject(fd) : {};
  // Never echo passwords back to the browser.
  const echo = keepValues ? Object.fromEntries(Object.entries(values).filter(([k]) => k !== "password")) : undefined;
  const r = await attempt(() => fn(ctx, values), echo);
  if (!r.ok) return r;
  mutated();
  return { ...r, message };
}

export async function saveOrgSettingsAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => updateOrgSettings(ctx, v), fd, "Settings saved.");
}
export async function saveProfileAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => updateProfile(ctx, String(v.fullName ?? "")), fd, "Profile updated.");
}
export async function addMemberAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => addMemberLocal(ctx, v), fd, "Member added. Share their initial password with them securely.");
}
export async function addExistingMemberAction(_p: ActionState, fd: FormData) {
  return run((ctx, v) => addExistingMember(ctx, v), fd, "Member added.");
}
export async function changeRoleAction(userId: string, _p: ActionState, fd: FormData) {
  return run((ctx) => changeMemberRole(ctx, { userId, role: fd.get("role") }), null, "Role updated.");
}
export async function removeMemberAction(userId: string, _p: ActionState) {
  return run((ctx) => removeMember(ctx, userId), null, "Member removed.");
}
