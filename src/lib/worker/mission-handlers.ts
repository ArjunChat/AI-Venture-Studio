/**
 * Agent mission handlers (background worker only).
 *
 *   agent_mission   start phase: objective → … → execute (tool calls and
 *                   delegations). With delegations the mission waits.
 *   agent_resume    queued once every delegated mission has finished;
 *                   evaluates, reconciles, reports, proposes follow-ups and
 *                   escalates what a person must decide.
 *
 * The runtime (src/lib/agents/runtime) is pure; this file implements its
 * environment against the database. Every write is scoped to the job's
 * organization. The person who queued the root mission must still be a member
 * (enforcement runs before every attempt) and every tool is re-checked against
 * their CURRENT role.
 */
import { requestFollowUpAssessment } from "./assessment-handlers";
import { can } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/types";
import { getDb } from "@/lib/db";
import type { Queryable } from "@/lib/db/types";
import { agentProfile, toolSpec } from "@/lib/agents/registry";
import { recordClosingSteps, runMission, RUNTIME_VERSION, type ChildOutcome, type Criterion, type FollowUp, type MissionOutcome, type MissionView, type PlannedCall, type RuntimeEnv } from "@/lib/agents/runtime";
import { runTool } from "@/lib/agents/tools";
import { enqueueMissionJob } from "@/lib/agents/queue";
import { makeReasoningEnv } from "@/lib/agents/model-reasoning";
import { HandlerFailure, type HandlerResult } from "./handlers";
import type { ClaimedJob } from "./queue";

const svc = async <T>(fn: (tx: Queryable) => Promise<T>) => (await getDb()).withService(fn);
const TERMINAL = ["succeeded", "failed", "escalated", "cancelled"];
export const MISSION_STEPS = ["agent_mission", "agent_resume"] as const;
export const isMissionStep = (k: string) => (MISSION_STEPS as readonly string[]).includes(k);

interface MissionRow {
  id: string; organizationId: string; parentId: string | null; rootId: string | null; depth: number; agentKey: string; objective: string;
  opportunityId: string | null; ventureId: string | null; candidateId: string | null; status: string; permissions: string[]; criteria: Criterion[];
  maxToolCalls: number; maxChildren: number; childrenSpawned: number; plan: PlannedCall[]; result: Record<string, unknown>; createdBy: string | null; configVersion: number;
  reasoningMode: "deterministic" | "model";
}

const MISSION_COLUMNS = `id, organization_id as "organizationId", parent_id as "parentId", root_id as "rootId", depth, agent_key as "agentKey", objective,
  opportunity_id as "opportunityId", venture_id as "ventureId", candidate_id as "candidateId", status, permissions, completion_criteria as criteria, max_tool_calls as "maxToolCalls",
  max_children as "maxChildren", children_spawned as "childrenSpawned", plan, result, created_by as "createdBy", config_version as "configVersion", reasoning_mode as "reasoningMode"`;

async function loadMission(tx: Queryable, id: string, orgId: string): Promise<MissionRow | undefined> {
  return (await tx.query<MissionRow>(`select ${MISSION_COLUMNS} from public.agent_missions where id = $1 and organization_id = $2`, [id, orgId]))[0];
}

/**
 * Called in the same transaction that finished a child mission. Locks the
 * parent AFTER the child's terminal write, so exactly one of (parent waiting,
 * last child finishing) sees the other and queues the resume.
 */
async function wakeParent(tx: Queryable, parentId: string, orgId: string) {
  const p = (await tx.query<{ id: string; organizationId: string; agentKey: string; createdBy: string | null; status: string }>(
    `select id, organization_id as "organizationId", agent_key as "agentKey", created_by as "createdBy", status from public.agent_missions where id = $1 and organization_id = $2 for update`, [parentId, orgId]))[0];
  if (!p || p.status !== "awaiting_children") return;
  const open = await tx.query(`select 1 from public.agent_missions where parent_id = $1 and status not in ('succeeded', 'failed', 'escalated', 'cancelled') limit 1`, [parentId]);
  if (open.length) return;
  const r = await tx.query(`update public.agent_missions set status = 'queued' where id = $1 and status = 'awaiting_children' returning id`, [parentId]);
  if (r.length) await enqueueMissionJob(tx, p, "agent_resume");
}

async function failMission(m: MissionRow, message: string) {
  await svc(async (tx) => {
    const r = await tx.query(`update public.agent_missions set status = 'failed', error = $2, finished_at = now() where id = $1 and status not in ('succeeded', 'failed', 'escalated', 'cancelled') returning id`, [m.id, message.slice(0, 4000)]);
    if (r.length) {
      await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','agent.mission_failed','agent_mission',$2,$3,'{}'::jsonb)`,
        [m.organizationId, m.id, `${m.agentKey} mission failed: ${message}`.slice(0, 1000)]);
      if (m.parentId) await wakeParent(tx, m.parentId, m.organizationId);
    }
  });
}

export async function runMissionStep(ctx: AuthContext, job: ClaimedJob, signal: AbortSignal): Promise<HandlerResult> {
  if (!isMissionStep(job.stepKey) || !job.agentMissionId) throw new HandlerFailure(`Unknown mission step ${job.stepKey}`, false);
  const m = await svc((tx) => loadMission(tx, job.agentMissionId!, job.organizationId));
  if (!m) throw new HandlerFailure("Mission not found", false);
  if (m.status === "cancelled") throw new HandlerFailure("Mission was cancelled", false);
  if (TERMINAL.includes(m.status)) return { output: { status: m.status, skipped: true }, agentRunId: null, message: `Mission already ${m.status}` };

  const phase = job.stepKey === "agent_resume" ? "resume" : "start";
  const attempt = await svc(async (tx) => {
    await tx.query(`update public.agent_missions set status = 'running', started_at = coalesce(started_at, now()), error = null where id = $1 and status in ('queued', 'running')`, [m.id]);
    return ((await tx.query<{ n: number }>(`select coalesce(max(attempt), 0)::int + 1 as n from public.agent_mission_steps where mission_id = $1`, [m.id]))[0]).n;
  });
  let seq = 0;
  const scope = { orgId: m.organizationId, opportunityId: m.opportunityId, ventureId: m.ventureId, candidateId: m.candidateId };
  const env: RuntimeEnv = {
    profile: agentProfile,
    tool: toolSpec,
    actorCan: (p) => can(ctx.role, p),
    async context() {
      return svc(async (tx) => {
        if (m.opportunityId) {
          const o = (await tx.query<{ title: string; stage: string }>(`select title, stage from public.opportunities where id = $1 and organization_id = $2`, [m.opportunityId, m.organizationId]))[0];
          return { subject: o ? { type: "opportunity" as const, id: m.opportunityId, title: o.title, status: o.stage } : null };
        }
        if (m.ventureId) {
          const v = (await tx.query<{ name: string; status: string }>(`select name, status from public.ventures where id = $1 and organization_id = $2`, [m.ventureId, m.organizationId]))[0];
          return { subject: v ? { type: "venture" as const, id: m.ventureId, title: v.name, status: v.status } : null };
        }
        if (m.candidateId) {
          const c = (await tx.query<{ title: string; status: string }>(`select title, status from public.research_candidates where id = $1 and organization_id = $2`, [m.candidateId, m.organizationId]))[0];
          return { subject: c ? { type: "candidate" as const, id: m.candidateId, title: c.title, status: c.status } : null };
        }
        return { subject: null };
      });
    },
    history: () => svc((tx) => tx.query<{ id: string; agentKey: string; status: string; finishedAt: Date | null; summary: string | null }>(
      `select id, agent_key as "agentKey", status, finished_at as "finishedAt", left(report, 300) as summary from public.agent_missions
        where organization_id = $1 and id <> $2 and status in ('succeeded', 'failed', 'escalated')
          and (($3::uuid is not null and opportunity_id = $3) or ($4::uuid is not null and venture_id = $4) or ($5::uuid is not null and candidate_id = $5))
        order by finished_at desc nulls last limit 10`, [m.organizationId, m.id, m.opportunityId, m.ventureId, m.candidateId])),
    async callTool(key, input) {
      if (signal.aborted) throw new HandlerFailure("Cancelled", false);
      return svc((tx) => runTool(tx, key, scope, input));
    },
    async delegate(req) {
      return svc(async (tx) => {
        const existing = (await tx.query<{ id: string }>(`select id from public.agent_missions where parent_id = $1 and agent_key = $2 and lower(objective) = lower($3)`, [m.id, req.agent, req.objective]))[0];
        if (existing) return existing.id;
        const child = agentProfile(req.agent)!;
        const row = (await tx.query<{ id: string }>(
          `insert into public.agent_missions (organization_id, parent_id, root_id, depth, agent_key, runtime_version, config_version, objective, opportunity_id, venture_id, candidate_id,
                                              permissions, completion_criteria, max_tool_calls, max_children, created_by, reasoning_mode)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,0,$15,$16) returning id`,
          [m.organizationId, m.id, m.rootId ?? m.id, m.depth + 1, req.agent, child.version, m.configVersion, req.objective.slice(0, 2000), m.opportunityId, m.ventureId, m.candidateId,
            req.tools, JSON.stringify(req.criteria), req.maxToolCalls, m.createdBy, m.reasoningMode]))[0];
        await enqueueMissionJob(tx, { id: row.id, organizationId: m.organizationId, agentKey: req.agent, createdBy: m.createdBy }, "agent_mission");
        return row.id;
      });
    },
    children: () => svc((tx) => tx.query<ChildOutcome>(
      `select id, agent_key as "agentKey", status, result, follow_ups as "followUps", escalation_reason as "escalationReason"
         from public.agent_missions where parent_id = $1 order by created_at, id`, [m.id])),
    async step(step, status, summary, detail = {}, toolKey) {
      const n = seq++;
      await svc((tx) => tx.query(
        `insert into public.agent_mission_steps (organization_id, mission_id, attempt, seq, step, status, tool_key, summary, detail) values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
        [m.organizationId, m.id, attempt, n, step, status, toolKey ?? null, (summary || "—").slice(0, 1000), JSON.stringify(detail)]));
    },
    // Model reasoning only when the mission was queued for it; every call goes through the AI gateway.
    reasoning: m.reasoningMode === "model"
      ? makeReasoningEnv({ orgId: m.organizationId, actorId: m.createdBy, missionId: m.id, agentKey: m.agentKey, scope, run: svc, signal })
      : undefined,
  };

  const view: MissionView = {
    id: m.id, agentKey: m.agentKey, objective: m.objective, depth: m.depth, permissions: m.permissions, criteria: m.criteria,
    maxToolCalls: m.maxToolCalls, maxChildren: m.maxChildren, childrenSpawned: m.childrenSpawned, plan: m.plan,
    outputs: (m.result.outputs ?? {}) as Record<string, Record<string, unknown>>,
    reasoningMode: m.reasoningMode,
  };

  const lastAttempt = job.attempts >= job.maxAttempts;
  let o: MissionOutcome;
  try {
    o = await runMission(view, phase, env);
  } catch (e) {
    const f = e instanceof HandlerFailure ? e : new HandlerFailure((e as Error).message, !/violates|loop|budget|cannot/i.test((e as Error).message));
    await env.step("execute", "failed", f.message.slice(0, 1000)).catch(() => undefined);
    if (!signal.aborted && (!f.retryable || lastAttempt)) await failMission(m, f.message);
    throw f;
  }
  if (signal.aborted) throw new HandlerFailure("Cancelled", false);

  const tasks = await finish(m, o, ctx);
  if (o.status !== "awaiting_children") await recordClosingSteps(env, o, tasks);
  return {
    output: { missionId: m.id, status: o.status, toolCalls: o.toolCallsUsed, followUps: o.followUps.length, escalated: o.status === "escalated" },
    agentRunId: null,
    message: o.status === "awaiting_children" ? o.report : `Mission ${o.status}${o.escalationReason ? `: ${o.escalationReason}` : ""}`.slice(0, 1000),
  };
}

/** Persists the outcome; returns the number of follow-up tasks created. */
async function finish(m: MissionRow, o: MissionOutcome, ctx: AuthContext): Promise<number> {
  return svc(async (tx) => {
    const result: Record<string, unknown> = { ...o.result, outputs: o.outputs };
    if (m.reasoningMode === "model" && o.status !== "awaiting_children") {
      // Model usage from the ledger. Unknown cost stays unknown (null), never 0.
      const u = (await tx.query<{ calls: number; unknown: number; cost: number }>(
        `select count(*) filter (where status <> 'refused')::int as calls, count(*) filter (where cost_status = 'unknown')::int as unknown,
                coalesce(sum(coalesce(actual_cost_usd, computed_cost_usd)), 0)::float8 as cost
           from public.ai_invocations where agent_mission_id = $1`, [m.id]))[0];
      result.modelCalls = u.calls;
      result.costUsd = u.unknown ? null : u.cost;
      result.costStatus = u.unknown ? "unknown" : u.calls ? "computed" : "none";
    }
    if (o.status === "awaiting_children") {
      const r = await tx.query(
        `update public.agent_missions set status = 'awaiting_children', plan = $2::jsonb, result = $3::jsonb, tool_calls_used = greatest(tool_calls_used, $4)
          where id = $1 and status = 'running' returning id`, [m.id, JSON.stringify(o.plan), JSON.stringify(result), o.toolCallsUsed]);
      // Children may already have finished (they run as soon as they are queued).
      if (r.length) {
        const open = await tx.query(`select 1 from public.agent_missions where parent_id = $1 and status not in ('succeeded', 'failed', 'escalated', 'cancelled') limit 1`, [m.id]);
        if (!open.length) {
          await tx.query(`update public.agent_missions set status = 'queued' where id = $1`, [m.id]);
          await enqueueMissionJob(tx, m, "agent_resume");
        }
      }
      return 0;
    }
    const r = await tx.query(
      `update public.agent_missions set status = $2, plan = $3::jsonb, result = $4::jsonb, evaluation = $5::jsonb, report = $6, follow_ups = $7::jsonb,
              escalation_reason = $8, error = $9, tool_calls_used = greatest(tool_calls_used, $10), finished_at = now()
        where id = $1 and status = 'running' returning id`,
      [m.id, o.status, JSON.stringify(o.plan), JSON.stringify(result), JSON.stringify(o.evaluation), o.report.slice(0, 8000) || null, JSON.stringify(o.followUps),
        o.escalationReason, o.error?.slice(0, 4000) ?? null, o.toolCallsUsed]);
    if (!r.length) return 0; // cancelled meanwhile
    let tasks = 0;
    // Follow-up tasks are proposed once, by the root mission (children's roll up into it).
    if (m.depth === 0 && o.followUps.length) {
      const agent = (await tx.query<{ id: string }>(`select id from public.agents where organization_id = $1 and key = $2`, [m.organizationId, m.agentKey]))[0];
      if (agent) {
        for (const f of o.followUps.slice(0, 10)) {
          await tx.query(
            `insert into public.agent_tasks (organization_id, agent_id, title, description, status, priority, opportunity_id, venture_id, created_by)
             values ($1,$2,$3,$4,'pending',$5,$6,$7,$8)`,
            [m.organizationId, agent.id, f.title.slice(0, 200), `${f.description}\n\nProposed by agent mission ${m.id}.`.slice(0, 4000), f.priority, m.opportunityId, m.ventureId, m.createdBy]);
          tasks++;
        }
      }
    }
    // A root mission on a discovery candidate records its review on the candidate (a draft for people; it decides nothing).
    if (m.depth === 0 && m.candidateId) {
      const review = { missionId: m.id, agentKey: m.agentKey, status: o.status, summary: o.report.slice(0, 2000), result: o.result, escalationReason: o.escalationReason,
        followUps: o.followUps.slice(0, 10), label: m.reasoningMode === "model" ? "model_generated_analysis" : "deterministic_extraction", at: new Date().toISOString() };
      await tx.query(`update public.research_candidates set agent_review = $3::jsonb,
                             status = case when status = 'research_requested' then 'pending_review' else status end
                       where id = $1 and organization_id = $2`, [m.candidateId, m.organizationId, JSON.stringify(review)]);
      // The specialists asked for more evidence: re-assess (retrieving what is now available), at most once a day per candidate.
      const asks = o.followUps.filter((f) => f.priority === "high");
      if (asks.length) await requestFollowUpAssessment(tx, m.organizationId, m.candidateId, m.createdBy, asks.map((f) => f.title).join("; "));
    }
    const action = o.status === "escalated" ? "agent.mission_escalated" : o.status === "succeeded" ? "agent.mission_succeeded" : "agent.mission_failed";
    await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system',$2,'agent_mission',$3,$4,$5::jsonb)`,
      [m.organizationId, action, m.id, `${m.agentKey} mission ${o.status}${o.escalationReason ? `: ${o.escalationReason}` : ""}`.slice(0, 1000),
        JSON.stringify({ depth: m.depth, toolCalls: o.toolCallsUsed, followUps: tasks, queuedBy: ctx.userId, runtimeVersion: RUNTIME_VERSION })]);
    if (m.parentId) await wakeParent(tx, m.parentId, m.organizationId);
    return tasks;
  });
}

export type { FollowUp };
