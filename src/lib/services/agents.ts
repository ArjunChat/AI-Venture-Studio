import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { getProviders } from "@/lib/agents/providers";
import type { ModelProviderId } from "@/lib/domain/constants";
import { agentConfigSchema, agentRunReportSchema, agentRunRequestSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, diff, monthStartUtc, one, parse, type Queryable } from "./base";
import { estimateCost } from "./finance";
import { evaluatePreflight, findAgentForPreflight } from "./ai-controls";
import { z } from "zod";

export interface Agent {
  id: string;
  key: string;
  name: string;
  description: string | null;
  category: string;
  responsibilities: string | null;
  enabled: boolean;
  implementationStatus: "not_implemented" | "in_development" | "implemented";
  provider: ModelProviderId | null;
  model: string | null;
  temperature: number | null;
  maxOutputTokens: number | null;
  systemPrompt: string | null;
  monthlyBudgetUsd: number | null;
  requiresApproval: boolean;
  maxRunsPerDay: number | null;
  maxTokensPerRun: number | null;
  updatedAt: Date;
  runCount: number;
  failedRunCount: number;
  lastRunAt: Date | null;
  lastRunStatus: string | null;
  costThisMonthUsd: number;
}

const AGENT_COLUMNS = `
  a.id, a.key, a.name, a.description, a.category, a.responsibilities, a.enabled,
  a.implementation_status as "implementationStatus", a.provider, a.model, a.temperature::float8 as temperature,
  a.max_output_tokens as "maxOutputTokens", a.system_prompt as "systemPrompt", a.monthly_budget_usd::float8 as "monthlyBudgetUsd",
  a.requires_approval as "requiresApproval", a.max_runs_per_day as "maxRunsPerDay", a.max_tokens_per_run as "maxTokensPerRun",
  a.updated_at as "updatedAt",
  (select count(*)::int from public.agent_runs r where r.agent_id = a.id) as "runCount",
  (select count(*)::int from public.agent_runs r where r.agent_id = a.id and r.status = 'failed') as "failedRunCount",
  (select max(r.created_at) from public.agent_runs r where r.agent_id = a.id) as "lastRunAt",
  (select r.status from public.agent_runs r where r.agent_id = a.id order by r.created_at desc limit 1) as "lastRunStatus",
  coalesce((select sum(c.cost_usd)::float8 from public.cost_events c where c.agent_id = a.id and c.occurred_at >= $2), 0) as "costThisMonthUsd"`;

export async function listAgents(ctx: AuthContext): Promise<Agent[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<Agent>(`select ${AGENT_COLUMNS} from public.agents a where a.organization_id = $1 order by a.name`, [ctx.orgId, monthStartUtc()]));
}

async function fetchAgent(tx: Queryable, ctx: AuthContext, id: string) {
  return one<Agent>(tx, `select ${AGENT_COLUMNS} from public.agents a where a.id = $1 and a.organization_id = $3`, [id, monthStartUtc(), ctx.orgId]);
}

export async function getAgent(ctx: AuthContext, id: string): Promise<Agent> {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  const a = await asUser(ctx, (tx) => fetchAgent(tx, ctx, id));
  if (!a) throw notFound("Agent");
  return a;
}

export async function updateAgentConfig(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "agent.configure");
  parse(uuid, id);
  const d = parse(agentConfigSchema, input);
  if (d.provider && !d.model) throw validationError("Select a model for the chosen provider.", { model: ["Required when a provider is set"] });
  await asUser(ctx, async (tx) => {
    const before = await fetchAgent(tx, ctx, id);
    if (!before) throw notFound("Agent");
    await tx.query(
      `update public.agents set name=$3, description=$4, category=$5, responsibilities=$6, enabled=$7, provider=$8, model=$9,
         temperature=$10, max_output_tokens=$11, system_prompt=$12, monthly_budget_usd=$13, requires_approval=$14,
         max_runs_per_day=$15, max_tokens_per_run=$16
       where id=$1 and organization_id=$2`,
      [id, ctx.orgId, d.name, d.description, d.category, d.responsibilities, d.enabled, d.provider, d.model, d.temperature,
        d.maxOutputTokens, d.systemPrompt, d.monthlyBudgetUsd, d.requiresApproval, d.maxRunsPerDay, d.maxTokensPerRun],
    );
    const after = await fetchAgent(tx, ctx, id);
    const changes = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, [
      "name", "description", "category", "responsibilities", "enabled", "provider", "model", "temperature", "maxOutputTokens",
      "systemPrompt", "monthlyBudgetUsd", "requiresApproval", "maxRunsPerDay", "maxTokensPerRun",
    ]);
    if (Object.keys(changes).length) {
      // Versioned configuration: an immutable snapshot per change; missions record the version they ran under.
      const a = after as unknown as Record<string, unknown>;
      const config = Object.fromEntries(["name", "description", "category", "responsibilities", "enabled", "provider", "model", "temperature", "maxOutputTokens",
        "systemPrompt", "monthlyBudgetUsd", "requiresApproval", "maxRunsPerDay", "maxTokensPerRun"].map((k) => [k, a[k] ?? null]));
      await tx.query(
        `insert into public.agent_config_versions (organization_id, agent_id, version, config, change_summary, created_by)
         select $1, $2, coalesce(max(version), 0) + 1, $3::jsonb, $4, $5 from public.agent_config_versions where agent_id = $2`,
        [ctx.orgId, id, JSON.stringify(config), `Changed ${Object.keys(changes).join(", ")}`.slice(0, 1000), ctx.userId]);
      await audit(tx, ctx, { action: "agent.configured", entityType: "agent", entityId: id, summary: `Updated configuration of ${d.name} (${Object.keys(changes).join(", ")})`, changes });
    }
  });
}

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------
export interface AgentRun {
  id: string;
  agentId: string;
  agentName: string;
  agentKey: string;
  status: string;
  mode: "dry_run" | "live";
  trigger: string;
  opportunityId: string | null;
  opportunityTitle: string | null;
  ventureId: string | null;
  ventureName: string | null;
  provider: string | null;
  model: string | null;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  errorMessage: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostUsd: number | null;
  startedAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  createdByName: string | null;
  metadata: Record<string, unknown>;
}

const RUN_COLUMNS = `
  r.id, r.agent_id as "agentId", a.name as "agentName", a.key as "agentKey", r.status, r.mode, r.trigger,
  r.opportunity_id as "opportunityId", o.title as "opportunityTitle", r.venture_id as "ventureId", v.name as "ventureName",
  r.provider, r.model, r.input, r.output, r.error_message as "errorMessage", r.input_tokens as "inputTokens",
  r.output_tokens as "outputTokens", r.estimated_cost_usd::float8 as "estimatedCostUsd", r.started_at as "startedAt",
  r.completed_at as "completedAt", r.created_at as "createdAt", coalesce(u.full_name, u.email) as "createdByName", r.metadata`;
const RUN_FROM = `
  from public.agent_runs r join public.agents a on a.id = r.agent_id
  left join public.opportunities o on o.id = r.opportunity_id
  left join public.ventures v on v.id = r.venture_id
  left join public.users u on u.id = r.created_by`;

export async function listRuns(ctx: AuthContext, filter: { agentId?: string; status?: string; limit?: number } = {}): Promise<AgentRun[]> {
  authorize(ctx, "workspace.read");
  if (filter.agentId) parse(uuid, filter.agentId);
  const status = filter.status && ["queued", "running", "succeeded", "failed", "cancelled"].includes(filter.status) ? filter.status : null;
  return asUser(ctx, (tx) =>
    tx.query<AgentRun>(
      `select ${RUN_COLUMNS} ${RUN_FROM} where r.organization_id = $1 and ($2::uuid is null or r.agent_id = $2) and ($3::text is null or r.status = $3)
        order by r.created_at desc limit $4`,
      [ctx.orgId, filter.agentId ?? null, status, Math.min(filter.limit ?? 200, 500)],
    ),
  );
}

export async function getRun(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const run = await one<AgentRun>(tx, `select ${RUN_COLUMNS} ${RUN_FROM} where r.id = $1 and r.organization_id = $2`, [id, ctx.orgId]);
    if (!run) throw notFound("Agent run");
    const events = await tx.query<{ id: string; level: string; message: string; data: Record<string, unknown>; createdAt: Date }>(
      `select id, level, message, data, created_at as "createdAt" from public.agent_run_events where run_id = $1 order by created_at, id`,
      [id],
    );
    return { run, events };
  });
}

async function logEvent(tx: Queryable, ctx: AuthContext, runId: string, level: "info" | "warn" | "error" | "debug", message: string, data: Record<string, unknown> = {}) {
  await tx.query(`insert into public.agent_run_events (organization_id, run_id, level, message, data, created_at) values ($1,$2,$3,$4,$5::jsonb, clock_timestamp())`, [ctx.orgId, runId, level, message, JSON.stringify(data)]);
}

/** Why live execution is unavailable for an agent (empty when it is available). */
export function liveExecutionBlockers(agent: Pick<Agent, "enabled" | "implementationStatus" | "provider" | "model">): string[] {
  const blockers: string[] = [];
  if (agent.implementationStatus !== "implemented") blockers.push("Agent logic is not implemented yet (Phase 1 registers agents only).");
  if (!agent.enabled) blockers.push("Agent is disabled.");
  if (!agent.provider || !agent.model) blockers.push("No model provider/model configured.");
  else if (!getProviders()[agent.provider].isConfigured()) blockers.push(`${getProviders()[agent.provider].label} API credentials are not configured on the server.`);
  return blockers;
}

/**
 * Executes an agent run.
 *  - dry_run: validates configuration and assembles the context the agent
 *    would receive, WITHOUT calling any model. Zero tokens, zero cost.
 *  - live: refused until the agent is implemented, enabled, configured and
 *    within budget. No live path exists in Phase 1.
 */
export interface StartRunResult {
  id: string;
  status: "completed" | "awaiting_approval" | "queued";
  approvalId?: string;
}

export async function startAgentRun(ctx: AuthContext, agentId: string, input: unknown): Promise<StartRunResult> {
  authorize(ctx, "agent.run");
  parse(uuid, agentId);
  const req = parse(agentRunRequestSchema, input);
  return asUser(ctx, async (tx) => {
    const agent = await fetchAgent(tx, ctx, agentId);
    if (!agent) throw notFound("Agent");
    if (req.mode === "live") return queueLiveRun(tx, ctx, agent, req);
    let context: Record<string, unknown> = {};
    if (req.opportunityId) {
      const o = await one<{ title: string; stage: string; evidence: number; verified: number; assumptions: number; scored: number }>(
        tx,
        `select o.title, o.stage,
                (select count(*)::int from public.opportunity_evidence e where e.opportunity_id = o.id) as evidence,
                (select count(*)::int from public.opportunity_evidence e where e.opportunity_id = o.id and e.evidence_status = 'verified_fact') as verified,
                (select count(*)::int from public.opportunity_assumptions s where s.opportunity_id = o.id) as assumptions,
                (select count(*)::int from public.opportunity_scores s where s.opportunity_id = o.id) as scored
           from public.opportunities o where o.id = $1 and o.organization_id = $2`,
        [req.opportunityId, ctx.orgId],
      );
      if (!o) throw notFound("Opportunity");
      context = { opportunity: { title: o.title, stage: o.stage, evidenceItems: o.evidence, verifiedFacts: o.verified, assumptions: o.assumptions, scoredDimensions: o.scored } };
    }
    if (req.ventureId) {
      const v = await one<{ name: string; status: string }>(tx, `select name, status from public.ventures where id = $1 and organization_id = $2`, [req.ventureId, ctx.orgId]);
      if (!v) throw notFound("Venture");
      context = { ...context, venture: v };
    }
    const run = await one<{ id: string }>(
      tx,
      `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, opportunity_id, venture_id, provider, model, input, started_at, created_by)
       values ($1,$2,'running',$3,'manual',$4,$5,$6,$7,$8::jsonb, now(), $9) returning id`,
      [ctx.orgId, agentId, req.mode, req.opportunityId, req.ventureId, agent.provider, agent.model, JSON.stringify({ instructions: req.instructions }), ctx.userId],
    );
    const runId = run!.id;
    await logEvent(tx, ctx, runId, "info", "Run started", { mode: req.mode, trigger: "manual" });
    const providerConfigured = agent.provider ? getProviders()[agent.provider].isConfigured() : false;
    await logEvent(tx, ctx, runId, "info", "Resolved agent configuration", {
      provider: agent.provider, model: agent.model, temperature: agent.temperature, maxOutputTokens: agent.maxOutputTokens,
      systemPromptCharacters: agent.systemPrompt?.length ?? 0, providerCredentialsPresent: providerConfigured,
    });
    if (Object.keys(context).length) await logEvent(tx, ctx, runId, "info", "Assembled context", context);
    const warnings = liveExecutionBlockers(agent);
    for (const w of warnings) await logEvent(tx, ctx, runId, "warn", w);
    await logEvent(tx, ctx, runId, "info", "Dry run complete — no model was called and no cost was incurred.");
    const output = {
      kind: "dry_run",
      message: "Dry run only. Configuration and context were validated; no AI model was invoked and no research was performed.",
      liveReadiness: warnings.length ? "blocked" : "ready",
      blockers: warnings,
      context,
    };
    await tx.query(
      `update public.agent_runs set status='succeeded', output=$2::jsonb, input_tokens=0, output_tokens=0, estimated_cost_usd=0, completed_at=clock_timestamp() where id=$1`,
      [runId, JSON.stringify(output)],
    );
    await audit(tx, ctx, {
      action: "agent.run_executed", entityType: "agent_run", entityId: runId, actorType: "user",
      summary: `Executed ${agent.name} (dry run)`, metadata: { agentId, mode: req.mode, opportunityId: req.opportunityId },
    });
    return { id: runId, status: "completed" };
  });
}

/**
 * Live runs never call a model from the web app. After the pre-flight check
 * they are queued for the agent runtime; a paid call that needs a human
 * decision gets an "external spending" approval request linked to the run.
 */
async function queueLiveRun(
  tx: Queryable,
  ctx: AuthContext,
  agent: Agent,
  req: { opportunityId?: string | null; ventureId?: string | null; instructions?: string | null },
): Promise<StartRunResult> {
  const pf = await findAgentForPreflight(tx, ctx.orgId, agent.id);
  if (!pf) throw notFound("Agent");
  // Rough input estimate: ~4 characters per token plus framing overhead.
  const inputTokens = Math.ceil(((agent.systemPrompt?.length ?? 0) + (req.instructions?.length ?? 0)) / 4) + 256;
  const result = await evaluatePreflight(tx, ctx.orgId, pf, { inputTokens });
  if (result.decision === "blocked") throw validationError(`Live execution unavailable: ${result.blockers.join(" ")}`);
  const run = await one<{ id: string }>(
    tx,
    `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, opportunity_id, venture_id, provider, model, input, metadata, created_by)
     values ($1,$2,'queued','live','manual',$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9) returning id`,
    [ctx.orgId, agent.id, req.opportunityId ?? null, req.ventureId ?? null, agent.provider, agent.model,
      JSON.stringify({ instructions: req.instructions ?? null }), JSON.stringify({ preflight: result }), ctx.userId],
  );
  const runId = run!.id;
  await logEvent(tx, ctx, runId, "info", "Pre-flight passed", { decision: result.decision, estimate: result.estimate });
  if (result.decision === "needs_approval") {
    const cost = result.estimate.costUsd ?? 0;
    const approval = await one<{ id: string }>(
      tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level,
         estimated_financial_impact_usd, opportunity_id, venture_id, agent_run_id, requested_by)
       values ($1,'external_spending',$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [ctx.orgId, `Paid AI run: ${agent.name}`.slice(0, 200),
        `Run ${agent.name} on ${agent.provider}/${agent.model} (up to ${result.estimate.totalTokens} tokens, worst-case cost $${cost.toFixed(4)}).`,
        result.blockers.join(" ") || null, cost >= 10 ? "high" : cost >= 1 ? "medium" : "low", Math.round(cost * 100) / 100,
        req.opportunityId ?? null, req.ventureId ?? null, runId, ctx.userId],
    );
    await tx.query(
      `insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`,
      [ctx.orgId, approval!.id, "Requested automatically by the AI pre-flight check.", ctx.userId],
    );
    await logEvent(tx, ctx, runId, "warn", "Awaiting human approval before any model is called.", { approvalId: approval!.id });
    await audit(tx, ctx, {
      action: "ai.run_approval_requested", entityType: "agent_run", entityId: runId,
      summary: `Requested approval for a paid run of ${agent.name} (est. $${cost.toFixed(4)})`, metadata: { approvalId: approval!.id, estimate: result.estimate },
    });
    return { id: runId, status: "awaiting_approval", approvalId: approval!.id };
  }
  await logEvent(tx, ctx, runId, "info", "Queued for the agent runtime. The runtime repeats the pre-flight check immediately before calling a model.");
  await audit(tx, ctx, { action: "ai.run_queued", entityType: "agent_run", entityId: runId, summary: `Queued live run of ${agent.name}`, metadata: { estimate: result.estimate } });
  return { id: runId, status: "queued" };
}

/**
 * Records a run executed by an external runtime (e.g. the Python LangGraph
 * service) and its cost. The caller authenticates as a user with agent.run.
 */
export async function reportExternalRun(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "agent.run");
  const d = parse(agentRunReportSchema, input);
  return asUser(ctx, async (tx) => {
    const agent = await one<{ id: string; name: string }>(tx, `select id, name from public.agents where organization_id = $1 and key = $2`, [ctx.orgId, d.agentKey]);
    if (!agent) throw notFound("Agent");
    let cost = d.estimatedCostUsd ?? null;
    let estimated = true;
    if (cost == null && d.provider && d.model && (d.inputTokens != null || d.outputTokens != null)) {
      cost = await estimateCost(tx, ctx.orgId, d.provider, d.model, d.inputTokens ?? 0, d.outputTokens ?? 0);
    } else if (cost != null) estimated = false;
    const run = await one<{ id: string }>(
      tx,
      `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, opportunity_id, venture_id, provider, model,
         output, error_message, input_tokens, output_tokens, estimated_cost_usd, started_at, completed_at, created_by, metadata)
       values ($1,$2,$3,$4,'api',$5,$6,$7,$8,$9::jsonb,$10,$11,$12,$13, coalesce($14::timestamptz, now()), coalesce($15::timestamptz, now()), $16, $17::jsonb)
       returning id`,
      [ctx.orgId, agent.id, d.status, d.mode, d.opportunityId ?? null, d.ventureId ?? null, d.provider ?? null, d.model ?? null,
        d.output ? JSON.stringify(d.output) : null, d.errorMessage ?? null, d.inputTokens ?? null, d.outputTokens ?? null, cost,
        d.startedAt ?? null, d.completedAt ?? null, ctx.userId, JSON.stringify({ reportedVia: "api", costIsEstimate: estimated })],
    );
    if (cost != null && cost > 0) {
      await tx.query(
        `insert into public.cost_events (organization_id, occurred_at, cost_category, provider, model, usage_type, input_tokens, output_tokens,
           cost_usd, is_estimate, source, description, agent_id, agent_run_id, venture_id, opportunity_id, created_by)
         values ($1, now(), 'ai_model', $2, $3, 'completion', $4, $5, $6, $7, 'agent_run', $8, $9, $10, $11, $12, $13)`,
        [ctx.orgId, d.provider ?? "unknown", d.model ?? null, d.inputTokens ?? null, d.outputTokens ?? null, cost, estimated,
          `${agent.name} run`, agent.id, run!.id, d.ventureId ?? null, d.opportunityId ?? null, ctx.userId],
      );
    }
    await audit(tx, ctx, {
      action: "agent.run_reported", entityType: "agent_run", entityId: run!.id, actorType: "agent",
      summary: `${agent.name} run reported (${d.status}${cost != null ? `, $${cost.toFixed(4)}` : ""})`,
      metadata: { agentKey: d.agentKey, mode: d.mode },
    });
    return run!;
  });
}

// ---------------------------------------------------------------------------
// Agent tasks (work queue foundation)
// ---------------------------------------------------------------------------
const taskSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().max(5000).optional().transform((v) => v || null),
  priority: z.enum(["low", "normal", "high"]).default("normal"),
  opportunityId: uuid.optional().transform((v) => v ?? null),
});

export interface AgentTask {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  opportunityTitle: string | null;
  createdAt: Date;
}

export async function listAgentTasks(ctx: AuthContext, agentId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, agentId);
  return asUser(ctx, (tx) =>
    tx.query<AgentTask>(
      `select t.id, t.title, t.description, t.status, t.priority, o.title as "opportunityTitle", t.created_at as "createdAt"
         from public.agent_tasks t left join public.opportunities o on o.id = t.opportunity_id
        where t.agent_id = $1 and t.organization_id = $2 order by case t.status when 'pending' then 0 when 'in_progress' then 1 else 2 end, t.created_at desc limit 100`,
      [agentId, ctx.orgId],
    ),
  );
}

export async function createAgentTask(ctx: AuthContext, agentId: string, input: unknown) {
  authorize(ctx, "agent.run");
  parse(uuid, agentId);
  const d = parse(taskSchema, input);
  await asUser(ctx, async (tx) => {
    const a = await one<{ name: string }>(tx, `select name from public.agents where id = $1 and organization_id = $2`, [agentId, ctx.orgId]);
    if (!a) throw notFound("Agent");
    await tx.query(
      `insert into public.agent_tasks (organization_id, agent_id, title, description, priority, opportunity_id, created_by) values ($1,$2,$3,$4,$5,$6,$7)`,
      [ctx.orgId, agentId, d.title, d.description, d.priority, d.opportunityId, ctx.userId],
    );
    await audit(tx, ctx, { action: "agent.task_created", entityType: "agent", entityId: agentId, summary: `Queued task "${d.title}" for ${a.name}` });
  });
}

export async function updateAgentTaskStatus(ctx: AuthContext, taskId: string, status: string) {
  authorize(ctx, "agent.run");
  parse(uuid, taskId);
  const s = parse(z.enum(["pending", "in_progress", "done", "failed", "cancelled"]), status);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ title: string; agent_id: string; prev: string }>(
      `update public.agent_tasks t set status = $3 from (select status as prev from public.agent_tasks where id = $1) p
        where t.id = $1 and t.organization_id = $2 returning t.title, t.agent_id, p.prev`,
      [taskId, ctx.orgId, s],
    );
    if (!rows.length) throw notFound("Task");
    await audit(tx, ctx, { action: "agent.task_updated", entityType: "agent", entityId: rows[0].agent_id, summary: `Task "${rows[0].title}" → ${s}`, changes: { status: { from: rows[0].prev, to: s } } });
  });
}
