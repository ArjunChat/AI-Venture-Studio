/**
 * Agent operating system — mission services (request side).
 *
 * A person queues a ROOT mission: an agent, an objective, a subject, the
 * tools it is granted and its budget. Execution happens only in the
 * background worker (see src/lib/worker/mission-handlers). Delegated
 * missions are created by the runtime and inherit narrower grants.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import { can } from "@/lib/auth/permissions";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { GRANTABLE_TOOLS, PROFILES, TOOLS, agentProfile, maxChildrenFor, toolSpec } from "@/lib/agents/registry";
import { CONTRACT_STEPS, MAX_DEPTH, RUNTIME_VERSION, type FollowUp, type PlannedCall } from "@/lib/agents/runtime";
import { enqueueMissionJob } from "@/lib/agents/queue";
import { cancelJob } from "./venture-execution";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

const startSchema = z.object({
  agentKey: z.string().trim().refine((k) => !!agentProfile(k), "Unknown agent"),
  objective: z.string().trim().min(10).max(2000),
  subject: z.string().trim().regex(/^(opportunity|venture|candidate):[0-9a-f-]{36}$/i, "Choose an opportunity, venture or discovery candidate"),
  tools: z.unknown().optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).map(String)),
  maxToolCalls: z.coerce.number().int().min(1).max(50).optional(),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9._:-]{8,120}$/).optional().or(z.literal("")).transform((v) => v || null),
  /** "model" asks for model reasoning through the AI gateway; it falls back to rule-based when refused. */
  reasoningMode: z.enum(["deterministic", "model"]).optional().or(z.literal("")).transform((v) => v || "deterministic"),
});

export interface MissionRow {
  id: string; parentId: string | null; rootId: string | null; depth: number; agentKey: string; objective: string; status: string;
  opportunityId: string | null; opportunityTitle: string | null; ventureId: string | null; ventureName: string | null;
  permissions: string[]; maxToolCalls: number; maxChildren: number; toolCallsUsed: number; childrenSpawned: number;
  report: string | null; escalationReason: string | null; error: string | null; followUps: FollowUp[];
  result: Record<string, unknown>; evaluation: { met?: boolean; criteria?: { ok: boolean; detail: string }[] }; plan: PlannedCall[];
  runtimeVersion: number; configVersion: number; reasoningMode: "deterministic" | "model"; createdByName: string | null; createdAt: Date; startedAt: Date | null; finishedAt: Date | null;
}

const COLUMNS = `m.id, m.parent_id as "parentId", m.root_id as "rootId", m.depth, m.agent_key as "agentKey", m.objective, m.status,
  m.opportunity_id as "opportunityId", o.title as "opportunityTitle", m.venture_id as "ventureId", v.name as "ventureName",
  m.permissions, m.max_tool_calls as "maxToolCalls", m.max_children as "maxChildren", m.tool_calls_used as "toolCallsUsed", m.children_spawned as "childrenSpawned",
  m.report, m.escalation_reason as "escalationReason", m.error, m.follow_ups as "followUps", m.result, m.evaluation, m.plan,
  m.runtime_version as "runtimeVersion", m.config_version as "configVersion", m.reasoning_mode as "reasoningMode", coalesce(u.full_name, u.email) as "createdByName",
  m.created_at as "createdAt", m.started_at as "startedAt", m.finished_at as "finishedAt"`;
const FROM = `from public.agent_missions m left join public.opportunities o on o.id = m.opportunity_id
  left join public.ventures v on v.id = m.venture_id left join public.users u on u.id = m.created_by`;

/** Tools a person in this role may grant to this agent. */
export function grantableTools(role: AuthContext["role"], agentKey: string): string[] {
  const p = agentProfile(agentKey);
  if (!p) return [];
  return p.tools.filter((t) => GRANTABLE_TOOLS.includes(t) && (toolSpec(t)?.requires ?? []).every((perm) => can(role, perm)));
}

async function latestConfigVersion(tx: Queryable, orgId: string, agentKey: string): Promise<number> {
  const r = await one<{ v: number }>(tx,
    `select coalesce(max(cv.version), 0)::int as v from public.agent_config_versions cv join public.agents a on a.id = cv.agent_id where a.organization_id = $1 and a.key = $2`, [orgId, agentKey]);
  return r?.v ?? 0;
}

export async function startMission(ctx: AuthContext, input: unknown): Promise<{ missionId: string; created: boolean }> {
  authorize(ctx, "agent.run");
  const d = parse(startSchema, input);
  const profile = agentProfile(d.agentKey)!;
  const [type, subjectId] = d.subject.split(":") as ["opportunity" | "venture" | "candidate", string];
  if (!profile.subjects.includes(type)) throw validationError(`${profile.title} works on ${profile.subjects.join(" or ")}.`, { subject: ["Unsupported subject"] });
  const allowed = grantableTools(ctx.role, d.agentKey);
  const requested = d.tools.length ? [...new Set(d.tools)] : allowed;
  const external = requested.filter((t) => toolSpec(t)?.effect === "external");
  if (external.length) throw validationError("Agents are never granted tools that act outside VentureOS.", { tools: [`Not grantable: ${external.join(", ")}`] });
  const refused = requested.filter((t) => !allowed.includes(t));
  if (refused.length) throw validationError("You cannot grant tools this agent has no capability for, or that your role does not allow.", { tools: [`Not grantable: ${refused.join(", ")}`] });
  // A coordinator's delegates need every tool they use: grant the union the plan may delegate.
  const permissions = requested;
  const maxToolCalls = Math.min(d.maxToolCalls ?? profile.defaultBudget.maxToolCalls, 50);
  const key = d.idempotencyKey ?? `auto:${createHash("sha256").update(JSON.stringify([ctx.userId, d.agentKey, d.objective.toLowerCase(), d.subject, permissions, d.reasoningMode, Math.floor(Date.now() / 60_000)])).digest("hex").slice(0, 40)}`;

  return asUser(ctx, async (tx) => {
    const existing = await one<{ id: string }>(tx, `select id from public.agent_missions where organization_id = $1 and idempotency_key = $2`, [ctx.orgId, key]);
    if (existing) return { missionId: existing.id, created: false };
    const table = type === "opportunity" ? "opportunities" : type === "venture" ? "ventures" : "research_candidates";
    if (!(await one(tx, `select 1 from public.${table} where id = $1 and organization_id = $2`, [subjectId, ctx.orgId]))) throw notFound(type === "opportunity" ? "Opportunity" : type === "venture" ? "Venture" : "Candidate");
    const configVersion = await latestConfigVersion(tx, ctx.orgId, d.agentKey);
    const m = await one<{ id: string }>(tx,
      `insert into public.agent_missions (organization_id, agent_key, runtime_version, config_version, objective, opportunity_id, venture_id, candidate_id, permissions, completion_criteria,
                                          max_tool_calls, max_children, idempotency_key, created_by, reasoning_mode)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15) returning id`,
      [ctx.orgId, d.agentKey, profile.version, configVersion, d.objective, type === "opportunity" ? subjectId : null, type === "venture" ? subjectId : null, type === "candidate" ? subjectId : null,
        permissions, JSON.stringify(profile.defaultCriteria), maxToolCalls, maxChildrenFor(profile, d.objective), key, ctx.userId, d.reasoningMode]);
    // Jobs are written by the queue's trusted path; RLS allows analysts to insert jobs in their organization.
    await enqueueMissionJob(tx, { id: m!.id, organizationId: ctx.orgId, agentKey: d.agentKey, createdBy: ctx.userId }, "agent_mission");
    await audit(tx, ctx, { action: "agent.mission_queued", entityType: "agent_mission", entityId: m!.id,
      summary: `Queued ${profile.title} mission: ${d.objective.slice(0, 200)}`, metadata: { agentKey: d.agentKey, tools: permissions, maxToolCalls, reasoningMode: d.reasoningMode } });
    return { missionId: m!.id, created: true };
  });
}

export async function listMissions(ctx: AuthContext, filter: { status?: string; rootsOnly?: boolean; limit?: number } = {}): Promise<MissionRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<MissionRow>(
    `select ${COLUMNS} ${FROM} where m.organization_id = $1 and ($2::text is null or m.status = $2) and (not $3 or m.parent_id is null)
      order by m.created_at desc limit $4`, [ctx.orgId, filter.status ?? null, filter.rootsOnly ?? true, Math.min(filter.limit ?? 50, 200)]));
}

export interface MissionStep { attempt: number; seq: number; step: string; status: string; toolKey: string | null; summary: string; detail: Record<string, unknown>; createdAt: Date }

export async function getMission(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const mission = await one<MissionRow>(tx, `select ${COLUMNS} ${FROM} where m.id = $1 and m.organization_id = $2`, [id, ctx.orgId]);
    if (!mission) throw notFound("Mission");
    const steps = await tx.query<MissionStep>(
      `select attempt, seq, step, status, tool_key as "toolKey", summary, detail, created_at as "createdAt" from public.agent_mission_steps where mission_id = $1 order by attempt, seq`, [id]);
    const children = await tx.query<MissionRow>(`select ${COLUMNS} ${FROM} where m.parent_id = $1 order by m.created_at, m.id`, [id]);
    const jobs = await tx.query<{ id: string; stepKey: string; state: string; attempts: number; lastError: string | null }>(
      `select id, step_key as "stepKey", state, attempts, last_error as "lastError" from public.agent_jobs where agent_mission_id = $1 order by created_at`, [id]);
    return { mission, steps, children, jobs };
  });
}

export async function cancelMission(ctx: AuthContext, id: string): Promise<{ cancelled: number }> {
  authorize(ctx, "agent.run");
  parse(uuid, id);
  const ids = await asUser(ctx, async (tx) => {
    const m = await one<{ status: string; parentId: string | null }>(tx, `select status, parent_id as "parentId" from public.agent_missions where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!m) throw notFound("Mission");
    if (m.parentId) throw validationError("Cancel the mission that delegated this one.");
    if (!["queued", "running", "awaiting_children"].includes(m.status)) throw validationError(`A ${m.status.replace(/_/g, " ")} mission cannot be cancelled.`);
    const tree = await tx.query<{ id: string }>(
      `update public.agent_missions set status = 'cancelled', finished_at = now()
        where organization_id = $1 and (id = $2 or root_id = $2) and status in ('queued', 'running', 'awaiting_children') returning id`, [ctx.orgId, id]);
    const jobs = await tx.query<{ id: string }>(
      `select id from public.agent_jobs where organization_id = $1 and agent_mission_id = any($2::uuid[]) and state in ('pending', 'ready', 'running', 'retry_scheduled', 'blocked')`,
      [ctx.orgId, tree.map((t) => t.id)]);
    await audit(tx, ctx, { action: "agent.mission_cancelled", entityType: "agent_mission", entityId: id, summary: `Cancelled mission and ${tree.length - 1} delegated mission(s)` });
    return { missions: tree.length, jobs: jobs.map((j) => j.id) };
  });
  for (const j of ids.jobs) await cancelJob(ctx, j).catch(() => undefined);
  return { cancelled: ids.missions };
}

/** The operating system at a glance: tools, capabilities, contract and per-agent health. */
export async function agentOsOverview(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  const health = await asUser(ctx, (tx) => tx.query<{ agentKey: string; total: number; succeeded: number; escalated: number; failed: number; active: number; avgSeconds: number | null; lastAt: Date | null }>(
    `select agent_key as "agentKey", count(*)::int as total,
            count(*) filter (where status = 'succeeded')::int as succeeded, count(*) filter (where status = 'escalated')::int as escalated,
            count(*) filter (where status = 'failed')::int as failed, count(*) filter (where status in ('queued', 'running', 'awaiting_children'))::int as active,
            avg(extract(epoch from finished_at - started_at)) filter (where finished_at is not null and started_at is not null)::float8 as "avgSeconds",
            max(created_at) as "lastAt"
       from public.agent_missions where organization_id = $1 and created_at >= now() - interval '30 days' group by agent_key`, [ctx.orgId]));
  const byKey = new Map(health.map((h) => [h.agentKey, h]));
  // Model cost of missions in the last 30 days from the invocation ledger; null when any cost is unknown.
  const ai = (await asUser(ctx, (tx) => tx.query<{ calls: number; unknown: number; cost: number }>(
    `select count(*) filter (where status <> 'refused')::int as calls, count(*) filter (where cost_status = 'unknown')::int as unknown,
            coalesce(sum(coalesce(actual_cost_usd, computed_cost_usd)), 0)::float8 as cost
       from public.ai_invocations where organization_id = $1 and agent_mission_id is not null and created_at >= now() - interval '30 days'`, [ctx.orgId])))[0];
  return {
    runtimeVersion: RUNTIME_VERSION,
    maxDepth: MAX_DEPTH,
    contract: CONTRACT_STEPS,
    /** Rule-based by default; missions queued with reasoning "model" go through the AI gateway (refused unless a model is configured and within budget). */
    executor: "rule_based_default" as const,
    modelCalls: ai.calls,
    aiCostUsd: ai.unknown ? null : ai.cost,
    tools: TOOLS.map((t) => ({ key: t.key, label: t.label, description: t.description, effect: t.effect, requires: t.requires, grantable: t.effect !== "external" })),
    agents: PROFILES.map((p) => {
      const h = byKey.get(p.key);
      const finished = h ? h.succeeded + h.escalated + h.failed : 0;
      return {
        key: p.key, title: p.title, version: p.version, description: p.description, contract: p.contract, tools: p.tools, delegatesTo: p.delegatesTo, subjects: p.subjects,
        budget: p.defaultBudget, criteria: p.defaultCriteria, grantable: grantableTools(ctx.role, p.key),
        health: { total: h?.total ?? 0, active: h?.active ?? 0, succeeded: h?.succeeded ?? 0, escalated: h?.escalated ?? 0, failed: h?.failed ?? 0,
          failureRate: finished ? (h!.failed / finished) : null, avgSeconds: h?.avgSeconds ?? null, lastAt: h?.lastAt ?? null,
          status: !h || !finished ? "idle" : h.failed / finished > 0.25 ? "degraded" : "healthy" },
      };
    }),
  };
}
