import { describe, expect, it } from "vitest";
import { DEFAULT_EXECUTION_POLICY, estimateCostUsd, preflight, type PreflightInput } from "@/lib/domain/execution-policy";

const ready: PreflightInput = {
  policy: { ...DEFAULT_EXECUTION_POLICY, paidMonthlyBudgetUsd: 10 },
  agent: {
    name: "Market Research Agent", enabled: true, implementationStatus: "implemented", provider: "anthropic", model: "small-model",
    maxOutputTokens: 1000, maxRunsPerDay: null, maxTokensPerRun: null, monthlyBudgetUsd: null, requiresApproval: false,
  },
  providerConfigured: true,
  pricing: { inputUsdPerMillion: 1, outputUsdPerMillion: 5 },
  request: { inputTokens: 2000 },
  usage: { orgLiveRunsToday: 0, agentLiveRunsToday: 0, paidAiSpendThisMonthUsd: 0, agentSpendThisMonthUsd: 0, providerSpendThisMonthUsd: 0, orgSpendThisMonthUsd: 0 },
  limits: { organization: null, provider: null, aiModelCategory: null },
  approvedForRun: true,
};
const run = (over: (i: PreflightInput) => void) => {
  const i = structuredClone(ready);
  over(i);
  return preflight(i);
};

describe("estimateCostUsd", () => {
  it("prices worst case and returns null when unpriced", () => {
    expect(estimateCostUsd({ inputUsdPerMillion: 1, outputUsdPerMillion: 5 }, 2000, 1000)).toBeCloseTo(0.007);
    expect(estimateCostUsd(null, 1, 1)).toBeNull();
  });
});

describe("preflight", () => {
  it("allows an approved, in-budget call and reports the estimate", () => {
    const r = preflight(ready);
    expect(r.decision).toBe("allowed");
    expect(r.estimate).toMatchObject({ inputTokens: 2000, outputTokens: 1000, totalTokens: 3000, isPaid: true });
    expect(r.estimate.costUsd).toBeCloseTo(0.007);
  });

  it("defaults are fail-closed: $0 paid budget blocks every paid call", () => {
    const r = run((i) => (i.policy = { ...DEFAULT_EXECUTION_POLICY }));
    expect(r.decision).toBe("blocked");
    expect(r.blockers.join()).toMatch(/not authorized \(paid AI budget is \$0\)/);
  });

  it("free/local models (price 0) are not blocked by the $0 budget", () => {
    const r = run((i) => { i.policy = { ...DEFAULT_EXECUTION_POLICY }; i.pricing = { inputUsdPerMillion: 0, outputUsdPerMillion: 0 }; });
    expect(r.decision).toBe("allowed");
    expect(r.estimate.isPaid).toBe(false);
  });

  it("emergency stop blocks everything, with the reason", () => {
    const r = run((i) => { i.policy.emergencyStop = true; i.policy.emergencyStopReason = "Runaway loop"; });
    expect(r.decision).toBe("blocked");
    expect(r.blockers[0]).toMatch(/Emergency stop.*Runaway loop/);
  });

  it("unknown pricing blocks (cost must be estimable)", () => {
    expect(run((i) => (i.pricing = null)).blockers.join()).toMatch(/cannot be estimated/);
  });

  it("enforces token caps from policy and agent", () => {
    expect(run((i) => (i.policy.maxTokensPerRun = 2500)).blockers.join()).toMatch(/per-run cap of 2500/);
    expect(run((i) => (i.agent.maxTokensPerRun = 1500)).blockers.join()).toMatch(/per-run cap of 1500/);
  });

  it("enforces daily run limits", () => {
    expect(run((i) => (i.usage.orgLiveRunsToday = 20)).blockers.join()).toMatch(/Daily live-run limit/);
    expect(run((i) => { i.agent.maxRunsPerDay = 2; i.usage.agentLiveRunsToday = 2; }).blockers.join()).toMatch(/daily run limit \(2\)/);
  });

  it("enforces paid, agent and hard limits", () => {
    expect(run((i) => (i.usage.paidAiSpendThisMonthUsd = 9.999)).blockers.join()).toMatch(/remaining paid AI budget/);
    expect(run((i) => { i.agent.monthlyBudgetUsd = 0.005; }).blockers.join()).toMatch(/monthly budget/);
    expect(run((i) => { i.limits.provider = { limitUsd: 1, isHardLimit: true }; i.usage.providerSpendThisMonthUsd = 0.999; }).blockers.join()).toMatch(/hard anthropic monthly limit/);
    // soft limits alert but do not block
    expect(run((i) => { i.limits.organization = { limitUsd: 1, isHardLimit: false }; i.usage.orgSpendThisMonthUsd = 5; }).decision).toBe("allowed");
  });

  it("paid calls need approval unless approved for this run", () => {
    const r = run((i) => (i.approvedForRun = false));
    expect(r.decision).toBe("needs_approval");
    expect(run((i) => { i.approvedForRun = false; i.policy.approvalThresholdUsd = 1; }).decision).toBe("allowed");
    expect(run((i) => { i.approvedForRun = false; i.policy.approvalThresholdUsd = 1; i.agent.requiresApproval = true; }).decision).toBe("needs_approval");
  });

  it("agent readiness problems block", () => {
    const r = run((i) => { i.agent.implementationStatus = "not_implemented"; i.agent.enabled = false; i.providerConfigured = false; });
    expect(r.blockers).toHaveLength(3);
  });
});
