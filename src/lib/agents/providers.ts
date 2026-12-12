import "server-only";
import { getEnv } from "@/lib/config/env";
import type { ModelProviderId } from "@/lib/domain/constants";

/**
 * Provider-independent model interface. Agents depend on this, never on a
 * vendor SDK directly, so models can be swapped per agent.
 *
 * PHASE 1 STATUS: configuration detection only. No agent is implemented yet,
 * so `complete` is intentionally not wired to any network call — VentureOS
 * never consumes paid API credits in Phase 1. The orchestration runtime
 * (LangGraph, Python) will implement real calls; see services/agent-runtime.
 */
export interface CompletionRequest {
  model: string;
  system?: string;
  messages: { role: "user" | "assistant"; content: string }[];
  temperature?: number;
  maxOutputTokens?: number;
}

export interface CompletionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  provider: ModelProviderId;
  model: string;
}

export interface ModelProvider {
  readonly id: ModelProviderId;
  readonly label: string;
  /** True when credentials are present in the server environment (values never exposed). */
  isConfigured(): boolean;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}

class UnwiredProvider implements ModelProvider {
  constructor(
    readonly id: ModelProviderId,
    readonly label: string,
    private readonly configured: () => boolean,
  ) {}
  isConfigured() {
    return this.configured();
  }
  async complete(): Promise<CompletionResult> {
    throw new Error(`${this.label} completions are not wired in Phase 1. Implement in the agent runtime (see ROADMAP.md).`);
  }
}

export function getProviders(): Record<ModelProviderId, ModelProvider> {
  const env = getEnv();
  return {
    openai: new UnwiredProvider("openai", "OpenAI", () => !!env.OPENAI_API_KEY),
    anthropic: new UnwiredProvider("anthropic", "Anthropic", () => !!env.ANTHROPIC_API_KEY),
    openai_compatible: new UnwiredProvider("openai_compatible", "OpenAI-compatible", () => !!(env.OPENAI_COMPATIBLE_BASE_URL && env.OPENAI_COMPATIBLE_API_KEY)),
  };
}

export function providerStatus() {
  const p = getProviders();
  return (Object.keys(p) as ModelProviderId[]).map((id) => ({ id, label: p[id].label, configured: p[id].isConfigured() }));
}
