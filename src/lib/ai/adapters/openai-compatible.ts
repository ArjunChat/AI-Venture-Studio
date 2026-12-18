import "server-only";
import { ProviderError, type FinishReason, type ModelRequest, type ModelResponse, type ProviderAdapter, type ProviderKind, type ToolCallRequest } from "../types";

/**
 * Chat-completions adapter for OpenAI and OpenAI-compatible endpoints (local
 * servers, gateways). Plain HTTPS so no vendor SDK is needed; credentials are
 * passed in by the server-side registry and never logged.
 *
 * It makes exactly one request. Retries, fallbacks and budgets belong to the
 * gateway, which books every attempt as a separate invocation.
 */
export interface OpenAiCompatibleConfig {
  kind: Extract<ProviderKind, "openai" | "openai_compatible">;
  baseUrl: string;
  apiKey: string | null;
  fetch?: typeof fetch;
}

const FINISH: Record<string, FinishReason> = { stop: "stop", length: "length", tool_calls: "tool_calls", function_call: "tool_calls", content_filter: "content_filter" };

export class OpenAiCompatibleAdapter implements ProviderAdapter {
  readonly kind: OpenAiCompatibleConfig["kind"];
  constructor(private readonly cfg: OpenAiCompatibleConfig) {
    this.kind = cfg.kind;
  }

  isConfigured() {
    return !!this.cfg.baseUrl && (this.cfg.kind === "openai_compatible" || !!this.cfg.apiKey);
  }

  async complete(req: ModelRequest, signal: AbortSignal): Promise<ModelResponse> {
    if (!this.isConfigured()) throw new ProviderError("auth", `${this.kind} is not configured on the server`, false);
    const body: Record<string, unknown> = {
      model: req.model,
      messages: [{ role: "system", content: req.system }, ...req.messages],
      [this.kind === "openai" ? "max_completion_tokens" : "max_tokens"]: req.maxOutputTokens,
    };
    if (req.temperature != null) body.temperature = req.temperature;
    if (req.jsonSchema) body.response_format = { type: "json_schema", json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema } };
    if (req.tools?.length) body.tools = req.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));

    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.cfg.apiKey) headers.authorization = `Bearer ${this.cfg.apiKey}`;
    let res: Response;
    try {
      res = await (this.cfg.fetch ?? fetch)(`${this.cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, { method: "POST", headers, body: JSON.stringify(body), signal });
    } catch (e) {
      if (signal.aborted) throw new ProviderError(signal.reason === "timeout" ? "timeout" : "aborted", signal.reason === "timeout" ? "The provider did not answer in time" : "Request aborted", signal.reason === "timeout");
      throw new ProviderError("unavailable", `Could not reach ${this.kind}: ${(e as Error).message}`.slice(0, 300), true);
    }
    if (!res.ok) throw httpError(this.kind, res.status);

    let json: OpenAiResponse;
    try {
      json = (await res.json()) as OpenAiResponse;
    } catch {
      throw new ProviderError("invalid_response", "The provider returned a response that is not JSON", false, res.status);
    }
    const choice = json?.choices?.[0];
    if (!choice?.message) throw new ProviderError("invalid_response", "The provider returned no choices", false, res.status);
    const toolCalls: ToolCallRequest[] = [];
    for (const c of choice.message.tool_calls ?? []) {
      let args: unknown;
      try {
        args = JSON.parse(c.function?.arguments ?? "{}");
      } catch {
        throw new ProviderError("invalid_response", `Tool call ${c.function?.name ?? "?"} has arguments that are not JSON`, false, res.status);
      }
      if (!args || typeof args !== "object" || Array.isArray(args)) throw new ProviderError("invalid_response", "Tool call arguments are not an object", false, res.status);
      toolCalls.push({ id: String(c.id ?? `call_${toolCalls.length}`), name: String(c.function?.name ?? ""), arguments: args as Record<string, unknown> });
    }
    const refusal = typeof choice.message.refusal === "string" && choice.message.refusal.length > 0;
    return {
      text: typeof choice.message.content === "string" ? choice.message.content : "",
      toolCalls,
      finishReason: refusal ? "refusal" : FINISH[choice.finish_reason ?? ""] ?? "other",
      usage: {
        inputTokens: num(json.usage?.prompt_tokens),
        outputTokens: num(json.usage?.completion_tokens),
        // Some gateways report the billed amount; otherwise it stays unknown.
        reportedCostUsd: num(json.usage?.cost),
      },
      servedModel: typeof json.model === "string" ? json.model : null,
    };
  }
}

interface OpenAiResponse {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: unknown; refusal?: unknown; tool_calls?: { id?: string; function?: { name?: string; arguments?: string } }[] } }[];
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown; cost?: unknown };
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

export function httpError(kind: string, status: number): ProviderError {
  if (status === 429) return new ProviderError("rate_limited", `${kind} rate limit reached (429)`, true, status);
  if (status === 401 || status === 403) return new ProviderError("auth", `${kind} rejected the credentials (${status})`, false, status);
  if (status === 408) return new ProviderError("timeout", `${kind} timed out (408)`, true, status);
  if (status >= 500) return new ProviderError("unavailable", `${kind} is unavailable (${status})`, true, status);
  return new ProviderError("bad_request", `${kind} rejected the request (${status})`, false, status);
}
