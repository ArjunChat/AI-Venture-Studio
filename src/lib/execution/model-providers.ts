/**
 * Model provider architecture for legacy live-model agent_jobs (NOT ACTIVATED).
 *
 * Stage B note: model calls now go only through the AI gateway
 * (src/lib/services/ai-gateway.ts) and its provider adapters (src/lib/ai).
 * This empty registry deliberately stays empty so the older agent_jobs
 * "live" path keeps refusing; it is not a second way to reach a model.
 *
 * Future paid model providers plug in here. In this phase the registry is
 * empty and cannot be populated at run time: every live-model job is refused
 * by enforcement ("no model provider is configured") and by the database
 * trigger on agent_jobs, and the organization's paid budget stays $0.
 *
 * Activating a provider later requires, in order: an owner-approved budget
 * above $0, a registered provider below, credentials held server-side only,
 * cost estimation before the call and actual cost recorded after it
 * (job_attempts.cost_status 'estimated' -> 'actual'; 'unknown' when the
 * provider does not report it — never $0 by assumption).
 */
export interface ModelUsage { tokensIn: number | null; tokensOut: number | null; costUsd: number | null; costStatus: "estimated" | "actual" | "unknown" }

export interface ModelProvider {
  readonly name: string;
  readonly models: readonly string[];
  /** Upper-bound estimate before the call; null when it cannot be estimated (then the call needs approval). */
  estimateCostUsd(model: string, maxTokens: number): number | null;
  invoke(input: { model: string; prompt: string; maxTokens: number; signal?: AbortSignal }): Promise<{ text: string; usage: ModelUsage }>;
}

const REGISTRY: readonly ModelProvider[] = Object.freeze([]);

export function registeredModelProviders(): readonly ModelProvider[] {
  return REGISTRY;
}

/** Whether any live model provider is configured. Always false in this phase. */
export function liveProviderConfigured(): boolean {
  return REGISTRY.length > 0 && false;
}
