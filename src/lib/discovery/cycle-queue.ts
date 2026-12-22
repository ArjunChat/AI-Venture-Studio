/**
 * Creating a discovery cycle: one research_runs row (mode "discovery") and
 * three chained worker jobs. Shared by the worker's scheduler and by manual
 * runs from the web app, so it imports nothing from the worker itself (the
 * web bundle must not pull in worker or sandbox code). Nothing here fetches.
 */
import type { Queryable } from "@/lib/db/types";

export const DISCOVERY_STEPS = [
  { key: "discovery_retrieve", label: "Retrieve new and updated items", timeoutSeconds: 900 },
  { key: "discovery_analyze", label: "Extract signals and record evidence", timeoutSeconds: 300 },
  { key: "discovery_synthesize", label: "Cluster signals and create candidates", timeoutSeconds: 300 },
] as const;
export const DISCOVERY_AGENT_KEY = "discovery_lead";

// ---------------------------------------------------------------------------
// Cycle creation (scheduler and manual runs share it)
// ---------------------------------------------------------------------------
export async function queueCycle(tx: Queryable, source: { id: string; organizationId: string; label: string; connectorId: string }, opts: { trigger: "schedule" | "manual" | "retry"; requestedBy: string; idempotencyKey: string }): Promise<{ runId: string; created: boolean }> {
  const existing = (await tx.query<{ id: string }>(`select id from public.research_runs where organization_id = $1 and idempotency_key = $2`, [source.organizationId, opts.idempotencyKey]))[0];
  if (existing) return { runId: existing.id, created: false };
  const active = (await tx.query<{ id: string }>(`select id from public.research_runs where discovery_source_id = $1 and status in ('queued', 'running')`, [source.id]))[0];
  if (active) return { runId: active.id, created: false };
  const pipelineId = crypto.randomUUID();
  const run = (await tx.query<{ id: string }>(
    `insert into public.research_runs (organization_id, segment, mode, pipeline_id, idempotency_key, requested_by, discovery_source_id, trigger, max_sources)
     values ($1,$2,'discovery',$3,$4,$5,$6,$7,25) returning id`,
    [source.organizationId, `Discovery: ${source.label}`.slice(0, 300), pipelineId, opts.idempotencyKey, opts.requestedBy, source.id, opts.trigger]))[0];
  let prev: string | null = null;
  for (const s of DISCOVERY_STEPS) {
    const job = (await tx.query<{ id: string }>(
      `insert into public.agent_jobs (organization_id, research_run_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, dispatch, timeout_seconds, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,'pending','rule_based','worker',$8,$9) returning id`,
      [source.organizationId, run.id, pipelineId, s.key, DISCOVERY_AGENT_KEY, s.label, prev ? [prev] : [], s.timeoutSeconds, opts.requestedBy]))[0];
    await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,null,null,'pending',$3,$4::jsonb,$5)`,
      [source.organizationId, job.id, `Queued ${s.label.toLowerCase()} for a background worker`, JSON.stringify({ researchRunId: run.id, sourceId: source.id, trigger: opts.trigger }), opts.trigger === "manual" ? opts.requestedBy : null]);
    prev = s.key;
  }
  return { runId: run.id, created: true };
}
