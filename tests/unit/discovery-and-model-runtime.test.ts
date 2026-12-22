/**
 * Stage C preparation (discovery primitives, connector readiness) and the
 * runtime's model hooks against an in-memory environment with a mocked
 * reasoning layer. No database, network or model.
 */
import { describe, expect, it } from "vitest";
import { can } from "@/lib/auth/permissions";
import { CONNECTORS, DISCOVERY_CAPABLE, DISCOVERY_JOBS, jobReadiness } from "@/lib/discovery/connectors";
import { canonicalUrl, clusterItems, contentHash, dedupe, needsRefresh, reliabilityScore, resolveEntities, type DiscoveredItem } from "@/lib/discovery/pipeline";
import { agentProfile, PROFILES, toolSpec } from "@/lib/agents/registry";
import { runMission, type MissionView, type ReasoningEnv, type RuntimeEnv } from "@/lib/agents/runtime";

const item = (id: string, title: string, text: string, o: Partial<DiscoveredItem["provenance"]> = {}): DiscoveredItem => ({
  id, title, text,
  provenance: { connectorId: "internal_evidence", sourceUrl: null, publishedAt: null, fetchedAt: "2026-12-01T00:00:00Z", contentHash: contentHash(text), simulated: false, ...o },
});

describe("connectors (Stage C readiness)", () => {
  it("does not claim open-web search is operational; only implemented public connectors can run", () => {
    // Stage C implemented specific public-API connectors; open-web search remains unimplemented (paid / needs an account).
    expect(CONNECTORS.find((c) => c.id === "web_search")?.status).toBe("not_implemented");
    for (const id of ["reddit", "product_reviews", "job_postings", "bls_timeseries"]) expect(CONNECTORS.find((c) => c.id === id)?.status).toBe("blocked");
    expect(DISCOVERY_CAPABLE).not.toContain("web_search");
    expect(DISCOVERY_CAPABLE).not.toContain("simulated");
    const scan = DISCOVERY_JOBS.find((j) => j.key === "scan_web")!;
    expect(jobReadiness(scan)).toEqual({ runnable: false, blockedBy: ["web_search"] });
    expect(jobReadiness(DISCOVERY_JOBS.find((j) => j.key === "scan_public_sources")!).runnable).toBe(true);
    expect(jobReadiness(DISCOVERY_JOBS.find((j) => j.key === "refresh_internal")!).runnable).toBe(true);
  });
});

describe("ingestion primitives", () => {
  it("canonicalizes URLs for dedupe", () => {
    expect(canonicalUrl("https://WWW.Example.com/a/?utm_source=x&b=2&a=1#top")).toBe("https://example.com/a?a=1&b=2");
    expect(canonicalUrl("not a url")).toBeNull();
  });

  it("hashes normalized content stably", () => {
    expect(contentHash("Chasing  receipts, again!")).toBe(contentHash("chasing receipts again"));
    expect(contentHash("a")).not.toBe(contentHash("b"));
    expect(contentHash("x")).toMatch(/^[0-9a-f]{16}$/);
  });

  it("drops URL, content and near duplicates and keeps provenance of the first", () => {
    const a = item("a", "Receipts", "Bookkeepers spend hours chasing client receipts every month", { sourceUrl: "https://example.com/post?utm_campaign=z" });
    const b = item("b", "Receipts again", "Totally different words here", { sourceUrl: "https://www.example.com/post" });
    const c = item("c", "Copy", "Bookkeepers spend hours chasing client receipts every month!");
    const d = item("d", "Near", "Every month bookkeepers spend hours chasing client receipts");
    const e = item("e", "Other", "Restaurants struggle to schedule part time staff");
    const r = dedupe([a, b, c, d, e]);
    expect(r.kept.map((x) => x.id)).toEqual(["a", "e"]);
    expect(r.dropped.map((x) => [x.id, x.reason])).toEqual([["b", "url"], ["c", "content"], ["d", "near_duplicate"]]);
  });

  it("resolves entity name variants", () => {
    const m = resolveEntities(["ReceiptBot Inc.", "Receiptbot", "receipt-bot", "Dext Ltd"]);
    expect([...m.values()].map((v) => v.length).sort()).toEqual([1, 3]);
  });

  it("scores reliability from track record; simulated sources are 0", () => {
    expect(reliabilityScore({ connectorId: "simulated", verified: 100, rejected: 0, total: 100, sourcedShare: 1 })).toBe(0);
    const good = reliabilityScore({ connectorId: "internal_evidence", verified: 20, rejected: 0, total: 20, sourcedShare: 1 });
    const bad = reliabilityScore({ connectorId: "internal_evidence", verified: 0, rejected: 20, total: 20, sourcedShare: 0 });
    expect(good).toBeGreaterThan(0.7);
    expect(bad).toBeLessThan(0.3);
  });

  it("clusters problem statements and never clusters simulated items", () => {
    const items = [
      item("1", "Chasing receipts", "Bookkeepers waste hours chasing receipts from clients"),
      item("2", "Receipts are late", "Clients send receipts late and bookkeepers chase them for hours"),
      item("3", "Staff scheduling", "Restaurants struggle to schedule part time staff each week"),
      item("4", "Fake", "Bookkeepers chasing receipts simulated", { simulated: true, connectorId: "simulated" }),
    ];
    const cs = clusterItems(items);
    expect(cs[0].itemIds).toEqual(["1", "2"]);
    expect(cs.flatMap((c) => c.itemIds)).not.toContain("4");
  });

  it("finds stale items for refresh", () => {
    const now = new Date("2026-12-20T00:00:00Z");
    expect(needsRefresh([item("old", "t", "x", { fetchedAt: "2026-11-01T00:00:00Z" }), item("new", "t", "y", { fetchedAt: "2026-12-19T00:00:00Z" })], 14, now)).toEqual(["old"]);
  });
});

// ---------------------------------------------------------------------------
describe("agent contracts", () => {
  it("every agent declares objective, input contract, output schema, escalation and quality criteria", () => {
    expect(PROFILES.map((p) => p.key)).toEqual(expect.arrayContaining(["opportunity_validation", "market_research", "competitor_intelligence", "opportunity_scoring", "product_development", "gtm_strategy"]));
    for (const p of PROFILES) {
      expect(p.contract.objective.length, p.key).toBeGreaterThan(10);
      expect(p.contract.inputContract.length, p.key).toBeGreaterThan(0);
      expect(p.contract.outputSchema.length, p.key).toBeGreaterThan(0);
      expect(p.contract.escalation.length, p.key).toBeGreaterThan(0);
      expect(p.contract.quality.length, p.key).toBeGreaterThan(0);
    }
  });
});

describe("runtime model hooks", () => {
  const mission = (agentKey: string): MissionView => {
    const p = agentProfile(agentKey)!;
    return { id: "m1", agentKey, objective: "Audit the receipt chasing evidence", depth: 0, permissions: p.tools, criteria: p.defaultCriteria, maxToolCalls: 6, maxChildren: p.defaultBudget.maxChildren, childrenSpawned: 0, plan: [], outputs: {}, reasoningMode: "model" };
  };
  function env(reasoning?: ReasoningEnv) {
    const steps: { step: string; status: string; summary: string }[] = [];
    const calls: string[] = [];
    const e: RuntimeEnv = {
      profile: agentProfile, tool: toolSpec, actorCan: (p) => can("analyst", p),
      context: async () => ({ subject: { type: "opportunity", id: "o1", title: "Receipts", status: "researching" } }),
      history: async () => [],
      callTool: async (k) => { calls.push(k); return k === "evidence.summary" ? { total: 4, sourced: 4, verified: 1 } : { real: 3, simulated: 0 }; },
      delegate: async () => "child", children: async () => [],
      step: async (step, status, summary) => { steps.push({ step, status, summary }); },
      reasoning,
    };
    return { e, steps, calls };
  }
  const analysis = { summary: "Model summary", confidence: 0.5, claims: [], hypotheses: [], researchQuestions: [], gaps: [], contradictions: [], recommendation: { action: "investigate", reasoning: "Need more", evidenceRefs: [] }, nextActions: [{ title: "Interview firms", description: "Talk to ten firms", priority: "high" as const }], escalate: { needed: false, reason: null } };

  it("uses a permitted model plan and a model synthesis; the result is model-backed, costs filled by the worker", async () => {
    const r: ReasoningEnv = {
      plan: async () => ({ status: "model", calls: [{ kind: "tool", tool: "research.findings", purpose: "findings first" }], rationale: "r", invocationId: "i1", model: "m" }),
      synthesize: async () => ({ status: "model", analysis, quality: { verdict: "pass", failed: [], warned: [] }, invocationId: "i2", evaluationId: "e1", model: "m" }),
    };
    const { e, calls, steps } = env(r);
    const o = await runMission(mission("market_research"), "start", e);
    expect(calls).toContain("research.findings");
    expect(o.result).toMatchObject({ executor: "model_backed", modelCalls: null, costUsd: null });
    expect(o.followUps.map((f) => f.title)).toContain("Interview firms");
    expect(steps.find((s) => s.step === "plan")?.summary).toMatch(/model/);
  });

  it("a quality failure or an escalation request from the model escalates to a person", async () => {
    const fail: ReasoningEnv = {
      plan: async () => ({ status: "unavailable", reason: "refused", invocationIds: [] }),
      synthesize: async () => ({ status: "model", analysis, quality: { verdict: "fail", failed: ["factual_grounding"], warned: [] }, invocationId: "i", evaluationId: "e", model: "m" }),
    };
    expect((await runMission(mission("market_research"), "start", env(fail).e)).status).toBe("escalated");
    const ask: ReasoningEnv = { ...fail, synthesize: async () => ({ status: "model", analysis: { ...analysis, escalate: { needed: true, reason: "Contradictory evidence" } }, quality: { verdict: "pass", failed: [], warned: [] }, invocationId: "i", evaluationId: "e", model: "m" }) };
    const o = await runMission(mission("market_research"), "start", env(ask).e);
    expect(o.status).toBe("escalated");
    expect(o.escalationReason).toMatch(/Contradictory evidence/);
  });

  it("without a reasoning layer a model-mode mission runs rule-based and makes no model call", async () => {
    const o = await runMission(mission("market_research"), "start", env().e);
    expect(o.result).toMatchObject({ executor: "rule_based", modelCalls: 0, costUsd: 0 });
  });
});
