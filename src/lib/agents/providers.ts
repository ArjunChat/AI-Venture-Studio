import "server-only";
import { providerAdapters } from "@/lib/ai/providers";
import type { ModelProviderId } from "@/lib/domain/constants";

/**
 * Provider-independent model interface. Agents depend on this, never on a
 * vendor SDK directly, so models can be swapped per agent.
 *
 * Legacy surface kept for the agent pages and pre-flight. Model calls go
 * through the AI gateway (src/lib/services/ai-gateway), which runs the
 * pre-flight, reserves budget and records every invocation; `complete` here
 * stays unwired so nothing can bypass it. Configuration status comes from the
 * provider registry (src/lib/ai/providers).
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
    throw new Error(`${this.label} completions are not wired here: use the AI gateway, which enforces pre-flight and budgets.`);
  }
}

export function getProviders(): Record<ModelProviderId, ModelProvider> {
  const a = providerAdapters();
  return {
    openai: new UnwiredProvider("openai", "OpenAI", () => a.openai.isConfigured()),
    anthropic: new UnwiredProvider("anthropic", "Anthropic", () => a.anthropic.isConfigured()),
    openai_compatible: new UnwiredProvider("openai_compatible", "OpenAI-compatible", () => a.openai_compatible.isConfigured()),
  };
}

export function providerStatus() {
  const p = getProviders();
  return (Object.keys(p) as ModelProviderId[]).map((id) => ({ id, label: p[id].label, configured: p[id].isConfigured() }));
}
