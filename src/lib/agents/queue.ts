/**
 * Queues worker jobs for agent missions. Used by the request side (a person
 * queues a root mission) and by the worker (delegation, resume). It only
 * inserts a pending job; it never runs anything.
 */
import type { Queryable } from "@/lib/db/types";

/** Queues the worker job for a mission phase (service context). */
export async function enqueueMissionJob(tx: Queryable, m: { id: string; organizationId: string; agentKey: string; createdBy: string | null }, phase: "agent_mission" | "agent_resume") {
  const job = (await tx.query<{ id: string }>(
    `insert into public.agent_jobs (organization_id, agent_mission_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, dispatch, timeout_seconds, created_by)
     values ($1,$2,$3,$4,$5,$6,'{}','pending','rule_based','worker',120,$7) returning id`,
    [m.organizationId, m.id, crypto.randomUUID(), phase, m.agentKey, phase === "agent_mission" ? `Run ${m.agentKey.replace(/_/g, " ")} mission` : `Resume ${m.agentKey.replace(/_/g, " ")} mission`, m.createdBy]))[0];
  await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,null,null,'pending',$3,$4::jsonb,null)`,
    [m.organizationId, job.id, `Queued ${phase === "agent_mission" ? "mission" : "mission resume"} for a background worker`, JSON.stringify({ missionId: m.id })]);
  return job.id;
}

