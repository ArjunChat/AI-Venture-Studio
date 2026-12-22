/**
 * Queueing an opportunity assessment: one research_runs row (mode
 * "assessment") on a discovery candidate and two chained worker jobs. Shared
 * by discovery synthesis (worker), agent follow-ups (worker) and manual
 * re-assessment (web), so it imports nothing from the worker. Nothing here
 * fetches or computes.
 */
import type { Queryable } from "@/lib/db/types";

export const ASSESSMENT_STEPS = [
  { key: "assessment_retrieve", label: "Retrieve public market data", timeoutSeconds: 900 },
  { key: "assessment_compute", label: "Assess market, demand, competition and sizing", timeoutSeconds: 300 },
] as const;
export const ASSESSMENT_AGENT_KEY = "market_assessor";
export const isAssessmentStep = (k: string) => k.startsWith("assessment_");
export type AssessmentTrigger = "discovery" | "manual" | "follow_up" | "retry";

export async function queueAssessment(tx: Queryable, c: { id: string; organizationId: string; title: string }, opts: { trigger: AssessmentTrigger; requestedBy: string | null; idempotencyKey: string }): Promise<{ runId: string; created: boolean }> {
  const existing = (await tx.query<{ id: string }>(`select id from public.research_runs where organization_id = $1 and idempotency_key = $2`, [c.organizationId, opts.idempotencyKey]))[0];
  if (existing) return { runId: existing.id, created: false };
  const active = (await tx.query<{ id: string }>(`select id from public.research_runs where candidate_id = $1 and status in ('queued', 'running')`, [c.id]))[0];
  if (active) return { runId: active.id, created: false };
  const pipelineId = crypto.randomUUID();
  const run = (await tx.query<{ id: string }>(
    `insert into public.research_runs (organization_id, segment, mode, pipeline_id, idempotency_key, requested_by, candidate_id, trigger, max_sources)
     values ($1,$2,'assessment',$3,$4,$5,$6,$7,25) returning id`,
    [c.organizationId, `Assessment: ${c.title}`.slice(0, 300), pipelineId, opts.idempotencyKey, opts.requestedBy, c.id, opts.trigger]))[0];
  let prev: string | null = null;
  for (const s of ASSESSMENT_STEPS) {
    const job = (await tx.query<{ id: string }>(
      `insert into public.agent_jobs (organization_id, research_run_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, dispatch, timeout_seconds, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,'pending','rule_based','worker',$8,$9) returning id`,
      [c.organizationId, run.id, pipelineId, s.key, ASSESSMENT_AGENT_KEY, s.label, prev ? [prev] : [], s.timeoutSeconds, opts.requestedBy]))[0];
    await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,null,null,'pending',$3,$4::jsonb,$5)`,
      [c.organizationId, job.id, `Queued ${s.label.toLowerCase()} for a background worker`, JSON.stringify({ researchRunId: run.id, candidateId: c.id, trigger: opts.trigger }), opts.trigger === "manual" ? opts.requestedBy : null]);
    prev = s.key;
  }
  return { runId: run.id, created: true };
}
