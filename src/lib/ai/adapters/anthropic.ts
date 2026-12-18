import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { ProviderError, type FinishReason, type ModelRequest, type ModelResponse, type ProviderAdapter, type ToolCallRequest } from "../types";
import { httpError } from "./openai-compatible";

/**
 * Anthropic Messages API adapter (official SDK). The SDK's own retries are
 * turned off (maxRetries: 0): every retry must pass the gateway's pre-flight
 * and be booked as its own invocation, so budgets cannot be bypassed.
 *
 * Structured output uses output_config.format (json_schema); tools are
 * offered with tool_choice auto (forced tool choice is rejected by current
 * models). No assistant prefill and no sampling parameters are sent.
 */
export interface AnthropicConfig {
  apiKey: string | null;
  baseUrl?: string;
  fetch?: typeof fetch;
}

const STOP: Record<string, FinishReason> = { end_turn: "stop", stop_sequence: "stop", max_tokens: "length", tool_use: "tool_calls", refusal: "refusal" };

export class AnthropicAdapter implements ProviderAdapter {
  readonly kind = "anthropic" as const;
  private client: Anthropic | null = null;
  constructor(private readonly cfg: AnthropicConfig) {}

  isConfigured() {
    return !!this.cfg.apiKey;
  }

  private sdk(): Anthropic {
    this.client ??= new Anthropic({ apiKey: this.cfg.apiKey!, baseURL: this.cfg.baseUrl, maxRetries: 0, fetch: this.cfg.fetch });
    return this.client;
  }

  async complete(req: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    if (!this.isConfigured()) throw new ProviderError("auth", "anthropic is not configured on the server", false);
    const params: Anthropic.MessageCreateParamsNonStreaming = {
      model: req.model,
      max_tokens: req.maxOutputTokens,
      system: req.system,
      messages: req.messages.map((m) => ({ role: m.role, content: m.content })),
    };
    if (req.jsonSchema) params.output_config = { format: { type: "json_schema", schema: req.jsonSchema.schema } };
    if (req.tools?.length) {
      params.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: { type: "object" as const, ...t.parameters } }));
      params.tool_choice = { type: "auto" };
    }

    let msg: Anthropic.Message;
    try {
      msg = await this.sdk().messages.create(params, { signal });
    } catch (e) {
      throw normalize(e, signal);
    }
    if (!msg || !Array.isArray(msg.content)) throw new ProviderError("invalid_response", "The provider returned no content", false);
    let text = "";
    const toolCalls: ToolCallRequest[] = [];
    for (const block of msg.content) {
      if (block.type === "text") text += block.text;
      else if (block.type === "tool_use") {
        if (!block.input || typeof block.input !== "object" || Array.isArray(block.input)) throw new ProviderError("invalid_response", `Tool call ${block.name} has arguments that are not an object`, false);
        toolCalls.push({ id: block.id, name: block.name, arguments: block.input as Record<string, unknown> });
      }
    }
    return {
      text,
      toolCalls,
      finishReason: STOP[msg.stop_reason ?? ""] ?? "other",
      usage: { inputTokens: msg.usage?.input_tokens ?? null, outputTokens: msg.usage?.output_tokens ?? null, reportedCostUsd: null },
      servedModel: msg.model ?? null,
    };
  }
}

function normalize(e: unknown, signal: AbortSignal): ProviderError {
  if (e instanceof ProviderError) return e;
  if (e instanceof Anthropic.APIUserAbortError || signal.aborted) {
    return signal.reason === "timeout" ? new ProviderError("timeout", "The provider did not answer in time", true) : new ProviderError("aborted", "Request aborted", false);
  }
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new ProviderError("timeout", "The provider did not answer in time", true);
  if (e instanceof Anthropic.APIConnectionError) return new ProviderError("unavailable", "Could not reach anthropic", true);
  if (e instanceof Anthropic.APIError && typeof e.status === "number") return httpError("anthropic", e.status);
  return new ProviderError("invalid_response", "The provider returned a response that could not be read", false);
}
