/**
 * AI usage limits (pure): calls, tokens and USD per organization, venture,
 * agent or mission, per day, month or in total. Checked on every attempt,
 * counting reserved (in-flight) calls at their worst-case estimate, so
 * concurrent calls and retries cannot slip past a limit.
 */
export type LimitScope = "organization" | "venture" | "agent" | "mission";
export type LimitPeriod = "daily" | "monthly" | "total";

export interface UsageLimit { scope: LimitScope; scopeId: string | null; period: LimitPeriod; maxCalls: number | null; maxTokens: number | null; maxCostUsd: number | null }
export interface UsageTotals { calls: number; tokens: number; costUsd: number }

/** Hard cap on model calls one mission may make, whatever the configured limits. */
export const MAX_MODEL_CALLS_PER_MISSION = 6;

export interface LimitCheck {
  limits: UsageLimit[];
  /** Usage per "scope:period" key, e.g. "agent:monthly". */
  usage: Record<string, UsageTotals>;
  request: { tokens: number; costUsd: number };
  ids: { venture: string | null; agent: string | null; mission: string | null };
  /** The mission's own budget (agent_missions.max_cost_usd) and what it has used. */
  mission: { maxCostUsd: number; usedCostUsd: number; calls: number } | null;
}

const usd = (n: number) => `$${n.toFixed(4)}`;

export function checkUsageLimits(c: LimitCheck): string[] {
  const out: string[] = [];
  for (const l of c.limits) {
    if (l.scope !== "organization" && l.scopeId !== c.ids[l.scope]) continue;
    const u = c.usage[`${l.scope}:${l.period}`] ?? { calls: 0, tokens: 0, costUsd: 0 };
    const where = `${l.scope}${l.period === "total" ? "" : ` ${l.period}`}`;
    if (l.maxCalls != null && u.calls + 1 > l.maxCalls) out.push(`The ${where} AI call limit (${l.maxCalls}) is reached.`);
    if (l.maxTokens != null && u.tokens + c.request.tokens > l.maxTokens) out.push(`Would exceed the ${where} AI token limit (${l.maxTokens}).`);
    if (l.maxCostUsd != null && u.costUsd + c.request.costUsd > l.maxCostUsd) out.push(`Would exceed the ${where} AI cost limit (${usd(l.maxCostUsd)}).`);
  }
  if (c.mission) {
    if (c.mission.calls + 1 > MAX_MODEL_CALLS_PER_MISSION) out.push(`A mission may make at most ${MAX_MODEL_CALLS_PER_MISSION} model calls.`);
    if (c.mission.usedCostUsd + c.request.costUsd > c.mission.maxCostUsd) out.push(`Would exceed the mission's AI budget (${usd(c.mission.maxCostUsd)}).`);
  }
  return out;
}
