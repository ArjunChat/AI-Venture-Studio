/**
 * AI spending controls: $0 paid budget by default, owner-only loosening
 * (service AND database trigger), emergency stop, pre-flight decisions and
 * the approval request created for paid runs.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { resetEnvCache } from "@/lib/config/env";
import { getExecutionPolicy, preflightAgentRun, saveExecutionPolicy, setEmergencyStop } from "@/lib/services/ai-controls";
import { startAgentRun } from "@/lib/services/agents";
import { saveModelPricing } from "@/lib/services/finance";
import { decideApproval } from "@/lib/services/approvals";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let admin: AuthContext;
let analyst: AuthContext;
let agentId: string;
const prevKey = process.env.OPENAI_API_KEY;

const policy = (o: Partial<Record<string, unknown>> = {}) => ({
  paidMonthlyBudgetUsd: 0, requireApprovalForPaidCalls: "on", approvalThresholdUsd: 0, dailyRunLimit: 20, maxTokensPerRun: 8000, ...o,
});

beforeAll(async () => {
  // A placeholder so the provider reads as "configured"; no model is ever called.
  process.env.OPENAI_API_KEY = "placeholder-not-a-real-key";
  resetEnvCache();
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("AI Controls");
  admin = await addMember(owner, "admin");
  analyst = await addMember(owner, "analyst");
  // Simulate an implemented, configured agent (no implemented agents ship in Phase 1).
  agentId = await db.withService(async (tx) => (await tx.query<{ id: string }>(
    `update public.agents set implementation_status = 'implemented', enabled = true, provider = 'openai', model = 'test-model', max_output_tokens = 1000
      where organization_id = $1 and key = 'market_research' returning id`, [owner.orgId]))[0].id);
});

afterAll(() => {
  if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
  else process.env.OPENAI_API_KEY = prevKey;
  resetEnvCache();
});

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));

describe("AI execution policy", () => {
  it("defaults to a $0 paid budget with approval required", async () => {
    const p = await getExecutionPolicy(analyst);
    expect(p.isDefault).toBe(true);
    expect(p.paidMonthlyBudgetUsd).toBe(0);
    expect(p.requireApprovalForPaidCalls).toBe(true);
    expect(p.emergencyStop).toBe(false);
  });

  it("blocks unpriced models and paid calls while the budget is $0", async () => {
    let r = await preflightAgentRun(analyst, "market_research", { inputTokens: 1000 });
    expect(r.decision).toBe("blocked");
    expect(r.blockers.join(" ")).toMatch(/pricing/i);
    await saveModelPricing(owner, { provider: "openai", model: "test-model", inputUsdPerMillion: 1, outputUsdPerMillion: 2 });
    r = await preflightAgentRun(analyst, agentId, { inputTokens: 1000 });
    expect(r.decision).toBe("blocked");
    expect(r.blockers.join(" ")).toMatch(/\$0/);
    await expect(startAgentRun(analyst, agentId, { mode: "live" })).rejects.toThrow(/Live execution unavailable/);
    const audits = await db.withService((tx) => tx.query<{ n: number }>(
      `select count(*)::int as n from public.audit_logs where organization_id = $1 and action = 'ai.preflight_blocked'`, [owner.orgId]));
    expect(audits[0].n).toBeGreaterThanOrEqual(2);
  });

  it("only an owner can raise the budget (service)", async () => {
    await expect(saveExecutionPolicy(admin, policy({ paidMonthlyBudgetUsd: 5 }))).rejects.toThrow(/owner/i);
    await expect(saveExecutionPolicy(analyst, policy({ dailyRunLimit: 5 }))).rejects.toThrow();
    // Admins may tighten.
    await saveExecutionPolicy(admin, policy({ dailyRunLimit: 10 }));
    expect((await getExecutionPolicy(admin)).dailyRunLimit).toBe(10);
    await saveExecutionPolicy(owner, policy({ paidMonthlyBudgetUsd: 5, dailyRunLimit: 10 }));
    expect((await getExecutionPolicy(owner)).paidMonthlyBudgetUsd).toBe(5);
  });

  it("the database refuses loosening by a non-owner writing directly", async () => {
    await expect(asRaw(admin, `update public.ai_execution_policies set paid_monthly_budget_usd = 500 where organization_id = $1`, [owner.orgId]))
      .rejects.toThrow(/owner/i);
    await expect(asRaw(admin, `update public.ai_execution_policies set require_approval_for_paid_calls = false where organization_id = $1`, [owner.orgId]))
      .rejects.toThrow(/owner/i);
    await expect(asRaw(analyst, `update public.ai_execution_policies set daily_run_limit = 1 where organization_id = $1`, [owner.orgId]))
      .resolves.toHaveLength(0); // RLS: analysts cannot update at all (0 rows)
    expect((await getExecutionPolicy(owner)).dailyRunLimit).toBe(10);
  });

  it("paid runs within budget need human approval and create an approval request", async () => {
    const r = await startAgentRun(analyst, agentId, { mode: "live", instructions: "Size the market" });
    expect(r.status).toBe("awaiting_approval");
    const rows = await db.withService((tx) => tx.query<{ approval_type: string; status: string; requested_by: string; agent_run_id: string; run_status: string }>(
      `select a.approval_type, a.status, a.requested_by, a.agent_run_id, r.status as run_status
         from public.approvals a join public.agent_runs r on r.id = a.agent_run_id where a.id = $1`, [r.approvalId]));
    expect(rows[0]).toMatchObject({ approval_type: "external_spending", status: "pending", requested_by: analyst.userId, agent_run_id: r.id, run_status: "queued" });
    // Once approved, the pre-flight for that specific run is allowed.
    await decideApproval(owner, r.approvalId!, { decision: "approved", comment: "Approved for test" });
    const pf = await preflightAgentRun(analyst, agentId, { inputTokens: 500, runId: r.id });
    expect(pf.decision).toBe("allowed");
  });

  it("the emergency stop blocks everything; only an owner can release it", async () => {
    await setEmergencyStop(admin, { engaged: true, reason: "Unexpected spend" });
    const r = await preflightAgentRun(analyst, agentId, { inputTokens: 10 });
    expect(r.decision).toBe("blocked");
    expect(r.blockers[0]).toMatch(/emergency stop/i);
    await expect(setEmergencyStop(admin, { engaged: false })).rejects.toThrow(/owner/i);
    await expect(asRaw(admin, `update public.ai_execution_policies set emergency_stop = false where organization_id = $1`, [owner.orgId])).rejects.toThrow(/owner/i);
    await setEmergencyStop(owner, { engaged: "false" });
    expect((await getExecutionPolicy(owner)).emergencyStop).toBe(false);
    const actions = await db.withService((tx) => tx.query<{ action: string }>(
      `select action from public.audit_logs where organization_id = $1 and action like 'ai.emergency_stop%' order by created_at`, [owner.orgId]));
    expect(actions.map((a) => a.action)).toEqual(["ai.emergency_stop_engaged", "ai.emergency_stop_released"]);
  });

  it("enforces the organization daily run limit", async () => {
    await saveExecutionPolicy(owner, policy({ paidMonthlyBudgetUsd: 5, dailyRunLimit: 1 }));
    const r = await preflightAgentRun(analyst, agentId, { inputTokens: 10 });
    expect(r.decision).toBe("blocked");
    expect(r.blockers.join(" ")).toMatch(/daily/i);
  });
});

describe("local auth shim", () => {
  it("auth.uid() is NULL (not an error) in service context after a user transaction", async () => {
    await asRaw(analyst, "select 1");
    const rows = await db.withService((tx) => tx.query<{ uid: string | null }>("select auth.uid() as uid"));
    expect(rows[0].uid).toBeNull();
  });
});
