/**
 * Provider-independent model contract (pure types, no I/O).
 *
 * Layers, each in its own module:
 *   configuration  ai_models catalog (database, admin-managed) + server env keys
 *   routing        router.ts — picks primary + fallbacks for a task
 *   execution      adapters/* — one HTTP call, normalized response
 *   validation     validate.ts / grounding.ts / quality.ts
 *   accounting     services/ai-gateway.ts — pre-flight, reservation, ledger
 *
 * The agent runtime depends only on these types — never on a vendor SDK.
 * Model names are data (the catalog), never constants in code.
 */

export const PROVIDER_KINDS = ["openai", "anthropic", "openai_compatible"] as const;
export const MODEL_TIERS = ["small", "standard", "large"] as const;
export const MODEL_CAPABILITIES = ["json_output", "tools", "streaming", "long_context", "reasoning"] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];
export type ModelTier = (typeof MODEL_TIERS)[number];
export type ModelCapability = (typeof MODEL_CAPABILITIES)[number];
export type LatencyClass = "fast" | "standard" | "slow";

/** One catalog entry (ai_models row) joined with its admin-entered price. */
export interface CatalogModel {
  id: string;
  provider: ProviderKind;
  modelName: string;
  label: string;
  tier: ModelTier;
  capabilities: ModelCapability[];
  contextWindow: number;
  maxOutputTokens: number;
  latency: LatencyClass;
  isLocal: boolean;
  enabled: boolean;
  /** USD per million tokens; null = unknown (fail-closed: the call is blocked). */
  pricing: { inputUsdPerMillion: number; outputUsdPerMillion: number } | null;
}

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema for the arguments. */
  parameters: Record<string, unknown>;
}

export interface ModelMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ModelRequest {
  model: string;
  system: string;
  messages: ModelMessage[];
  maxOutputTokens: number;
  /** When set, the response must be a JSON object matching this schema. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  tools?: ToolDefinition[];
  temperature?: number;
}

export interface ToolCallRequest {
  id: string;
  name: string;
  /** Parsed arguments; adapters never execute tools. */
  arguments: Record<string, unknown>;
}

export interface ModelUsage {
  inputTokens: number | null;
  outputTokens: number | null;
  /** Provider-reported billed amount; null unless the provider states it. Never assumed 0. */
  reportedCostUsd: number | null;
}

export type FinishReason = "stop" | "length" | "tool_calls" | "refusal" | "content_filter" | "other";

export interface ModelResponse {
  text: string;
  toolCalls: ToolCallRequest[];
  finishReason: FinishReason;
  usage: ModelUsage;
  /** Model the provider says served the request (may differ from the one asked). */
  servedModel: string | null;
}

export type ProviderErrorKind = "timeout" | "rate_limited" | "unavailable" | "auth" | "bad_request" | "invalid_response" | "aborted";

/** Normalized provider failure. `retryable` decides whether the gateway may try again (a new, separately budgeted invocation). */
export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind, message: string, readonly retryable: boolean, readonly status: number | null = null) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface ProviderAdapter {
  readonly kind: ProviderKind;
  /** Credentials present server-side (values are never exposed). */
  isConfigured(): boolean;
  /** One call; the signal enforces the timeout. Never retries on its own. */
  complete(req: ModelRequest, signal: AbortSignal): Promise<ModelResponse>;
}

/** Task types the router knows how to place. */
export const TASK_TYPES = ["classification", "extraction", "planning", "synthesis", "strategy", "quality_review"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

/** How a result was produced — shown on every execution in the UI. */
export const EXECUTION_TYPES = ["deterministic", "model_backed", "externally_researched", "simulated", "human_reviewed"] as const;
export type ExecutionType = (typeof EXECUTION_TYPES)[number];
