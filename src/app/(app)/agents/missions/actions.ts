"use server";

/**
 * Server actions for agent missions. They only queue or cancel work for the
 * background worker; nothing here runs an agent, calls a model, contacts
 * anyone or spends money.
 */
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { cancelMission, startMission } from "@/lib/services/agent-missions";

export async function startMissionAction(_p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd, ["tools"]);
  let id = "";
  const r = await attempt(async () => { id = (await startMission(ctx, values)).missionId; }, values);
  if (!r.ok) return r;
  mutated();
  redirect(`/agents/missions/${id}`);
}

export async function cancelMissionAction(id: string): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => cancelMission(ctx, id));
  if (r.ok) mutated();
  return r.ok ? { ...r, message: "Mission cancelled." } : r;
}
