/**
 * AI execution pre-flight (pure, no I/O).
 *
 * Every live (model-calling) run — whether started in the UI or by the agent
 * runtime — must pass this check first. It answers: may this call happen, what
 * will it cost at most, and does a human need to approve it?
 *
 * Fail-closed: unknown pricing, a missing policy, or a missing provider
 * configuration all block. Dry runs never call a model and are not subject to it.
 */

export interface ExecutionPolicy {
  emergencyStop: boolean;
  emergencyStopReason: string | null;
  /** Monthly budget for PAID model usage. Default $0 = no paid calls. */
  paidMonthlyBudgetUsd: number;
  requireApprovalForPaidCalls: boolean;
  /** Paid calls estimated above this need approval (0 = every paid call). */
  approvalThresholdUsd: number;
  /** Live runs per UTC day, all agents combined. */
  dailyRunLimit: number;
  /** Max input + output tokens for one run. */
  maxTokensPerRun: number;
}

/** Applied when an organization has never saved a policy. */
export const DEFAULT_EXECUTION_POLICY: ExecutionPolicy = {
  emergencyStop: false,
  emergencyStopReason: null,
  paidMonthlyBudgetUsd: 0,
  requireApprovalForPaidCalls: true,
  approvalThresholdUsd: 0,
  dailyRunLimit: 20,
  maxTokensPerRun: 8000,
};

export interface PreflightAgent {
  name: string;
  enabled: boolean;
  implementationStatus: string;
  provider: string | null;
  model: string | null;
  maxOutputTokens: number | null;
  maxRunsPerDay: number | null;
  maxTokensPerRun: number | null;
  monthlyBudgetUsd: number | null;
  requiresApproval: boolean;
}

export interface Pricing {
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
}

export interface Limit {
  limitUsd: number;
  isHardLimit: boolean;
}

export interface PreflightInput {
  policy: ExecutionPolicy;
  agent: PreflightAgent;
  providerConfigured: boolean;
  /** Admin-entered price for provider+model; null = unknown. */
  pricing: Pricing | null;
  request: { inputTokens: number; maxOutputTokens?: number | null };
  usage: {
    orgLiveRunsToday: number;
    agentLiveRunsToday: number;
    paidAiSpendThisMonthUsd: number;
    agentSpendThisMonthUsd: number;
    providerSpendThisMonthUsd: number;
    orgSpendThisMonthUsd: number;
  };
  limits: { organization: Limit | null; provider: Limit | null; aiModelCategory: Limit | null };
  /** An approved approval request exists for this specific run. */
  approvedForRun: boolean;
}

export type PreflightDecision = "allowed" | "needs_approval" | "blocked";

export interface PreflightResult {
  decision: PreflightDecision;
  blockers: string[];
  estimate: { inputTokens: number; outputTokens: number; totalTokens: number; costUsd: number | null; isPaid: boolean };
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 1024;
const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

/** Worst-case cost: all requested input plus the full output allowance. */
export function estimateCostUsd(pricing: Pricing | null, inputTokens: number, outputTokens: number): number | null {
  if (!pricing) return null;
  const cost = (inputTokens / 1e6) * pricing.inputUsdPerMillion + (outputTokens / 1e6) * pricing.outputUsdPerMillion;
  return Math.round(cost * 1e6) / 1e6;
}

export function preflight(input: PreflightInput): PreflightResult {
  const { policy, agent, request, usage, limits } = input;
  const blockers: string[] = [];

  const inputTokens = Math.max(0, Math.floor(request.inputTokens));
  const outputTokens = Math.max(0, Math.floor(request.maxOutputTokens ?? agent.maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS));
  const totalTokens = inputTokens + outputTokens;
  const costUsd = estimateCostUsd(input.pricing, inputTokens, outputTokens);
  const isPaid = costUsd == null || costUsd > 0;
  const estimate = { inputTokens, outputTokens, totalTokens, costUsd, isPaid };

  // 1. Kill switch.
  if (policy.emergencyStop) blockers.push(`Emergency stop is engaged${policy.emergencyStopReason ? `: ${policy.emergencyStopReason}` : ""}.`);

  // 2. Agent readiness.
  if (agent.implementationStatus !== "implemented") blockers.push(`${agent.name} is not implemented.`);
  if (!agent.enabled) blockers.push(`${agent.name} is disabled.`);
  if (!agent.provider || !agent.model) blockers.push("No model provider/model configured for this agent.");
  else if (!input.providerConfigured) blockers.push(`Provider "${agent.provider}" has no credentials configured on the server.`);

  // 3. Volume caps.
  const tokenCap = Math.min(policy.maxTokensPerRun, agent.maxTokensPerRun ?? Infinity);
  if (totalTokens > tokenCap) blockers.push(`Requested ${totalTokens} tokens exceeds the per-run cap of ${tokenCap}.`);
  if (usage.orgLiveRunsToday >= policy.dailyRunLimit) blockers.push(`Daily live-run limit reached (${policy.dailyRunLimit}).`);
  if (agent.maxRunsPerDay != null && usage.agentLiveRunsToday >= agent.maxRunsPerDay) {
    blockers.push(`${agent.name} reached its daily run limit (${agent.maxRunsPerDay}).`);
  }

  // 4. Cost must be knowable.
  if (costUsd == null && agent.provider && agent.model) {
    blockers.push(`No price is configured for ${agent.provider}/${agent.model}; the cost cannot be estimated. Add it under Finance → Model pricing (enter 0 for free/local models).`);
  }

  // 5. Budgets (only matter for paid calls).
  if (costUsd != null && costUsd > 0) {
    const paidRemaining = policy.paidMonthlyBudgetUsd - usage.paidAiSpendThisMonthUsd;
    if (policy.paidMonthlyBudgetUsd <= 0) {
      blockers.push("Paid AI spending is not authorized (paid AI budget is $0). An owner must set a budget first.");
    } else if (costUsd > paidRemaining) {
      blockers.push(`Estimated ${usd(costUsd)} exceeds the remaining paid AI budget (${usd(Math.max(0, paidRemaining))}).`);
    }
    if (agent.monthlyBudgetUsd != null && usage.agentSpendThisMonthUsd + costUsd > agent.monthlyBudgetUsd) {
      blockers.push(`Would exceed ${agent.name}'s monthly budget (${usd(agent.monthlyBudgetUsd)}).`);
    }
    const hard = (l: Limit | null, spent: number, label: string) => {
      if (l?.isHardLimit && spent + costUsd > l.limitUsd) blockers.push(`Would exceed the hard ${label} limit (${usd(l.limitUsd)}).`);
    };
    hard(limits.organization, usage.orgSpendThisMonthUsd, "organization monthly");
    hard(limits.provider, usage.providerSpendThisMonthUsd, `${agent.provider} monthly`);
    hard(limits.aiModelCategory, usage.paidAiSpendThisMonthUsd, "AI model monthly");
  }

  if (blockers.length) return { decision: "blocked", blockers, estimate };

  // 6. Human approval.
  const overThreshold = costUsd != null && costUsd > 0 && policy.requireApprovalForPaidCalls && costUsd > policy.approvalThresholdUsd;
  if ((overThreshold || agent.requiresApproval) && !input.approvedForRun) {
    return {
      decision: "needs_approval",
      blockers: [overThreshold ? `Paid call estimated at ${usd(costUsd!)} requires human approval.` : `${agent.name} requires approval for every live run.`],
      estimate,
    };
  }
  return { decision: "allowed", blockers: [], estimate };
}
