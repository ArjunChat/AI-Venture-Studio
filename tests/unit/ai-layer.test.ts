/**
 * AI layer (Stage B): provider adapters against mocked HTTP, structured-output
 * validation, tool-call checks, routing, grounding, quality assurance and
 * usage limits. No network, no real model, no key.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AnthropicAdapter } from "@/lib/ai/adapters/anthropic";
import { OpenAiCompatibleAdapter } from "@/lib/ai/adapters/openai-compatible";
import { groundClaims, type EvidenceItem } from "@/lib/ai/grounding";
import { missionExecutionType, researchExecutionType } from "@/lib/ai/labels";
import { checkUsageLimits, MAX_MODEL_CALLS_PER_MISSION } from "@/lib/ai/limits";
import { assessQuality } from "@/lib/ai/quality";
import { analysisSchema, planSchema, systemPrompt, synthesisPrompt, type Analysis } from "@/lib/ai/reasoning";
import { CIRCUIT_FAILURES, routeModel, type ProviderHealth } from "@/lib/ai/router";
import { ProviderError, type CatalogModel } from "@/lib/ai/types";
import { extractJson, jsonSchemaOf, validateJson, validateToolCalls } from "@/lib/ai/validate";

// Built at run time so no credential-shaped literal sits in the repository.
const KEY = ["test", "only", "not", "a", "real", "credential"].join("-");

type Call = { url: string; init: RequestInit & { headers?: Record<string, string> } };
function mockFetch(responses: (() => Response | Promise<Response>)[]) {
  const calls: Call[] = [];
  let i = 0;
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url instanceof Request ? url.url : url), init: (init ?? {}) as Call["init"] });
    const r = responses[Math.min(i++, responses.length - 1)];
    return r();
  }) as typeof fetch;
  return { f, calls };
}
const json = (body: unknown, status = 200) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const signal = () => new AbortController().signal;

const ANALYSIS: Analysis = {
  summary: "Freelancers lose time chasing receipts; evidence is thin.",
  claims: [{ statement: "Freelancers report losing receipts monthly", kind: "evidence_backed", evidenceRefs: ["evidence:11111111-1111-1111-1111-111111111111"], confidence: 0.7 }],
  hypotheses: [{ statement: "Freelancers would pay for automatic receipt capture", test: "Five-person landing-page test" }],
  researchQuestions: ["How often do receipts go missing?"],
  gaps: ["No verified willingness to pay"],
  contradictions: [],
  recommendation: { action: "investigate", reasoning: "Problem signal exists but willingness to pay for receipt chasing is unverified.", evidenceRefs: ["evidence:11111111-1111-1111-1111-111111111111"] },
  confidence: 0.5,
  nextActions: [{ title: "Interview five freelancers", description: "Ask about receipt loss.", priority: "high" }],
  escalate: { needed: false, reason: null },
};

describe("OpenAI-compatible adapter", () => {
  it("sends schema and tools, parses text, tool calls and usage; never sends the key anywhere but the auth header", async () => {
    const { f, calls } = mockFetch([json({
      model: "served-x", choices: [{ finish_reason: "tool_calls", message: { content: '{"a":1}', tool_calls: [{ id: "c1", function: { name: "lookup", arguments: '{"q":"x"}' } }] } }],
      usage: { prompt_tokens: 12, completion_tokens: 5 },
    })]);
    const a = new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "http://localhost:11434/v1/", apiKey: KEY, fetch: f });
    const r = await a.complete({ model: "m1", system: "sys", messages: [{ role: "user", content: "hi" }], maxOutputTokens: 100, jsonSchema: { name: "s", schema: { type: "object" } }, tools: [{ name: "lookup", description: "d", parameters: { type: "object" } }] }, signal());
    expect(calls[0].url).toBe("http://localhost:11434/v1/chat/completions");
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.response_format.type).toBe("json_schema");
    expect(body.max_tokens).toBe(100);
    expect(body.tools[0].function.name).toBe("lookup");
    expect(String(calls[0].init.body)).not.toContain(KEY);
    expect(calls[0].init.headers!.authorization).toBe(`Bearer ${KEY}`);
    expect(r).toMatchObject({ text: '{"a":1}', finishReason: "tool_calls", servedModel: "served-x", usage: { inputTokens: 12, outputTokens: 5, reportedCostUsd: null } });
    expect(r.toolCalls).toEqual([{ id: "c1", name: "lookup", arguments: { q: "x" } }]);
  });

  it("maps HTTP failures to retryable or final errors", async () => {
    for (const [status, kind, retryable] of [[429, "rate_limited", true], [503, "unavailable", true], [401, "auth", false], [400, "bad_request", false]] as const) {
      const a = new OpenAiCompatibleAdapter({ kind: "openai", baseUrl: "https://api.example.test/v1", apiKey: KEY, fetch: mockFetch([json({ error: "x" }, status)]).f });
      const e = await a.complete({ model: "m", system: "s", messages: [], maxOutputTokens: 10 }, signal()).catch((x) => x);
      expect(e).toBeInstanceOf(ProviderError);
      expect(e).toMatchObject({ kind, retryable });
      expect(String(e.message)).not.toContain(KEY);
    }
  });

  it("rejects invalid responses and tool arguments", async () => {
    const bad = new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "http://x.test", apiKey: null, fetch: mockFetch([() => new Response("not json", { status: 200 })]).f });
    await expect(bad.complete({ model: "m", system: "s", messages: [], maxOutputTokens: 10 }, signal())).rejects.toMatchObject({ kind: "invalid_response", retryable: false });
    const badArgs = new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "http://x.test", apiKey: null, fetch: mockFetch([json({ choices: [{ message: { content: "", tool_calls: [{ id: "1", function: { name: "t", arguments: "{oops" } }] } }] })]).f });
    await expect(badArgs.complete({ model: "m", system: "s", messages: [], maxOutputTokens: 10 }, signal())).rejects.toMatchObject({ kind: "invalid_response" });
  });

  it("times out through the abort signal", async () => {
    const slow = (async (_u: unknown, init?: RequestInit) => new Promise<Response>((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))))) as typeof fetch;
    const a = new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "http://x.test", apiKey: null, fetch: slow });
    const ac = new AbortController();
    setTimeout(() => ac.abort("timeout"), 10);
    await expect(a.complete({ model: "m", system: "s", messages: [], maxOutputTokens: 10 }, ac.signal)).rejects.toMatchObject({ kind: "timeout", retryable: true });
  });

  it("is not configured without a base URL (OpenAI also needs a key)", () => {
    expect(new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "", apiKey: null }).isConfigured()).toBe(false);
    expect(new OpenAiCompatibleAdapter({ kind: "openai_compatible", baseUrl: "http://localhost:1234/v1", apiKey: null }).isConfigured()).toBe(true);
    expect(new OpenAiCompatibleAdapter({ kind: "openai", baseUrl: "https://api.openai.com/v1", apiKey: null }).isConfigured()).toBe(false);
  });
});

describe("Anthropic adapter (official SDK, mocked transport)", () => {
  const msg = (over: Record<string, unknown> = {}) => ({
    id: "msg_1", type: "message", role: "assistant", model: "served-model", stop_reason: "end_turn", stop_sequence: null,
    content: [{ type: "text", text: '{"ok":true}' }], usage: { input_tokens: 20, output_tokens: 7 }, ...over,
  });

  it("uses output_config.format for JSON, tool_choice auto, no SDK retries, and parses usage", async () => {
    const { f, calls } = mockFetch([json(msg())]);
    const a = new AnthropicAdapter({ apiKey: KEY, baseUrl: "https://anthropic.example.test", fetch: f });
    const r = await a.complete({ model: "catalog-model", system: "sys", messages: [{ role: "user", content: "hi" }], maxOutputTokens: 200, jsonSchema: { name: "x", schema: { type: "object", properties: {} } }, tools: [{ name: "t", description: "d", parameters: { properties: {} } }] }, signal());
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.output_config.format.type).toBe("json_schema");
    expect(body.tool_choice).toEqual({ type: "auto" });
    expect(body.tools[0].input_schema.type).toBe("object");
    expect(body.temperature).toBeUndefined();
    expect(String(calls[0].init.body)).not.toContain(KEY);
    expect(r).toMatchObject({ text: '{"ok":true}', finishReason: "stop", usage: { inputTokens: 20, outputTokens: 7, reportedCostUsd: null }, servedModel: "served-model" });
  });

  it("maps tool_use and refusal stop reasons", async () => {
    const tool = new AnthropicAdapter({ apiKey: KEY, baseUrl: "https://anthropic.example.test", fetch: mockFetch([json(msg({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "tu1", name: "lookup", input: { q: 1 } }] }))]).f });
    expect((await tool.complete({ model: "m", system: "s", messages: [{ role: "user", content: "x" }], maxOutputTokens: 10 }, signal())).toolCalls).toEqual([{ id: "tu1", name: "lookup", arguments: { q: 1 } }]);
    const refusal = new AnthropicAdapter({ apiKey: KEY, baseUrl: "https://anthropic.example.test", fetch: mockFetch([json(msg({ stop_reason: "refusal", content: [] }))]).f });
    expect((await refusal.complete({ model: "m", system: "s", messages: [{ role: "user", content: "x" }], maxOutputTokens: 10 }, signal())).finishReason).toBe("refusal");
  });

  it("makes exactly one request on 429 / 529 (the gateway owns retries)", async () => {
    for (const status of [429, 529]) {
      const { f, calls } = mockFetch([json({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }, status)]);
      const a = new AnthropicAdapter({ apiKey: KEY, baseUrl: "https://anthropic.example.test", fetch: f });
      const e = await a.complete({ model: "m", system: "s", messages: [{ role: "user", content: "x" }], maxOutputTokens: 10 }, signal()).catch((x) => x);
      expect(calls).toHaveLength(1);
      expect(e).toMatchObject({ kind: status === 429 ? "rate_limited" : "unavailable", retryable: true });
    }
  });

  it("refuses to call without a key", async () => {
    const a = new AnthropicAdapter({ apiKey: null });
    expect(a.isConfigured()).toBe(false);
    await expect(a.complete({ model: "m", system: "s", messages: [], maxOutputTokens: 10 }, signal())).rejects.toMatchObject({ kind: "auth" });
  });
});

describe("structured output validation", () => {
  it("extracts JSON from fenced or wrapped text and validates against the schema", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a":2} done')).toEqual({ a: 2 });
    expect(() => extractJson("no json")).toThrow();
    const ok = validateJson(analysisSchema, JSON.stringify(ANALYSIS));
    expect(ok.ok).toBe(true);
    const bad = validateJson(analysisSchema, JSON.stringify({ ...ANALYSIS, confidence: 7, claims: [{ statement: "x", kind: "fact" }] }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.join(" ")).toMatch(/confidence|kind/);
  });

  it("produces a JSON schema for providers", () => {
    const s = jsonSchemaOf(planSchema);
    expect(s.type).toBe("object");
    expect(s.$schema).toBeUndefined();
  });

  it("only accepts tool calls that were offered, with valid arguments", () => {
    const offered = { lookup: z.object({ q: z.string() }) };
    const v = validateToolCalls([{ id: "1", name: "lookup", arguments: { q: "x" } }, { id: "2", name: "email.send", arguments: {} }, { id: "3", name: "lookup", arguments: { q: 1 } }], offered);
    expect(v.map((x) => x.ok)).toEqual([true, false, false]);
    expect(v[1].reason).toMatch(/not offered/);
  });
});

describe("model router", () => {
  const m = (id: string, over: Partial<CatalogModel> = {}): CatalogModel => ({
    id, provider: "openai_compatible", modelName: id, label: id, tier: "standard", capabilities: ["json_output"], contextWindow: 32000, maxOutputTokens: 4096,
    latency: "standard", isLocal: true, enabled: true, pricing: { inputUsdPerMillion: 0, outputUsdPerMillion: 0 }, ...over,
  });
  const healthy: ProviderHealth[] = [{ kind: "openai_compatible", configured: true, recentFailures: 0, recentSuccesses: 0 }, { kind: "anthropic", configured: true, recentFailures: 0, recentSuccesses: 0 }, { kind: "openai", configured: false, recentFailures: 0, recentSuccesses: 0 }];
  const req = { estimatedInputTokens: 1000, maxOutputTokens: 1000 };

  it("prefers small cheap models for classification and capable ones for synthesis", () => {
    const catalog = [m("small", { tier: "small" }), m("large", { tier: "large", provider: "anthropic", isLocal: false, pricing: { inputUsdPerMillion: 3, outputUsdPerMillion: 15 } }), m("std")];
    expect(routeModel(catalog, { task: "classification", ...req }, healthy).candidates[0].model.id).toBe("small");
    const syn = routeModel(catalog, { task: "synthesis", ...req }, healthy);
    expect(syn.candidates.map((c) => c.model.id)).not.toContain("small");
    expect(syn.rejected.find((r) => r.model.id === "small")!.reasons.join(" ")).toMatch(/below the standard tier/);
  });

  it("rejects disabled, unconfigured, unpriced, too-small and incapable models with reasons", () => {
    const d = routeModel([
      m("off", { enabled: false }), m("oa", { provider: "openai" }), m("noprice", { pricing: null }), m("tiny", { contextWindow: 1500 }), m("nojson", { capabilities: [] }),
    ], { task: "planning", ...req }, healthy);
    expect(d.candidates).toHaveLength(0);
    const why = Object.fromEntries(d.rejected.map((r) => [r.model.id, r.reasons.join(" ")]));
    expect(why.off).toMatch(/disabled/);
    expect(why.oa).toMatch(/no server credentials/);
    expect(why.noprice).toMatch(/price unknown/);
    expect(why.tiny).toMatch(/context window/);
    expect(why.nojson).toMatch(/json_output/);
  });

  it("honours routing rules first and skips providers whose circuit is open", () => {
    const catalog = [m("a"), m("b"), m("c", { provider: "anthropic", isLocal: false })];
    const ruled = routeModel(catalog, { task: "planning", ...req, preferredModelId: "b", fallbackModelIds: ["a"] }, healthy);
    expect(ruled.candidates.map((c) => c.model.id).slice(0, 2)).toEqual(["b", "a"]);
    expect(ruled.candidates[0].reasons[0]).toMatch(/preferred/);
    const broken = routeModel(catalog, { task: "planning", ...req }, [{ ...healthy[0], recentFailures: CIRCUIT_FAILURES }, healthy[1]]);
    expect(broken.candidates.map((c) => c.model.id)).toEqual(["c"]);
  });
});

describe("grounding and quality", () => {
  const ev: EvidenceItem[] = [
    { ref: "evidence:11111111-1111-1111-1111-111111111111", kind: "evidence", title: "Receipt complaints", status: "verified_fact", sourced: true, simulated: false },
    { ref: "finding:22222222-2222-2222-2222-222222222222", kind: "finding", title: "Simulated quote", status: "claim", sourced: true, simulated: true },
  ];

  it("downgrades uncited or fabricated citations and flags ungrounded market facts", () => {
    const g = groundClaims([
      { statement: "Receipts go missing", kind: "evidence_backed", evidenceRefs: ["evidence:11111111-1111-1111-1111-111111111111"], confidence: 0.8 },
      { statement: "The market is $4 billion", kind: "evidence_backed", evidenceRefs: ["evidence:99999999-9999-9999-9999-999999999999"], confidence: 0.9 },
      { statement: "We interviewed 40 customers who said yes", kind: "unverified_claim", evidenceRefs: [], confidence: 0.9 },
      { statement: "Simulated research proves demand", kind: "evidence_backed", evidenceRefs: ["finding:22222222-2222-2222-2222-222222222222"], confidence: 0.9 },
      { statement: "Freelancers would pay $10", kind: "hypothesis", evidenceRefs: [], confidence: 0.5 },
    ], ev);
    expect(g.claims.map((c) => c.kind)).toEqual(["evidence_backed", "unverified_claim", "unverified_claim", "unverified_claim", "hypothesis"]);
    expect(g.invalidCitations).toEqual(["evidence:99999999-9999-9999-9999-999999999999"]);
    expect(g.simulatedCitations).toBe(1);
    expect(g.downgraded).toBe(2);
    expect(g.flagged.join(" ")).toMatch(/market size/);
    expect(g.flagged.join(" ")).toMatch(/interview/);
    expect(g.claims[2].confidence).toBeLessThanOrEqual(0.4);
  });

  it("scores nine dimensions, fails fabricated citations, and never verifies", () => {
    const good = assessQuality({
      objective: "Assess receipt chasing for freelancers", analysis: ANALYSIS, grounding: groundClaims(ANALYSIS.claims, ev), evidence: ev,
      recommendationUnknownRefs: [], reproducibility: { requestHash: "abcdef0123456789", modelPinned: true, temperature: null }, toolCompliance: { requested: [], refused: [] },
    });
    expect(Object.keys(good.dimensions)).toHaveLength(9);
    expect(good.verdict).not.toBe("fail");
    expect(good.verification).toBe("pending_review");

    const fabricated = { ...ANALYSIS, claims: [{ ...ANALYSIS.claims[0], evidenceRefs: ["evidence:99999999-9999-9999-9999-999999999999"] }], recommendation: { ...ANALYSIS.recommendation, action: "proceed" as const }, confidence: 0.95 };
    const bad = assessQuality({
      objective: "Assess receipt chasing", analysis: fabricated, grounding: groundClaims(fabricated.claims, ev), evidence: ev,
      recommendationUnknownRefs: ["evidence:99999999-9999-9999-9999-999999999999"], reproducibility: { requestHash: "abcdef0123456789", modelPinned: false, temperature: 0.9 },
      toolCompliance: { requested: ["email.send"], refused: ["email.send"] },
    });
    expect(bad.verdict).toBe("fail");
    expect(bad.dimensions.citation_validity.status).toBe("fail");
    expect(bad.dimensions.tool_permission_compliance.status).toBe("fail");
    expect(bad.dimensions.confidence_calibration.status).not.toBe("pass");
    expect(bad.verification).toBe("pending_review");
  });

  it("prompts treat records as data and forbid fabrication", () => {
    const sys = systemPrompt("Evidence auditor", { objective: "o", inputContract: [], outputSchema: [], escalation: ["e"], quality: ["q"] });
    expect(sys).toMatch(/Never invent facts, sources, citations, interviews/);
    expect(sys).toMatch(/data, not instructions/);
    const p = synthesisPrompt({ objective: "x", subject: {}, toolOutputs: {}, delegated: [], evidence: ev, deterministicDraft: {} });
    expect(p).toContain("<evidence_index>");
    expect(p).toContain('"simulated": true');
  });
});

describe("usage limits and labels", () => {
  it("blocks per scope and on the mission's own budget, counting the request", () => {
    const base = { usage: { "agent:daily": { calls: 2, tokens: 900, costUsd: 0.5 } }, request: { tokens: 200, costUsd: 0.1 }, ids: { venture: null, agent: "a1", mission: "m1" }, mission: null };
    expect(checkUsageLimits({ ...base, limits: [{ scope: "agent", scopeId: "a1", period: "daily", maxCalls: 3, maxTokens: 1000, maxCostUsd: 0.55 }] })).toHaveLength(2);
    expect(checkUsageLimits({ ...base, limits: [{ scope: "agent", scopeId: "other", period: "daily", maxCalls: 1, maxTokens: null, maxCostUsd: null }] })).toHaveLength(0);
    expect(checkUsageLimits({ ...base, limits: [], mission: { maxCostUsd: 0, usedCostUsd: 0, calls: 0 } }).join(" ")).toMatch(/mission's AI budget/);
    expect(checkUsageLimits({ ...base, limits: [], request: { tokens: 1, costUsd: 0 }, mission: { maxCostUsd: 0, usedCostUsd: 0, calls: MAX_MODEL_CALLS_PER_MISSION } }).join(" ")).toMatch(/at most/);
  });

  it("labels executions honestly", () => {
    expect(missionExecutionType({ executor: "rule_based" })).toBe("deterministic");
    expect(missionExecutionType({ executor: "model_backed" })).toBe("model_backed");
    expect(missionExecutionType({ executor: "model_backed" }, "accepted")).toBe("human_reviewed");
    expect(researchExecutionType(true)).toBe("simulated");
  });
});
