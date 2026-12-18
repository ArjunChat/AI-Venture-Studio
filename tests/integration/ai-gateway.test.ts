/**
 * AI gateway and model-backed missions on the database, with MOCKED provider
 * adapters only (no network, no paid call). Covers routing, pre-flight and
 * budget enforcement ($0 default), usage limits under concurrency, retries
 * as separately budgeted invocations, fallback, timeouts, unknown costs,
 * the emergency stop, ledger immutability, human review of AI results and a
 * model-mode mission end to end through the worker.
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { setProviderAdaptersForTests, providerConnections } from "@/lib/ai/providers";
import { ProviderError, type ModelRequest, type ModelResponse, type ProviderAdapter, type ProviderKind } from "@/lib/ai/types";
import { invokeModel, type InvokeRequest } from "@/lib/services/ai-gateway";
import { aiOverview, getInvocation, listEvaluations, listInvocations, reviewEvaluation, routingPreview, saveModel, saveRoutingRule, saveUsageLimit } from "@/lib/services/ai-intelligence";
import { setEmergencyStop } from "@/lib/services/ai-controls";
import { createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { getMission, startMission } from "@/lib/services/agent-missions";
import { Worker } from "@/lib/worker/worker";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------
type Handler = (req: ModelRequest, signal: AbortSignal, n: number) => Promise<ModelResponse>;
function mock(kind: ProviderKind, handler: Handler, configured = true) {
  const calls: ModelRequest[] = [];
  const adapter: ProviderAdapter = { kind, isConfigured: () => configured, complete: (req, signal) => { calls.push(req); return handler(req, signal, calls.length); } };
  return { adapter, calls };
}
const reply = (value: unknown, usage: Partial<ModelResponse["usage"]> = {}): ModelResponse => ({
  text: typeof value === "string" ? value : JSON.stringify(value), toolCalls: [], finishReason: "stop",
  usage: { inputTokens: 120, outputTokens: 30, reportedCostUsd: null, ...usage }, servedModel: null,
});
function install(adapters: Partial<Record<ProviderKind, ProviderAdapter>>) {
  const unconfigured = (kind: ProviderKind): ProviderAdapter => ({ kind, isConfigured: () => false, complete: async () => { throw new Error("not configured"); } });
  setProviderAdaptersForTests({ openai: unconfigured("openai"), anthropic: unconfigured("anthropic"), openai_compatible: unconfigured("openai_compatible"), ...adapters });
}
afterEach(() => setProviderAdaptersForTests(null));

const answer = z.object({ answer: z.string().min(1) });
const request = (orgId: string, extra: Partial<InvokeRequest<{ answer: string }>> = {}): InvokeRequest<{ answer: string }> => ({
  orgId, actorId: null, task: "classification", purpose: "Classify a test record", system: "Answer briefly.", prompt: "Is this a test?",
  schema: answer, schemaName: "answer", scope: { agentKey: null, agentMissionId: null, ventureId: null, opportunityId: null }, ...extra,
});

async function addModel(orgId: string, o: { provider: ProviderKind; name: string; tier?: string; price?: [number, number] | null; enabled?: boolean; caps?: string[] }) {
  const id = (await svc<{ id: string }>(
    `insert into public.ai_models (organization_id, provider, model_name, label, tier, capabilities, context_window, max_output_tokens, is_local, enabled)
     values ($1,$2,$3,$4,$5,$6,128000,8192,$7,$8) returning id`,
    [orgId, o.provider, o.name, `Test ${o.name}`, o.tier ?? "standard", o.caps ?? ["json_output"], o.provider === "openai_compatible", o.enabled ?? true]))[0].id;
  if (o.price !== null) {
    const [i, out] = o.price ?? [0, 0];
    await svc(`insert into public.model_pricing (organization_id, provider, model, input_usd_per_million, output_usd_per_million) values ($1,$2,$3,$4,$5)`, [orgId, o.provider, o.name, i, out]);
  }
  return id;
}
const invocations = (orgId: string) => svc<{ status: string; attempt: number; chainId: string; costStatus: string; computed: number | null; actual: number | null; errorKind: string | null; provider: string | null }>(
  `select status, attempt, chain_id as "chainId", cost_status as "costStatus", computed_cost_usd::float8 as computed, actual_cost_usd::float8 as actual, error_kind as "errorKind", provider
     from public.ai_invocations where organization_id = $1 order by created_at, attempt`, [orgId]);

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
});

// ---------------------------------------------------------------------------
describe("routing and pre-flight", () => {
  it("refuses and records when no model is configured", async () => {
    const o = await createUserWithOrg("NoCatalog");
    const r = await invokeModel(request(o.orgId));
    expect(r).toMatchObject({ status: "refused", reason: "No model is configured in the AI catalog." });
    expect(await invocations(o.orgId)).toEqual([expect.objectContaining({ status: "refused", costStatus: "none", errorKind: "preflight" })]);
    const audits = await svc(`select action from public.audit_logs where organization_id = $1 and action like 'ai.%'`, [o.orgId]);
    expect(audits).toEqual([{ action: "ai.invocation_refused" }]);
  });

  it("refuses a paid model under the default $0 budget without calling the provider", async () => {
    const o = await createUserWithOrg("ZeroBudget");
    await addModel(o.orgId, { provider: "anthropic", name: "paid-model", price: [3, 15] });
    const m = mock("anthropic", async () => reply({ answer: "yes" }));
    install({ anthropic: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r.status).toBe("refused");
    expect(r.status === "refused" && r.reason).toMatch(/paid AI budget is \$0/);
    expect(m.calls).toHaveLength(0);
    expect((await invocations(o.orgId)).every((i) => i.status === "refused" && i.costStatus === "none")).toBe(true);
  });

  it("refuses a model with no price (unknown cost is never treated as free)", async () => {
    const o = await createUserWithOrg("NoPrice");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-unpriced", price: null });
    const m = mock("openai_compatible", async () => reply({ answer: "yes" }));
    install({ openai_compatible: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r.status === "refused" && r.reason).toMatch(/price unknown/i);
    expect(m.calls).toHaveLength(0);
  });

  it("refuses when the provider has no credentials", async () => {
    const o = await createUserWithOrg("NoKey");
    await addModel(o.orgId, { provider: "openai", name: "free-model" });
    install({});
    const r = await invokeModel(request(o.orgId));
    expect(r.status === "refused" && r.reason).toMatch(/no server credentials/i);
  });

  it("runs a $0 model, validates the structured output and records tokens and cost", async () => {
    const o = await createUserWithOrg("FreeLocal");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-small", tier: "small" });
    const m = mock("openai_compatible", async () => reply({ answer: "yes" }));
    install({ openai_compatible: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r).toMatchObject({ status: "succeeded", value: { answer: "yes" }, provider: "openai_compatible", model: "local-small" });
    expect(m.calls[0].jsonSchema?.name).toBe("answer");
    expect(m.calls[0].model).toBe("local-small");
    const [row] = await invocations(o.orgId);
    expect(row).toMatchObject({ status: "succeeded", costStatus: "computed", computed: 0, actual: null });
    expect(await svc(`select 1 from public.cost_events where organization_id = $1`, [o.orgId])).toHaveLength(0);
    const audit = await svc<{ action: string; summary: string; metadata: Record<string, unknown> }>(`select action, summary, metadata from public.audit_logs where organization_id = $1 and action = 'ai.invocation_succeeded'`, [o.orgId]);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain("Is this a test?"); // prompts are not stored
  });

  it("applies agent pre-flight: a disabled or approval-gated agent cannot call a model", async () => {
    const o = await createUserWithOrg("AgentGate");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    const m = mock("openai_compatible", async () => reply({ answer: "yes" }));
    install({ openai_compatible: m.adapter });
    const scope = { agentKey: "market_research", agentMissionId: null, ventureId: null, opportunityId: null };
    expect((await invokeModel(request(o.orgId, { scope }))).status).toBe("refused"); // seeded agents are disabled
    await svc(`update public.agents set enabled = true where organization_id = $1 and key = 'market_research'`, [o.orgId]);
    const gated = await invokeModel(request(o.orgId, { scope }));
    expect(gated.status === "refused" && gated.reason).toMatch(/approval/i);
    await svc(`update public.agents set requires_approval = false where organization_id = $1 and key = 'market_research'`, [o.orgId]);
    expect((await invokeModel(request(o.orgId, { scope }))).status).toBe("succeeded");
    expect(m.calls).toHaveLength(1);
  });

  it("the emergency stop blocks every call", async () => {
    const o = await createUserWithOrg("Stopped");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    const m = mock("openai_compatible", async () => reply({ answer: "yes" }));
    install({ openai_compatible: m.adapter });
    await setEmergencyStop(o, { engaged: true, reason: "Test stop" });
    const r = await invokeModel(request(o.orgId));
    expect(r.status).toBe("refused");
    expect(m.calls).toHaveLength(0);
    expect((await invocations(o.orgId))[0]).toMatchObject({ status: "refused", errorKind: "emergency_stop" });
  });
});

// ---------------------------------------------------------------------------
describe("retries, fallback and failures", () => {
  it("retries invalid output as a NEW invocation in the same chain", async () => {
    const o = await createUserWithOrg("Retry");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    const m = mock("openai_compatible", async (_r, _s, n) => (n === 1 ? reply("not json at all") : reply({ answer: "fixed" })));
    install({ openai_compatible: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r).toMatchObject({ status: "succeeded", value: { answer: "fixed" } });
    const rows = await invocations(o.orgId);
    expect(rows.map((x) => [x.attempt, x.status])).toEqual([[1, "invalid_output"], [2, "succeeded"]]);
    expect(new Set(rows.map((x) => x.chainId)).size).toBe(1);
  });

  it("each retry passes pre-flight again: a call limit stops the retry", async () => {
    const o = await createUserWithOrg("RetryLimit");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    await saveUsageLimit(o, { scope: "organization", period: "daily", maxCalls: 1 });
    const m = mock("openai_compatible", async () => reply("{}"));
    install({ openai_compatible: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r.status).toBe("failed");
    expect(m.calls).toHaveLength(1);
    expect((await invocations(o.orgId)).map((x) => [x.status, x.errorKind])).toEqual([["invalid_output", "invalid_output"], ["refused", "limit"]]);
  });

  it("falls back to the next candidate after a retryable provider failure", async () => {
    const o = await createUserWithOrg("Fallback");
    const primary = await addModel(o.orgId, { provider: "anthropic", name: "primary" });
    const backup = await addModel(o.orgId, { provider: "openai_compatible", name: "backup" });
    await saveRoutingRule(o, { taskType: "classification", preferredModelId: primary, fallbackModelIds: [backup], maxAttempts: 2, timeoutMs: 5000, maxOutputTokens: 512 });
    const a = mock("anthropic", async () => { throw new ProviderError("unavailable", "Provider returned HTTP 529", true, 529); });
    const b = mock("openai_compatible", async () => reply({ answer: "from backup" }));
    install({ anthropic: a.adapter, openai_compatible: b.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r).toMatchObject({ status: "succeeded", model: "backup" });
    expect((await invocations(o.orgId)).map((x) => [x.provider, x.status, x.errorKind, x.costStatus])).toEqual([
      ["anthropic", "failed", "unavailable", "unknown"],
      ["openai_compatible", "succeeded", null, "computed"],
    ]);
  });

  it("does not retry a non-retryable failure (auth)", async () => {
    const o = await createUserWithOrg("NoRetry");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    const m = mock("openai_compatible", async () => { throw new ProviderError("auth", "Provider rejected the credentials", false, 401); });
    install({ openai_compatible: m.adapter });
    const r = await invokeModel(request(o.orgId));
    expect(r.status).toBe("failed");
    expect(m.calls).toHaveLength(1);
    expect((await invocations(o.orgId))[0]).toMatchObject({ status: "failed", errorKind: "auth", costStatus: "none" });
  });

  it("enforces the timeout and records it", async () => {
    const o = await createUserWithOrg("Timeout");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    await saveRoutingRule(o, { taskType: "classification", maxAttempts: 1, timeoutMs: 1000, maxOutputTokens: 512 });
    const m = mock("openai_compatible", (_r, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new ProviderError("timeout", "The provider did not answer in time", true)))));
    install({ openai_compatible: m.adapter });
    const t0 = Date.now();
    const r = await invokeModel(request(o.orgId));
    expect(r.status).toBe("failed");
    expect(Date.now() - t0).toBeLessThan(4000);
    expect((await invocations(o.orgId))[0]).toMatchObject({ status: "failed", errorKind: "timeout", costStatus: "unknown", computed: null, actual: null });
  });

  it("keeps an unreported cost unknown, not zero", async () => {
    const o = await createUserWithOrg("Unknown");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    install({ openai_compatible: mock("openai_compatible", async () => reply({ answer: "ok" }, { inputTokens: null, outputTokens: null })).adapter });
    expect((await invokeModel(request(o.orgId))).status).toBe("succeeded");
    expect((await invocations(o.orgId))[0]).toMatchObject({ costStatus: "unknown", computed: null, actual: null });
    const ov = await aiOverview(o);
    expect(ov.usage.unknownCost).toBe(1);
    expect(ov.usage.costUsd).toBeNull();
  });

  it("rejects a tool call the request did not offer", async () => {
    const o = await createUserWithOrg("Tools");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std", caps: ["json_output", "tools"] });
    install({ openai_compatible: mock("openai_compatible", async () => ({ ...reply({ answer: "ok" }), toolCalls: [{ id: "t1", name: "email.send", arguments: {} }] })).adapter });
    const r = await invokeModel(request(o.orgId, { tools: [{ definition: { name: "evidence_summary", description: "Summarize evidence", parameters: { type: "object", properties: {} } }, args: z.object({}) }] }));
    expect(r.status).toBe("failed");
    expect((await invocations(o.orgId))[0]).toMatchObject({ status: "invalid_output", errorKind: "tool_violation" });
  });
});

// ---------------------------------------------------------------------------
describe("paid calls (budget set by an owner in the test database)", () => {
  it("books computed and provider-reported costs, and the budget stops further calls", async () => {
    const o = await createUserWithOrg("Paid");
    await addModel(o.orgId, { provider: "openai", name: "paid-std", price: [1000, 1000] }); // deliberately expensive
    await svc(`insert into public.ai_execution_policies (organization_id, paid_monthly_budget_usd, require_approval_for_paid_calls, approval_threshold_usd) values ($1, 1.4, false, 100)`, [o.orgId]);
    const m = mock("openai", async (_r, _s, n) => reply({ answer: "paid" }, { inputTokens: 500, outputTokens: 100, reportedCostUsd: n === 1 ? 0.75 : null }));
    install({ openai: m.adapter });
    const first = await invokeModel(request(o.orgId, { maxOutputTokens: 128 }));
    expect(first.status).toBe("succeeded");
    const second = await invokeModel(request(o.orgId, { maxOutputTokens: 128 }));
    expect(second.status).toBe("succeeded");
    const rows = await invocations(o.orgId);
    expect(rows.map((x) => x.costStatus)).toEqual(["actual", "computed"]);
    expect(rows[0].actual).toBe(0.75);
    expect(rows[1].computed).toBeCloseTo(0.6, 6);
    const events = await svc<{ cost: number; isEstimate: boolean; source: string }>(`select cost_usd::float8 as cost, is_estimate as "isEstimate", source from public.cost_events where organization_id = $1 order by occurred_at`, [o.orgId]);
    expect(events).toEqual([{ cost: 0.75, isEstimate: false, source: "agent_run" }, { cost: 0.6, isEstimate: true, source: "agent_run" }]);
    // $1.35 spent of $1.40; the next call's worst-case estimate (~$0.16) exceeds what is left.
    const third = await invokeModel(request(o.orgId, { maxOutputTokens: 128 }));
    expect(third.status).toBe("refused");
    expect(m.calls).toHaveLength(2);
  });

  it("concurrent calls cannot overrun a usage limit (reservations count in-flight calls)", async () => {
    const o = await createUserWithOrg("Concurrent");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    await saveUsageLimit(o, { scope: "organization", period: "daily", maxCalls: 3 });
    let inFlight = 0, peak = 0;
    install({ openai_compatible: mock("openai_compatible", async () => { inFlight++; peak = Math.max(peak, inFlight); await new Promise((r) => setTimeout(r, 30)); inFlight--; return reply({ answer: "ok" }); }).adapter });
    const results = await Promise.all(Array.from({ length: 8 }, () => invokeModel(request(o.orgId))));
    expect(results.filter((r) => r.status === "succeeded")).toHaveLength(3);
    const rows = await invocations(o.orgId);
    expect(rows.filter((r) => r.status !== "refused")).toHaveLength(3);
    expect(rows.filter((r) => r.status === "refused").every((r) => r.errorKind === "limit")).toBe(true);
    expect(peak).toBeLessThanOrEqual(3);
  });
});

// ---------------------------------------------------------------------------
describe("ledger and review controls", () => {
  let o: AuthContext, admin: AuthContext, analyst: AuthContext, viewer: AuthContext;
  let invocationId: string, evaluationId: string;
  beforeAll(async () => {
    o = await createUserWithOrg("Ledger");
    admin = await addMember(o, "admin");
    analyst = await addMember(o, "analyst");
    viewer = await addMember(o, "viewer");
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    install({ openai_compatible: mock("openai_compatible", async () => reply({ answer: "ok" })).adapter });
    const r = await invokeModel(request(o.orgId));
    if (r.status !== "succeeded") throw new Error("setup failed");
    invocationId = r.invocationId;
    evaluationId = (await svc<{ id: string }>(`insert into public.ai_evaluations (organization_id, invocation_id, verdict, dimensions) values ($1,$2,'warn','{}'::jsonb) returning id`, [o.orgId, invocationId]))[0].id;
  });

  it("invocations are written by the server only and are immutable once finished", async () => {
    await expect(asRaw(admin, `insert into public.ai_invocations (organization_id, status, task_type, purpose, chain_id, cost_status) values ($1,'refused','planning','Forged row', gen_random_uuid(), 'none')`, [o.orgId])).rejects.toThrow();
    await expect(asRaw(o, `update public.ai_invocations set actual_cost_usd = 0 where id = $1`, [invocationId])).rejects.toThrow();
    await expect(svc(`update public.ai_invocations set error = 'rewrite' where id = $1`, [invocationId])).rejects.toThrow(/immutable/);
    await expect(asRaw(o, `delete from public.ai_invocations where id = $1`, [invocationId])).rejects.toThrow();
  });

  it("AI cannot certify its own work", async () => {
    await expect(svc(`insert into public.ai_evaluations (organization_id, invocation_id, verdict, dimensions, verification_status, reviewed_at) values ($1,$2,'pass','{}'::jsonb,'accepted',now())`, [o.orgId, invocationId])).rejects.toThrow(/cannot certify/);
    await expect(svc(`update public.ai_evaluations set verification_status = 'accepted', reviewed_at = now() where id = $1`, [evaluationId])).rejects.toThrow(/only a person/);
  });

  it("only an admin reviews, as themselves, once", async () => {
    await expect(reviewEvaluation(analyst, evaluationId, { decision: "accepted" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(asRaw(viewer, `update public.ai_evaluations set verification_status = 'accepted', reviewed_by = $2, reviewed_at = now() where id = $1`, [evaluationId, viewer.userId])).resolves.toEqual([]);
    await expect(asRaw(admin, `update public.ai_evaluations set verification_status = 'accepted', reviewed_by = $2, reviewed_at = now() where id = $1`, [evaluationId, o.userId])).rejects.toThrow(/by the reviewer themselves/);
    await expect(reviewEvaluation(admin, evaluationId, { decision: "rejected" })).rejects.toMatchObject({ code: "validation" });
    await reviewEvaluation(admin, evaluationId, { decision: "rejected", note: "Market size claim is unsupported" });
    await expect(reviewEvaluation(o, evaluationId, { decision: "accepted" })).rejects.toThrow(/final/);
    await expect(asRaw(o, `update public.ai_evaluations set verification_status = 'accepted', reviewed_by = $2 where id = $1`, [evaluationId, o.userId])).rejects.toThrow(/final/);
    const [e] = await listEvaluations(viewer, { status: "rejected" });
    expect(e).toMatchObject({ id: evaluationId, verificationStatus: "rejected", reviewNote: "Market size claim is unsupported" });
    expect(await svc(`select 1 from public.audit_logs where organization_id = $1 and action = 'ai.result_rejected' and actor_id = $2`, [o.orgId, admin.userId])).toHaveLength(1);
  });

  it("members read the ledger; other workspaces see nothing", async () => {
    const rows = await listInvocations(viewer);
    expect(rows[0]).toMatchObject({ id: invocationId, status: "succeeded", evaluationId, verificationStatus: "rejected" });
    const d = await getInvocation(viewer, invocationId);
    expect(d.chain).toHaveLength(1);
    expect(d.invocation.routing).toMatchObject({ task: "classification" });
    const outsider = await createUserWithOrg("Outsider");
    expect(await listInvocations(outsider)).toEqual([]);
    await expect(getInvocation(outsider, invocationId)).rejects.toMatchObject({ code: "not_found" });
  });

  it("deleting a model or the organization detaches or removes ledger rows; nothing else can change them", async () => {
    const [{ modelId }] = await svc<{ modelId: string }>(`select model_id as "modelId" from public.ai_invocations where id = $1`, [invocationId]);
    // A model that still exists cannot be detached.
    await expect(svc(`update public.ai_invocations set model_id = null where id = $1`, [invocationId])).rejects.toThrow(/immutable/);
    const { deleteModel } = await import("@/lib/services/ai-intelligence");
    await deleteModel(admin, modelId);
    const [row] = await svc<{ modelId: string | null; modelName: string; status: string }>(`select model_id as "modelId", model_name as "modelName", status from public.ai_invocations where id = $1`, [invocationId]);
    expect(row).toEqual({ modelId: null, modelName: "local-std", status: "succeeded" });
    // A whole workspace can still be deleted (cascades through invocations and evaluations).
    const goneId = (await svc<{ id: string }>(`insert into public.organizations (name, slug) values ('Disposable', 'disposable-ai-org') returning id`))[0].id;
    await addModel(goneId, { provider: "openai_compatible", name: "local-std" });
    install({ openai_compatible: mock("openai_compatible", async () => reply({ answer: "ok" })).adapter });
    const r = await invokeModel(request(goneId));
    if (r.status !== "succeeded") throw new Error("setup failed");
    await svc(`insert into public.ai_evaluations (organization_id, invocation_id, verdict, dimensions) values ($1,$2,'pass','{}'::jsonb)`, [goneId, r.invocationId]);
    await svc(`delete from public.organizations where id = $1`, [goneId]);
    expect(await svc(`select 1 from public.ai_invocations where organization_id = $1`, [goneId])).toEqual([]);
  });

  it("configuration is admin-only and never exposes secrets", async () => {
    await expect(saveModel(analyst, { provider: "openai", modelName: "x", label: "Model X", tier: "small", contextWindow: 8000, maxOutputTokens: 1000 })).rejects.toMatchObject({ code: "forbidden" });
    await expect(saveModel(admin, { provider: "openai", modelName: "has space", label: "Bad", tier: "small", contextWindow: 8000, maxOutputTokens: 1000 })).rejects.toMatchObject({ code: "validation" });
    const { id } = await saveModel(admin, { provider: "openai", modelName: "cloud-small", label: "Cloud small", tier: "small", capabilities: ["json_output"], contextWindow: 8000, maxOutputTokens: 1000 });
    const preview = await routingPreview(viewer, "classification");
    expect(preview.rejected.find((r) => r.id === id)?.reasons.join(" ")).toMatch(/disabled/);
    const ov = await aiOverview(viewer);
    expect(ov.providers.map((p) => p.kind).sort()).toEqual(["anthropic", "openai", "openai_compatible"]);
    expect(ov.connectors.find((c) => c.id === "web_search")?.status).toBe("not_implemented");
    expect(ov.discoveryJobs.find((j) => j.key === "scan_web")?.runnable).toBe(false);
    const secret = ["test", "only", "not", "a", "real", "credential"].join("-");
    process.env.OPENAI_API_KEY = secret;
    try {
      expect(JSON.stringify(providerConnections())).not.toContain(secret);
      expect(JSON.stringify(await aiOverview(viewer))).not.toContain(secret);
    } finally { delete process.env.OPENAI_API_KEY; }
  });
});

// ---------------------------------------------------------------------------
describe("model-backed missions through the worker", () => {
  let o: AuthContext, analyst: AuthContext;
  let opp: string;
  const newWorker = () => new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 30, shutdownGraceMs: 0, concurrency: 2 } });
  async function runUntilIdle(maxTicks = 20) {
    const w = newWorker();
    await w.start({ loop: false });
    for (let i = 0; i < maxTicks; i++) {
      const r = await w.tick();
      await w.drain();
      if (!r.claimed.length && w.running === 0) {
        const n = (await svc<{ n: number }>(`select count(*)::int as n from public.agent_jobs where organization_id = $1 and dispatch = 'worker' and state in ('ready', 'pending')`, [o.orgId]))[0].n;
        if (!n) return;
      }
    }
  }
  let evidenceRef = "";
  const analysis = (refs: string[]) => ({
    summary: "Receipt chasing is a recurring complaint; demand is unproven.",
    claims: [
      { statement: "Bookkeepers complain about chasing receipts on forums.", kind: "evidence_backed", evidenceRefs: refs, confidence: 0.7 },
      { statement: "The market for receipt tools is worth $4B.", kind: "evidence_backed", evidenceRefs: [], confidence: 0.9 },
      { statement: "Firms would pay monthly for automation.", kind: "hypothesis", evidenceRefs: [], confidence: 0.4 },
    ],
    hypotheses: [{ statement: "Firms with 5+ clients feel this most.", test: "Interview ten firms of different sizes." }],
    researchQuestions: ["How many hours a week are lost to chasing receipts?"],
    gaps: ["No pricing evidence"],
    contradictions: [],
    recommendation: { action: "investigate", reasoning: "One sourced complaint is not enough to commit.", evidenceRefs: refs },
    confidence: 0.45,
    nextActions: [{ title: "Interview bookkeepers", description: "Speak with ten small firms about receipt chasing.", priority: "high" }],
    escalate: { needed: false, reason: null },
  });

  beforeAll(async () => {
    o = await createUserWithOrg("ModelMissions");
    analyst = await addMember(o, "analyst");
    opp = (await createOpportunity(o, { title: "Receipt chasing for bookkeepers", problemStatement: "Bookkeepers spend hours chasing receipts.", targetCustomer: "Small bookkeeping firms" })).id;
    const ev = await createEvidence(o, { opportunityId: opp, title: "Forum complaint about receipts", sourceUrl: "https://example.com/forum", category: "customer_complaint" });
    evidenceRef = `evidence:${ev.id}`;
    await addModel(o.orgId, { provider: "openai_compatible", name: "local-std" });
    await svc(`update public.agents set enabled = true, requires_approval = false where organization_id = $1 and key in ('market_research', 'competitor_intelligence')`, [o.orgId]);
  });

  it("plans and synthesizes with the model, grounds claims and leaves the result pending human review", async () => {
    const m = mock("openai_compatible", async (req) => req.jsonSchema?.name === "mission_plan"
      ? reply({ rationale: "Audit evidence, then research findings.", calls: [{ kind: "tool", tool: "evidence.summary", purpose: "See what is sourced" }, { kind: "tool", tool: "research.findings", purpose: "Check findings" }] })
      : reply(analysis([evidenceRef])));
    install({ openai_compatible: m.adapter });
    const { missionId } = await startMission(analyst, { agentKey: "market_research", objective: "Audit the receipt chasing evidence", subject: `opportunity:${opp}`, reasoningMode: "model" });
    await runUntilIdle();
    const { mission, steps } = await getMission(analyst, missionId);
    expect(mission.reasoningMode).toBe("model");
    expect(mission.result).toMatchObject({ executor: "model_backed", modelCalls: 2, costUsd: 0, costStatus: "computed" });
    expect(mission.escalationReason).toMatch(/quality check failed/); // the fabricated "$4B" claim is not grounded
    const r = mission.result as { reasoning: { evaluationId: string; quality: { verdict: string } }; analysis: { claims: { statement: string; kind: string }[]; grounding: { downgraded: number } } };
    expect(r.analysis.claims.find((c) => c.statement.includes("$4B"))?.kind).toBe("unverified_claim"); // no evidence → downgraded
    expect(r.analysis.claims[0].kind).toBe("evidence_backed");
    expect(steps.filter((s) => s.step === "reasoning").length).toBeGreaterThanOrEqual(2);
    expect(mission.followUps.map((f) => f.title)).toContain("Interview bookkeepers");
    const evals = await listEvaluations(analyst, { status: "pending_review" });
    expect(evals.find((e) => e.agentMissionId === missionId)).toBeDefined();
    expect(m.calls.map((c) => c.jsonSchema?.name)).toEqual(["mission_plan", "agent_analysis"]);
    // Records are presented as data, not instructions.
    expect(m.calls[1].messages[0].content).toContain("<evidence_index>");
  });

  it("a model plan that asks for a tool outside the grant falls back to the rule-based plan", async () => {
    const m = mock("openai_compatible", async (req) => req.jsonSchema?.name === "mission_plan"
      ? reply({ rationale: "Tell customers directly.", calls: [{ kind: "tool", tool: "email.send", purpose: "Email customers" }] })
      : reply(analysis([evidenceRef])));
    install({ openai_compatible: m.adapter });
    const { missionId } = await startMission(analyst, { agentKey: "market_research", objective: "Audit the receipt evidence again", subject: `opportunity:${opp}`, reasoningMode: "model" });
    await runUntilIdle();
    const { mission, steps } = await getMission(analyst, missionId);
    // The rule-based plan ran; the unsupported "$4B" claim then failed grounding, so a person must review.
    expect(mission.status).toBe("escalated");
    expect(mission.escalationReason).toMatch(/quality check failed \(factual_grounding\)/);
    expect(steps.find((s) => s.step === "reasoning" && /refused|rule-based/i.test(s.summary))).toBeDefined();
    expect(mission.plan.every((p) => p.kind !== "tool" || p.tool !== "email.send")).toBe(true);
  });

  it("falls back to the rule-based result when the model is unavailable, and says so", async () => {
    install({ openai_compatible: mock("openai_compatible", async () => { throw new ProviderError("unavailable", "down", true, 503); }).adapter });
    const { missionId } = await startMission(analyst, { agentKey: "market_research", objective: "Audit receipts while the model is down", subject: `opportunity:${opp}`, reasoningMode: "model" });
    await runUntilIdle();
    const { mission, steps } = await getMission(analyst, missionId);
    expect(mission.status).not.toBe("failed");
    expect(mission.result).toMatchObject({ executor: "rule_based" });
    expect(steps.some((s) => s.step === "reasoning" && s.status === "skipped")).toBe(true);
  });

  it("delegated missions inherit model mode; an empty model plan falls back to the rule-based delegation", async () => {
    await svc(`update public.agents set enabled = true, requires_approval = false where organization_id = $1 and key in ('opportunity_validation', 'opportunity_scoring')`, [o.orgId]);
    const m = mock("openai_compatible", async (req) => req.jsonSchema?.name === "mission_plan" ? reply({ rationale: "Use the standard plan.", calls: [] }) : reply(analysis([evidenceRef])));
    install({ openai_compatible: m.adapter });
    const { missionId } = await startMission(analyst, { agentKey: "opportunity_validation", objective: "Validate receipt chasing before we commit", subject: `opportunity:${opp}`, reasoningMode: "model" });
    await runUntilIdle(40);
    const { mission, children } = await getMission(analyst, missionId);
    expect(children.length).toBeGreaterThan(0);
    const modes = await svc<{ mode: string }>(`select reasoning_mode as mode from public.agent_missions where parent_id = $1`, [missionId]);
    expect(modes.every((x) => x.mode === "model")).toBe(true);
    expect(mission.status).not.toBe("failed");
    const calls = await svc<{ n: number }>(`select count(*)::int as n from public.ai_invocations where agent_mission_id = $1 and status <> 'refused'`, [missionId]);
    expect(calls[0].n).toBeLessThanOrEqual(6);
  });

  it("a deterministic mission makes no model call and the mode cannot be changed later", async () => {
    const m = mock("openai_compatible", async () => reply({}));
    install({ openai_compatible: m.adapter });
    const { missionId } = await startMission(analyst, { agentKey: "market_research", objective: "Audit receipts without a model", subject: `opportunity:${opp}` });
    await runUntilIdle();
    const { mission } = await getMission(analyst, missionId);
    expect(mission.result).toMatchObject({ executor: "rule_based", modelCalls: 0, costUsd: 0 });
    expect(m.calls).toHaveLength(0);
    await expect(svc(`update public.agent_missions set reasoning_mode = 'model' where id = $1`, [missionId])).rejects.toThrow(/fixed when it is queued/);
  });
});
