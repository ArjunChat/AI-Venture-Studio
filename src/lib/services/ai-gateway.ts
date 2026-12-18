import "server-only";
/**
 * AI gateway — the ONLY path from VentureOS to a language model.
 *
 * For every attempt (first call, retry or fallback alike):
 *   1. route      catalog + routing rule + provider health → candidates
 *   2. lock       the organization row, so concurrent calls are serialized
 *   3. pre-flight emergency stop, agent enabled/approval, token caps, daily
 *                 run limits, price known, paid budget ($0 by default), hard
 *                 spending limits — the existing preflight(), unchanged
 *   4. limits     ai_usage_limits per organization / venture / agent /
 *                 mission + the mission's own budget, counting in-flight
 *                 reservations at their worst-case cost
 *   5. reserve    insert the invocation (status reserved, estimate fixed)
 *   6. call       the provider adapter, with a timeout; adapters never retry
 *   7. validate   structured output against its schema; tool calls against
 *                 the tools offered
 *   8. record     tokens, computed cost, provider-reported cost (null when
 *                 not reported — never 0 by assumption), latency, status;
 *                 paid costs also go to cost_events; audit log entry
 *
 * A refused attempt is recorded too. Keys never leave the server and are
 * never logged; prompts are not stored, only a request hash.
 */
import type { z } from "zod";
import { agentProfile } from "@/lib/agents/registry";
import { getDb } from "@/lib/db";
import type { Queryable } from "@/lib/db/types";
import { preflight, type PreflightAgent } from "@/lib/domain/execution-policy";
import { checkUsageLimits, type LimitPeriod, type LimitScope, type UsageLimit, type UsageTotals } from "@/lib/ai/limits";
import { providerAdapters } from "@/lib/ai/providers";
import { requestHash } from "@/lib/ai/reasoning";
import { circuitOpen, routeModel, type ProviderHealth, type RouteCandidate } from "@/lib/ai/router";
import { ProviderError, type CatalogModel, type ModelResponse, type ProviderKind, type TaskType, type ToolCallRequest, type ToolDefinition } from "@/lib/ai/types";
import { jsonSchemaOf, validateJson, validateToolCalls } from "@/lib/ai/validate";
import { monthStartUtc } from "./base";
import { readPolicy } from "./ai-controls";

export type ServiceRunner = <T>(fn: (tx: Queryable) => Promise<T>) => Promise<T>;
const serviceRunner: ServiceRunner = async (fn) => (await getDb()).withService(fn);

export interface InvokeRequest<T> {
  orgId: string;
  /** The person on whose behalf the call is made (mission creator); null for system work. */
  actorId: string | null;
  task: TaskType;
  purpose: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  schemaName: string;
  tools?: { definition: ToolDefinition; args: z.ZodType<unknown> }[];
  maxOutputTokens?: number;
  scope: { agentKey: string | null; agentMissionId: string | null; ventureId: string | null; opportunityId: string | null };
  signal?: AbortSignal;
}

export interface AttemptSummary { invocationId: string; model: string | null; provider: string | null; status: string; reason: string | null }

export type InvokeResult<T> =
  | { status: "succeeded"; value: T; toolCalls: ToolCallRequest[]; invocationId: string; provider: ProviderKind; model: string; servedModel: string | null; attempts: AttemptSummary[] }
  | { status: "refused" | "failed"; reason: string; attempts: AttemptSummary[] };

export const estimateTokens = (...texts: string[]) => Math.ceil(texts.reduce((a, t) => a + t.length, 0) / 4) + 16;

// ---------------------------------------------------------------------------
// Catalog, routing rules, health (read)
// ---------------------------------------------------------------------------
export async function loadCatalog(tx: Queryable, orgId: string): Promise<CatalogModel[]> {
  const rows = await tx.query<Omit<CatalogModel, "pricing"> & { inputUsd: number | null; outputUsd: number | null }>(
    `select m.id, m.provider, m.model_name as "modelName", m.label, m.tier, m.capabilities, m.context_window as "contextWindow",
            m.max_output_tokens as "maxOutputTokens", m.latency, m.is_local as "isLocal", m.enabled,
            p.input_usd_per_million::float8 as "inputUsd", p.output_usd_per_million::float8 as "outputUsd"
       from public.ai_models m
       left join lateral (select input_usd_per_million, output_usd_per_million from public.model_pricing mp
                           where mp.organization_id = m.organization_id and lower(mp.provider) = lower(m.provider) and lower(mp.model) = lower(m.model_name)
                             and mp.effective_from <= current_date order by mp.effective_from desc limit 1) p on true
      where m.organization_id = $1 order by m.tier, m.label`, [orgId]);
  return rows.map(({ inputUsd, outputUsd, ...m }) => ({ ...m, pricing: inputUsd == null || outputUsd == null ? null : { inputUsdPerMillion: inputUsd, outputUsdPerMillion: outputUsd } }));
}

export interface RoutingRule { taskType: TaskType; preferredModelId: string | null; fallbackModelIds: string[]; maxAttempts: number; timeoutMs: number; maxOutputTokens: number }
export const DEFAULT_RULE: Omit<RoutingRule, "taskType"> = { preferredModelId: null, fallbackModelIds: [], maxAttempts: 2, timeoutMs: 60_000, maxOutputTokens: 2048 };

export async function loadRule(tx: Queryable, orgId: string, task: TaskType): Promise<RoutingRule> {
  const r = (await tx.query<RoutingRule>(
    `select task_type as "taskType", preferred_model_id as "preferredModelId", fallback_model_ids as "fallbackModelIds", max_attempts as "maxAttempts",
            timeout_ms as "timeoutMs", max_output_tokens as "maxOutputTokens" from public.ai_routing_rules where organization_id = $1 and task_type = $2`, [orgId, task]))[0];
  return r ?? { taskType: task, ...DEFAULT_RULE };
}

const TRANSIENT = ["timeout", "rate_limited", "unavailable"];

export async function providerHealth(tx: Queryable, orgId: string): Promise<ProviderHealth[]> {
  const rows = await tx.query<{ provider: ProviderKind; failures: number; successes: number }>(
    `select provider, count(*) filter (where status = 'failed' and error_kind = any($2::text[]))::int as failures,
            count(*) filter (where status in ('succeeded', 'invalid_output'))::int as successes
       from public.ai_invocations where organization_id = $1 and provider is not null and created_at >= now() - interval '15 minutes'
      group by provider`, [orgId, TRANSIENT]);
  const adapters = providerAdapters();
  return (Object.keys(adapters) as ProviderKind[]).map((kind) => {
    const r = rows.find((x) => x.provider === kind);
    return { kind, configured: adapters[kind].isConfigured(), recentFailures: r?.failures ?? 0, recentSuccesses: r?.successes ?? 0 };
  });
}

// ---------------------------------------------------------------------------
// Pre-flight for one attempt (inside the locked transaction)
// ---------------------------------------------------------------------------
async function attemptPreflight(tx: Queryable, req: InvokeRequest<unknown>, c: RouteCandidate, inputTokens: number, maxOut: number) {
  const day = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
  const month = monthStartUtc();
  const policy = await readPolicy(tx, req.orgId);
  const agentRow = req.scope.agentKey
    ? (await tx.query<Omit<PreflightAgent, "provider" | "model" | "implementationStatus"> & { id: string; implementationStatus: string }>(
        `select id, name, enabled, implementation_status as "implementationStatus", max_output_tokens as "maxOutputTokens", max_runs_per_day as "maxRunsPerDay",
                max_tokens_per_run as "maxTokensPerRun", monthly_budget_usd::float8 as "monthlyBudgetUsd", requires_approval as "requiresApproval"
           from public.agents where organization_id = $1 and key = $2`, [req.orgId, req.scope.agentKey]))[0]
    : undefined;
  const agent: PreflightAgent = agentRow
    ? { ...agentRow, implementationStatus: agentProfile(req.scope.agentKey!) ? "implemented" : agentRow.implementationStatus, provider: c.model.provider, model: c.model.modelName }
    : req.scope.agentKey
      ? { name: req.scope.agentKey, enabled: false, implementationStatus: "not_implemented", provider: c.model.provider, model: c.model.modelName, maxOutputTokens: null, maxRunsPerDay: null, maxTokensPerRun: null, monthlyBudgetUsd: null, requiresApproval: true }
      : { name: "System", enabled: true, implementationStatus: "implemented", provider: c.model.provider, model: c.model.modelName, maxOutputTokens: null, maxRunsPerDay: null, maxTokensPerRun: null, monthlyBudgetUsd: null, requiresApproval: false };

  // Spend = recorded cost events + in-flight reservations at their estimate.
  const u = (await tx.query<{ orgRuns: number; agentRuns: number; paid: number; agentSpend: number; providerSpend: number; orgSpend: number }>(
    `select
       (select count(*)::int from public.agent_runs where organization_id = $1 and mode = 'live' and created_at >= $3)
         + (select count(*)::int from public.ai_invocations where organization_id = $1 and status <> 'refused' and created_at >= $3) as "orgRuns",
       (select count(*)::int from public.ai_invocations where organization_id = $1 and agent_key = $2 and status <> 'refused' and created_at >= $3) as "agentRuns",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and cost_category = 'ai_model' and occurred_at >= $4)
         + (select coalesce(sum(estimated_cost_usd), 0)::float8 from public.ai_invocations where organization_id = $1 and status = 'reserved') as paid,
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and agent_id = $6 and occurred_at >= $4)
         + (select coalesce(sum(estimated_cost_usd), 0)::float8 from public.ai_invocations where organization_id = $1 and agent_key = $2 and status = 'reserved') as "agentSpend",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and lower(provider) = lower($5) and occurred_at >= $4)
         + (select coalesce(sum(estimated_cost_usd), 0)::float8 from public.ai_invocations where organization_id = $1 and provider = $5 and status = 'reserved') as "providerSpend",
       (select coalesce(sum(cost_usd), 0)::float8 from public.cost_events where organization_id = $1 and occurred_at >= $4)
         + (select coalesce(sum(estimated_cost_usd), 0)::float8 from public.ai_invocations where organization_id = $1 and status = 'reserved') as "orgSpend"`,
    [req.orgId, req.scope.agentKey, day, month, c.model.provider, agentRow?.id ?? null]))[0];
  const limitRows = await tx.query<{ scope: string; scopeValue: string | null; limitUsd: number; isHardLimit: boolean }>(
    `select scope, scope_value as "scopeValue", limit_usd::float8 as "limitUsd", is_hard_limit as "isHardLimit" from public.spending_limits where organization_id = $1`, [req.orgId]);
  const pick = (f: (l: (typeof limitRows)[number]) => boolean) => { const l = limitRows.find(f); return l ? { limitUsd: l.limitUsd, isHardLimit: l.isHardLimit } : null; };

  const pf = preflight({
    policy, agent, providerConfigured: providerAdapters()[c.model.provider].isConfigured(), pricing: c.model.pricing,
    request: { inputTokens, maxOutputTokens: maxOut },
    usage: { orgLiveRunsToday: u.orgRuns, agentLiveRunsToday: u.agentRuns, paidAiSpendThisMonthUsd: u.paid, agentSpendThisMonthUsd: u.agentSpend, providerSpendThisMonthUsd: u.providerSpend, orgSpendThisMonthUsd: u.orgSpend },
    limits: {
      organization: pick((l) => l.scope === "organization"),
      provider: pick((l) => l.scope === "provider" && l.scopeValue?.toLowerCase() === c.model.provider),
      aiModelCategory: pick((l) => l.scope === "cost_category" && l.scopeValue === "ai_model"),
    },
    approvedForRun: false,
  });

  // Usage limits (calls, tokens, USD) per scope.
  const limits = await tx.query<UsageLimit>(
    `select scope, scope_id as "scopeId", period, max_calls as "maxCalls", max_tokens as "maxTokens", max_cost_usd::float8 as "maxCostUsd"
       from public.ai_usage_limits where organization_id = $1`, [req.orgId]);
  const ids = { venture: req.scope.ventureId, agent: agentRow?.id ?? null, mission: req.scope.agentMissionId };
  const usage: Record<string, UsageTotals> = {};
  for (const l of limits) {
    if (l.scope !== "organization" && l.scopeId !== ids[l.scope as Exclude<LimitScope, "organization">]) continue;
    const key = `${l.scope}:${l.period}`;
    if (usage[key]) continue;
    usage[key] = await totals(tx, req.orgId, l.scope, req.scope, l.period, day, month);
  }
  const mission = req.scope.agentMissionId
    ? (await tx.query<{ maxCostUsd: number; usedCostUsd: number; calls: number }>(
        `select m.max_cost_usd::float8 as "maxCostUsd",
                (select coalesce(sum(coalesce(i.actual_cost_usd, i.computed_cost_usd, i.estimated_cost_usd)), 0)::float8 from public.ai_invocations i where i.agent_mission_id = m.id and i.status <> 'refused') as "usedCostUsd",
                (select count(*)::int from public.ai_invocations i where i.agent_mission_id = m.id and i.status <> 'refused') as calls
           from public.agent_missions m where m.id = $1 and m.organization_id = $2`, [req.scope.agentMissionId, req.orgId]))[0] ?? null
    : null;
  const limitBlockers = checkUsageLimits({ limits, usage, request: { tokens: inputTokens + maxOut, costUsd: pf.estimate.costUsd ?? 0 }, ids, mission });
  return { pf, limitBlockers, emergency: policy.emergencyStop };
}

async function totals(tx: Queryable, orgId: string, scope: LimitScope, s: InvokeRequest<unknown>["scope"], period: LimitPeriod, day: Date, month: Date): Promise<UsageTotals> {
  const filter = scope === "organization" ? { sql: "true", value: null }
    : scope === "venture" ? { sql: "venture_id = $3::uuid", value: s.ventureId }
    : scope === "agent" ? { sql: "agent_key = $3::text", value: s.agentKey }
    : { sql: "agent_mission_id = $3::uuid", value: s.agentMissionId };
  const since = period === "daily" ? day : period === "monthly" ? month : new Date(0);
  return (await tx.query<UsageTotals>(
    `select count(*)::int as calls,
            coalesce(sum(coalesce(input_tokens + output_tokens, input_tokens_estimate + max_output_tokens)), 0)::int as tokens,
            coalesce(sum(coalesce(actual_cost_usd, computed_cost_usd, estimated_cost_usd)), 0)::float8 as "costUsd"
       from public.ai_invocations where organization_id = $1 and status <> 'refused' and created_at >= $2 and ${filter.sql}`,
    scope === "organization" ? [orgId, since] : [orgId, since, filter.value]))[0];
}

// ---------------------------------------------------------------------------
// Invoke
// ---------------------------------------------------------------------------
export async function invokeModel<T>(req: InvokeRequest<T>, run: ServiceRunner = serviceRunner): Promise<InvokeResult<T>> {
  const chainId = crypto.randomUUID();
  const attempts: AttemptSummary[] = [];
  const hash = requestHash({ s: req.system, p: req.prompt, schema: req.schemaName, tools: req.tools?.map((t) => t.definition.name) ?? [] });
  const inputTokens = estimateTokens(req.system, req.prompt, JSON.stringify(req.tools?.map((t) => t.definition) ?? []));

  const { catalog, rule, health } = await run(async (tx) => ({ catalog: await loadCatalog(tx, req.orgId), rule: await loadRule(tx, req.orgId, req.task), health: await providerHealth(tx, req.orgId) }));
  const maxOut = Math.min(req.maxOutputTokens ?? rule.maxOutputTokens, rule.maxOutputTokens);
  const route = routeModel(catalog, {
    task: req.task, requiredCapabilities: req.tools?.length ? ["tools"] : [], estimatedInputTokens: inputTokens, maxOutputTokens: maxOut,
    preferredModelId: rule.preferredModelId, fallbackModelIds: rule.fallbackModelIds,
  }, health);
  const routing = {
    task: req.task, why: route.profile.why,
    candidates: route.candidates.map((c) => ({ id: c.model.id, model: c.model.modelName, provider: c.model.provider, score: c.score, estimatedCostUsd: c.estimatedCostUsd, reasons: c.reasons })),
    rejected: route.rejected.map((r) => ({ id: r.model.id, model: r.model.modelName, provider: r.model.provider, reasons: r.reasons })),
  };

  if (!route.candidates.length) {
    const reason = catalog.length ? `No model can take this ${req.task} task: ${route.rejected.map((r) => `${r.model.label} (${r.reasons.join("; ")})`).join(" · ")}` : "No model is configured in the AI catalog.";
    const id = await recordRefusal(run, req, chainId, 1, null, routing, hash, inputTokens, maxOut, "preflight", reason, {});
    attempts.push({ invocationId: id, model: null, provider: null, status: "refused", reason });
    return { status: "refused", reason, attempts };
  }

  const sequence = Array.from({ length: Math.max(1, rule.maxAttempts) }, (_, i) => route.candidates[Math.min(i, route.candidates.length - 1)]);
  let lastReason = "";
  let anyCall = false;
  for (let i = 0; i < sequence.length; i++) {
    const c = sequence[i];
    if (req.signal?.aborted) break;
    if (i > 0 && circuitOpen(health.find((h) => h.kind === c.model.provider))) continue;

    // 2–5: lock, pre-flight, limits, reserve — one transaction.
    const reserved = await run(async (tx) => {
      await tx.query(`select id from public.organizations where id = $1 for update`, [req.orgId]);
      const { pf, limitBlockers, emergency } = await attemptPreflight(tx, req, c, inputTokens, maxOut);
      if (pf.decision !== "allowed" || limitBlockers.length) {
        const blockers = [...pf.blockers, ...limitBlockers, ...(pf.decision === "needs_approval" ? ["This call needs approval; model calls that need approval are not run by agents."] : [])];
        const kind = emergency ? "emergency_stop" : pf.blockers.length || pf.decision === "needs_approval" ? "preflight" : "limit";
        const id = await insertInvocation(tx, req, chainId, i + 1, c.model, routing, hash, inputTokens, maxOut, {
          status: "refused", costStatus: "none", estimate: pf.estimate.costUsd, errorKind: kind, error: blockers.join(" ").slice(0, 2000), preflight: { decision: pf.decision === "allowed" ? "blocked" : pf.decision, blockers, estimate: pf.estimate },
        });
        await auditRow(tx, req, id, "ai.invocation_refused", `AI call refused (${c.model.label}): ${blockers[0] ?? "blocked"}`);
        return { id: null as string | null, refusedId: id, reason: blockers.join(" ") };
      }
      const id = await insertInvocation(tx, req, chainId, i + 1, c.model, routing, hash, inputTokens, maxOut, {
        status: "reserved", costStatus: "estimated", estimate: pf.estimate.costUsd, errorKind: null, error: null, preflight: { decision: pf.decision, blockers: [], estimate: pf.estimate },
      });
      return { id, refusedId: null, reason: "" };
    });
    if (!reserved.id) {
      attempts.push({ invocationId: reserved.refusedId!, model: c.model.modelName, provider: c.model.provider, status: "refused", reason: reserved.reason });
      lastReason = reserved.reason;
      continue; // a cheaper or free candidate may still pass
    }

    // 6: call
    anyCall = true;
    const started = Date.now();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort("timeout"), rule.timeoutMs);
    const onAbort = () => ac.abort("aborted");
    req.signal?.addEventListener("abort", onAbort, { once: true });
    let response: ModelResponse | null = null;
    let err: ProviderError | null = null;
    try {
      response = await providerAdapters()[c.model.provider].complete({
        model: c.model.modelName, system: req.system, messages: [{ role: "user", content: req.prompt }], maxOutputTokens: maxOut,
        jsonSchema: { name: req.schemaName, schema: jsonSchemaOf(req.schema as z.ZodType<unknown>) },
        tools: req.tools?.map((t) => t.definition),
      }, ac.signal);
    } catch (e) {
      err = e instanceof ProviderError ? e : new ProviderError("invalid_response", "The provider adapter failed unexpectedly", false);
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", onAbort);
    }
    const latency = Date.now() - started;

    // 7: validate
    let value: T | null = null;
    let outcome: { status: "succeeded" | "failed" | "invalid_output"; errorKind: string | null; error: string | null; retryable: boolean };
    if (err) outcome = { status: "failed", errorKind: err.kind, error: err.message, retryable: err.retryable };
    else if (response!.finishReason === "refusal" || response!.finishReason === "content_filter") outcome = { status: "failed", errorKind: "invalid_response", error: "The model declined the request", retryable: false };
    else if (response!.finishReason === "length") outcome = { status: "invalid_output", errorKind: "invalid_output", error: "The output was cut off at the token limit", retryable: true };
    else {
      const toolVerdicts = validateToolCalls(response!.toolCalls, Object.fromEntries((req.tools ?? []).map((t) => [t.definition.name, t.args])));
      const badTool = toolVerdicts.find((v) => !v.ok);
      const v = validateJson(req.schema, response!.text);
      if (badTool) outcome = { status: "invalid_output", errorKind: "tool_violation", error: badTool.reason, retryable: false };
      else if (!v.ok) outcome = { status: "invalid_output", errorKind: "invalid_output", error: `Output does not match the ${req.schemaName} schema: ${v.errors.slice(0, 5).join("; ")}`, retryable: true };
      else { value = v.value; outcome = { status: "succeeded", errorKind: null, error: null, retryable: false }; }
    }

    // 8: record
    const usage = response?.usage ?? { inputTokens: null, outputTokens: null, reportedCostUsd: null };
    const computed = usage.inputTokens != null && usage.outputTokens != null && c.model.pricing
      ? Math.round(((usage.inputTokens / 1e6) * c.model.pricing.inputUsdPerMillion + (usage.outputTokens / 1e6) * c.model.pricing.outputUsdPerMillion) * 1e6) / 1e6
      : null;
    const actual = usage.reportedCostUsd;
    // A call that reached the provider but reported nothing has an UNKNOWN cost (not 0): it may still be billed.
    const costStatus = actual != null ? "actual" : computed != null ? "computed" : response || (err && err.kind !== "auth" && err.kind !== "bad_request") ? "unknown" : "none";
    await run(async (tx) => {
      await tx.query(
        `update public.ai_invocations set status = $2, served_model = $3, input_tokens = $4, output_tokens = $5, computed_cost_usd = $6, actual_cost_usd = $7,
                cost_status = $8, latency_ms = $9, error_kind = $10, error = $11, output = $12::jsonb, finished_at = now()
          where id = $1 and status = 'reserved'`,
        [reserved.id, outcome.status, response?.servedModel?.slice(0, 120) ?? null, usage.inputTokens, usage.outputTokens, costStatus === "unknown" ? null : computed, costStatus === "unknown" ? null : actual,
          costStatus, latency, outcome.errorKind, outcome.error?.slice(0, 2000) ?? null, value == null ? null : JSON.stringify(value)]);
      const cost = actual ?? computed;
      if (cost != null && cost > 0) {
        const agent = req.scope.agentKey ? (await tx.query<{ id: string }>(`select id from public.agents where organization_id = $1 and key = $2`, [req.orgId, req.scope.agentKey]))[0] : undefined;
        await tx.query(
          `insert into public.cost_events (organization_id, cost_category, provider, model, usage_type, input_tokens, output_tokens, cost_usd, is_estimate, source, description, agent_id, venture_id, opportunity_id, created_by)
           values ($1,'ai_model',$2,$3,'completion',$4,$5,$6,$7,'agent_run',$8,$9,$10,$11,$12)`,
          [req.orgId, c.model.provider, c.model.modelName, usage.inputTokens, usage.outputTokens, cost, actual == null, `AI invocation ${reserved.id}: ${req.purpose}`.slice(0, 1000), agent?.id ?? null, req.scope.ventureId, req.scope.opportunityId, req.actorId]);
      }
      await auditRow(tx, req, reserved.id!, `ai.invocation_${outcome.status}`, `AI ${req.task} call ${outcome.status} on ${c.model.label} (${latency} ms${cost != null ? `, $${cost.toFixed(6)}` : costStatus === "unknown" ? ", cost unknown" : ""})${outcome.error ? `: ${outcome.error}` : ""}`);
    });
    attempts.push({ invocationId: reserved.id, model: c.model.modelName, provider: c.model.provider, status: outcome.status, reason: outcome.error });

    if (outcome.status === "succeeded") {
      return { status: "succeeded", value: value as T, toolCalls: response!.toolCalls, invocationId: reserved.id, provider: c.model.provider, model: c.model.modelName, servedModel: response!.servedModel, attempts };
    }
    lastReason = outcome.error ?? "failed";
    if (!outcome.retryable) break;
  }
  return { status: anyCall ? "failed" : "refused", reason: lastReason || "No attempt could be made", attempts };
}

interface InvocationFields { status: "reserved" | "refused"; costStatus: "estimated" | "none"; estimate: number | null; errorKind: string | null; error: string | null; preflight: Record<string, unknown> }

async function insertInvocation(tx: Queryable, req: InvokeRequest<unknown>, chainId: string, attempt: number, model: CatalogModel | null, routing: Record<string, unknown>, hash: string, inputTokens: number, maxOut: number, f: InvocationFields): Promise<string> {
  return (await tx.query<{ id: string }>(
    `insert into public.ai_invocations (organization_id, status, task_type, purpose, provider, model_id, model_name, attempt, chain_id, agent_mission_id, agent_key, venture_id, opportunity_id,
                                        input_tokens_estimate, max_output_tokens, estimated_cost_usd, cost_status, error_kind, error, preflight, routing, request_hash, created_by, finished_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21::jsonb,$22,$23, case when $2 = 'reserved' then null else now() end) returning id`,
    [req.orgId, f.status, req.task, req.purpose.slice(0, 300), model?.provider ?? null, model?.id ?? null, model?.modelName ?? null, attempt, chainId, req.scope.agentMissionId, req.scope.agentKey,
      req.scope.ventureId, req.scope.opportunityId, inputTokens, maxOut, f.estimate, f.costStatus, f.errorKind, f.error, JSON.stringify(f.preflight), JSON.stringify(routing), hash, req.actorId]))[0].id;
}

async function recordRefusal(run: ServiceRunner, req: InvokeRequest<unknown>, chainId: string, attempt: number, model: CatalogModel | null, routing: Record<string, unknown>, hash: string, inputTokens: number, maxOut: number, kind: string, reason: string, pf: Record<string, unknown>) {
  return run(async (tx) => {
    const id = await insertInvocation(tx, req, chainId, attempt, model, routing, hash, inputTokens, maxOut, { status: "refused", costStatus: "none", estimate: null, errorKind: kind, error: reason.slice(0, 2000), preflight: pf });
    await auditRow(tx, req, id, "ai.invocation_refused", `AI call refused: ${reason}`);
    return id;
  });
}

async function auditRow(tx: Queryable, req: InvokeRequest<unknown>, id: string, action: string, summary: string) {
  await tx.query(
    `insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system',$2,'ai_invocation',$3,$4,$5::jsonb)`,
    [req.orgId, action, id, summary.slice(0, 1000), JSON.stringify({ task: req.task, purpose: req.purpose.slice(0, 300), agentKey: req.scope.agentKey, missionId: req.scope.agentMissionId, onBehalfOf: req.actorId })]);
}
