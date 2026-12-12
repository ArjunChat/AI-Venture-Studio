"use server";

import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { attempt, type ActionState } from "@/lib/actions";
import { mutated } from "@/lib/mutations";
import { formDataToObject } from "@/lib/validation/schemas";
import { createAgentTask, startAgentRun, updateAgentConfig, updateAgentTaskStatus } from "@/lib/services/agents";

export async function updateAgentAction(id: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => updateAgentConfig(ctx, id, values), values);
  if (r.ok) {
    mutated();
    return { ...r, message: "Configuration saved." };
  }
  return r;
}

export async function startRunAction(agentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  let runId = "";
  const r = await attempt(async () => (runId = (await startAgentRun(ctx, agentId, values)).id), values);
  if (!r.ok) return r;
  mutated();
  redirect(`/runs/${runId}`);
}

export async function createTaskAction(agentId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const values = formDataToObject(fd);
  const r = await attempt(() => createAgentTask(ctx, agentId, values), values);
  if (r.ok) mutated();
  return r;
}

export async function updateTaskStatusAction(taskId: string, _p: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await requireAuth();
  const r = await attempt(() => updateAgentTaskStatus(ctx, taskId, String(fd.get("status") ?? "")));
  if (r.ok) mutated();
  return r;
}
