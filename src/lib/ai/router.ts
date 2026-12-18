/**
 * Model router (pure).
 *
 * Places a task on the catalog: filters models that cannot do it (disabled,
 * provider not configured, missing capability, context too small, price
 * unknown, provider failing), then ranks the rest. Simple classification and
 * extraction prefer small, cheap models; synthesis and strategy need capable
 * ones. Every decision carries its reasons so the UI can show them.
 *
 * Model names never appear here — they come from the admin-managed catalog.
 */
import { estimateCostUsd } from "@/lib/domain/execution-policy";
import type { CatalogModel, LatencyClass, ModelCapability, ModelTier, ProviderKind, TaskType } from "./types";

export interface TaskProfile { minTier: ModelTier; preferTier: ModelTier; capabilities: ModelCapability[]; why: string }

export const TASK_PROFILES: Record<TaskType, TaskProfile> = {
  classification: { minTier: "small", preferTier: "small", capabilities: ["json_output"], why: "Simple labelling: the cheapest capable model is enough." },
  extraction: { minTier: "small", preferTier: "small", capabilities: ["json_output"], why: "Pulling fields from given text: a small model is enough." },
  planning: { minTier: "standard", preferTier: "standard", capabilities: ["json_output"], why: "Choosing tools and delegations needs reliable instruction following." },
  synthesis: { minTier: "standard", preferTier: "large", capabilities: ["json_output"], why: "Weighing evidence and contradictions benefits from a capable model." },
  strategy: { minTier: "large", preferTier: "large", capabilities: ["json_output", "reasoning"], why: "Strategic recommendations need the most capable model available." },
  quality_review: { minTier: "standard", preferTier: "standard", capabilities: ["json_output"], why: "Reviewing another result needs a dependable model." },
};

const TIER_RANK: Record<ModelTier, number> = { small: 0, standard: 1, large: 2 };
const LATENCY_RANK: Record<LatencyClass, number> = { fast: 0, standard: 1, slow: 2 };

export interface RouteRequest {
  task: TaskType;
  requiredCapabilities?: ModelCapability[];
  estimatedInputTokens: number;
  maxOutputTokens: number;
  maxLatency?: LatencyClass;
  /** From an organization routing rule. */
  preferredModelId?: string | null;
  fallbackModelIds?: string[];
}

export interface ProviderHealth {
  kind: ProviderKind;
  configured: boolean;
  /** Failed invocations in the recent window (timeouts, 5xx, rate limits). */
  recentFailures: number;
  recentSuccesses: number;
}

/** A provider with this many recent failures and no success is skipped (circuit open). */
export const CIRCUIT_FAILURES = 3;

export interface RouteCandidate { model: CatalogModel; estimatedCostUsd: number; score: number; reasons: string[] }
export interface RouteRejection { model: CatalogModel; reasons: string[] }
export interface RouteDecision { task: TaskType; profile: TaskProfile; candidates: RouteCandidate[]; rejected: RouteRejection[] }

export function circuitOpen(h: ProviderHealth | undefined) {
  return !!h && h.recentFailures >= CIRCUIT_FAILURES && h.recentSuccesses === 0;
}

export function routeModel(models: CatalogModel[], req: RouteRequest, health: ProviderHealth[]): RouteDecision {
  const profile = TASK_PROFILES[req.task];
  const needed = [...new Set([...profile.capabilities, ...(req.requiredCapabilities ?? [])])];
  const candidates: RouteCandidate[] = [];
  const rejected: RouteRejection[] = [];

  for (const model of models) {
    const h = health.find((x) => x.kind === model.provider);
    const no: string[] = [];
    if (!model.enabled) no.push("disabled in the catalog");
    if (!h?.configured) no.push(`provider ${model.provider} has no server credentials`);
    if (circuitOpen(h)) no.push(`provider ${model.provider} failed ${h!.recentFailures} times recently (circuit open)`);
    const missing = needed.filter((c) => !model.capabilities.includes(c));
    if (missing.length) no.push(`lacks ${missing.join(", ")}`);
    if (TIER_RANK[model.tier] < TIER_RANK[profile.minTier]) no.push(`${model.tier} tier is below the ${profile.minTier} tier this task needs`);
    if (req.estimatedInputTokens + req.maxOutputTokens > model.contextWindow) no.push(`context window ${model.contextWindow} is too small`);
    if (req.maxOutputTokens > model.maxOutputTokens) no.push(`output limit ${model.maxOutputTokens} is below ${req.maxOutputTokens}`);
    if (req.maxLatency && LATENCY_RANK[model.latency] > LATENCY_RANK[req.maxLatency]) no.push(`${model.latency} latency exceeds ${req.maxLatency}`);
    const cost = estimateCostUsd(model.pricing, req.estimatedInputTokens, req.maxOutputTokens);
    if (cost == null) no.push("price unknown (calls with unknown cost are blocked)");
    if (no.length) {
      rejected.push({ model, reasons: no });
      continue;
    }

    const reasons: string[] = [];
    let score = 100;
    const tierGap = TIER_RANK[model.tier] - TIER_RANK[profile.preferTier];
    if (tierGap > 0) { score -= 15 * tierGap; reasons.push(`more capable than needed (${model.tier})`); }
    else if (tierGap < 0) { score -= 25 * -tierGap; reasons.push(`below the preferred ${profile.preferTier} tier`); }
    else reasons.push(`${model.tier} tier fits ${req.task}`);
    // Cost: free beats paid; among paid, cheaper wins (log-scaled so tiny differences don't dominate).
    if (cost == null) continue;
    if (cost === 0) { score += 10; reasons.push(model.isLocal ? "local model at $0" : "priced at $0"); }
    else { score -= Math.min(30, Math.log10(1 + cost * 1000) * 10); reasons.push(`estimated $${cost!.toFixed(4)} worst case`); }
    score -= LATENCY_RANK[model.latency] * 3;
    if (h && h.recentFailures > 0) { score -= h.recentFailures * 5; reasons.push(`${h.recentFailures} recent provider failure(s)`); }
    candidates.push({ model, estimatedCostUsd: cost!, score: Math.round(score * 100) / 100, reasons });
  }

  // Organization rules come first, in their order; then the ranking.
  const pinned = [req.preferredModelId, ...(req.fallbackModelIds ?? [])].filter((x): x is string => !!x);
  const rank = (c: RouteCandidate) => { const i = pinned.indexOf(c.model.id); return i === -1 ? Infinity : i; };
  candidates.sort((a, b) => rank(a) - rank(b) || b.score - a.score || a.estimatedCostUsd - b.estimatedCostUsd || a.model.id.localeCompare(b.model.id));
  for (const c of candidates) if (rank(c) !== Infinity) c.reasons.unshift(rank(c) === 0 && c.model.id === req.preferredModelId ? "preferred by routing rule" : "fallback in routing rule");
  return { task: req.task, profile, candidates, rejected };
}
