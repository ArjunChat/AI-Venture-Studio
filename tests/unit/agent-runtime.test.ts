/**
 * Agent operating system runtime: the 13-step contract, permission checks,
 * budgets, delegation limits, conflict detection and escalation — against an
 * in-memory environment (no database, no model, no network).
 */
import { describe, expect, it } from "vitest";
import { can } from "@/lib/auth/permissions";
import { agentProfile, detectConflicts, GRANTABLE_TOOLS, PROFILES, toolSpec } from "@/lib/agents/registry";
import { checkCall, CONTRACT_STEPS, evaluateCriteria, recordClosingSteps, runMission, type AgentProfile, type ChildOutcome, type MissionView, type RuntimeEnv } from "@/lib/agents/runtime";
import type { Role } from "@/lib/domain/constants";

type Step = { step: string; status: string; summary: string };

function env(o: { role?: Role; subject?: boolean; outputs?: Record<string, Record<string, unknown>>; children?: ChildOutcome[]; profiles?: AgentProfile[] } = {}) {
  const steps: Step[] = [];
  const calls: string[] = [];
  const delegated: { agent: string; tools: string[] }[] = [];
  const e: RuntimeEnv = {
    profile: (k) => (o.profiles ?? []).find((p) => p.key === k) ?? agentProfile(k),
    tool: toolSpec,
    actorCan: (p) => can(o.role ?? "analyst", p),
    context: async () => ({ subject: o.subject === false ? null : { type: "opportunity", id: "o1", title: "Receipt chasing", status: "researching" } }),
    history: async () => [],
    callTool: async (k) => { calls.push(k); return o.outputs?.[k] ?? {}; },
    delegate: async (r) => { delegated.push({ agent: r.agent, tools: r.tools }); return `child-${delegated.length}`; },
    children: async () => o.children ?? [],
    step: async (step, status, summary) => { steps.push({ step, status, summary }); },
  };
  return { e, steps, calls, delegated };
}

const mission = (agentKey: string, extra: Partial<MissionView> = {}): MissionView => {
  const p = agentProfile(agentKey);
  return {
    id: "m1", agentKey, objective: "Assess the receipt chasing opportunity", depth: 0, permissions: p?.tools ?? [], criteria: p?.defaultCriteria ?? [],
    maxToolCalls: 6, maxChildren: p?.defaultBudget.maxChildren ?? 0, childrenSpawned: 0, plan: [], outputs: {}, ...extra,
  };
};

describe("registry", () => {
  it("every agent is a configuration of the shared runtime with known, internal tools", () => {
    for (const p of PROFILES) {
      for (const t of p.tools) expect(toolSpec(t)?.effect, `${p.key}:${t}`).not.toBe("external");
      for (const d of p.delegatesTo) expect(agentProfile(d), d).toBeDefined();
    }
    expect(GRANTABLE_TOOLS).not.toContain("email.send");
    expect(toolSpec("payment.create")?.effect).toBe("external");
  });
});

describe("runMission", () => {
  it("runs every contract step for a single agent and makes no model call", async () => {
    const { e, steps, calls } = env({ outputs: { "evidence.summary": { total: 4, sourced: 4, verified: 1 }, "research.findings": { real: 5, simulated: 2, contradicting: 1 } } });
    const o = await runMission(mission("market_research"), "start", e);
    expect(o.status).toBe("succeeded");
    expect(calls).toEqual(["evidence.summary", "research.findings"]);
    expect(o.result).toMatchObject({ verdict: "sufficient", simulatedFindings: 2, executor: "rule_based", modelCalls: 0, costUsd: 0 });
    await recordClosingSteps(e, o, 0);
    for (const s of CONTRACT_STEPS) expect(steps.map((x) => x.step), s).toContain(s);
    expect(steps.find((s) => s.step === "evidence")!.summary).toMatch(/not evidence: 2 simulated/);
  });

  it("proposes follow-ups and escalates when completion criteria are not met", async () => {
    const m = mission("market_research", { criteria: [{ kind: "min_sourced_evidence", n: 3 }] });
    const { e } = env({ outputs: { "evidence.summary": { total: 1, sourced: 1, verified: 0 }, "research.findings": { real: 0, simulated: 3 } } });
    const o = await runMission(m, "start", e);
    expect(o.status).toBe("escalated");
    expect(o.escalationReason).toMatch(/1 sourced evidence item\(s\); 3 needed/);
    expect(o.followUps.map((f) => f.title)).toEqual(["Collect sourced evidence", "Verify a key claim", "Run real research"]);
  });

  it("escalates without a subject", async () => {
    const { e, calls } = env({ subject: false });
    const o = await runMission(mission("market_research"), "start", e);
    expect(o.status).toBe("escalated");
    expect(calls).toEqual([]);
  });

  it("never runs an external tool: the plan is escalated to a person", async () => {
    const rogue: AgentProfile = { ...agentProfile("market_research")!, key: "rogue", tools: ["evidence.summary", "email.send"], plan: () => [{ kind: "tool", tool: "email.send", input: {}, purpose: "tell customers" }] };
    const { e, calls } = env({ profiles: [rogue] });
    const o = await runMission({ ...mission("market_research"), agentKey: "rogue", permissions: ["evidence.summary", "email.send"] }, "start", e);
    expect(o.status).toBe("escalated");
    expect(o.escalationReason).toMatch(/acts outside VentureOS/);
    expect(calls).toEqual([]);
  });

  it("refuses tools that were not granted or that the actor's role no longer allows", async () => {
    const m = mission("opportunity_scoring", { permissions: ["subject.read"] });
    let r = await runMission(m, "start", env().e);
    expect(r.status).toBe("escalated");
    expect(r.escalationReason).toMatch(/decision.recommend was not granted/);
    r = await runMission(mission("opportunity_scoring"), "start", env({ role: "viewer" }).e);
    expect(r.escalationReason).toMatch(/lacks research.write/);
  });

  it("enforces the tool-call budget", async () => {
    const o = await runMission(mission("market_research", { maxToolCalls: 1 }), "start", env().e);
    expect(o.status).toBe("escalated");
    expect(o.escalationReason).toMatch(/needs 2 tool calls; the budget allows 1/);
  });

  it("delegates with narrowed grants, waits, then reconciles on resume", async () => {
    const { e, delegated } = env({ outputs: { "subject.read": { title: "Receipt chasing", stage: "researching" } } });
    const start = await runMission(mission("opportunity_validation"), "start", e);
    expect(start.status).toBe("awaiting_children");
    expect(delegated).toEqual([
      { agent: "market_research", tools: ["evidence.summary", "research.findings"] },
      { agent: "competitor_intelligence", tools: ["competitors.list"] },
      { agent: "opportunity_scoring", tools: ["decision.recommend"] },
    ]);
    const children: ChildOutcome[] = [
      { id: "c1", agentKey: "market_research", status: "succeeded", result: { verdict: "insufficient" }, followUps: [{ title: "Collect sourced evidence", description: "x", priority: "high" }], escalationReason: null },
      { id: "c2", agentKey: "competitor_intelligence", status: "succeeded", result: { competitors: 2 }, followUps: [], escalationReason: null },
      { id: "c3", agentKey: "opportunity_scoring", status: "succeeded", result: { decision: "research_more" }, followUps: [{ title: "Collect sourced evidence", description: "dup", priority: "normal" }], escalationReason: null },
    ];
    const resumed = await runMission({ ...mission("opportunity_validation"), plan: start.plan, outputs: start.outputs }, "resume", env({ children }).e);
    expect(resumed.status).toBe("succeeded");
    expect(resumed.followUps).toHaveLength(1);
    expect(resumed.report).toMatch(/Evidence: insufficient · Competitors: 2 · Draft decision: research more/);
  });

  it("surfaces conflicts between delegated results instead of resolving them", async () => {
    const children: ChildOutcome[] = [
      { id: "c1", agentKey: "market_research", status: "succeeded", result: { verdict: "insufficient" }, followUps: [], escalationReason: null },
      { id: "c3", agentKey: "opportunity_scoring", status: "succeeded", result: { decision: "build_mvp" }, followUps: [], escalationReason: null },
    ];
    expect(detectConflicts(children)).toHaveLength(1);
    const m = { ...mission("opportunity_validation"), outputs: { "subject.read": {} }, plan: [] };
    const o = await runMission(m, "resume", env({ children }).e);
    expect(o.status).toBe("escalated");
    expect(o.escalationReason).toMatch(/conflict.*evidence insufficient vs.*recommends build mvp/i);
  });

  it("a failed delegated mission fails the parent's criteria", () => {
    const ev = evaluateCriteria([{ kind: "children_succeeded" }], {}, [{ id: "c", agentKey: "market_research", status: "failed", result: {}, followUps: [], escalationReason: null }], []);
    expect(ev.met).toBe(false);
  });
});

describe("checkCall (delegation limits)", () => {
  const lead = agentProfile("opportunity_validation")!;
  const e = env().e;
  it("refuses widening grants, foreign capabilities, depth and budget overruns", () => {
    const base = mission("opportunity_validation", { permissions: ["subject.read", "evidence.summary"] });
    const d = (tools: string[], extra: Partial<MissionView> = {}, maxToolCalls = 2) =>
      checkCall({ kind: "delegate", agent: "market_research", objective: "x".repeat(12), tools, criteria: [], maxToolCalls, purpose: "" }, { ...base, ...extra }, lead, e);
    expect(d(["evidence.summary"]).ok).toBe(true);
    expect(d(["research.findings"]).reason).toMatch(/does not hold/);
    expect(d(["evidence.summary"], { permissions: ["evidence.summary", "competitors.list"] }).ok).toBe(true);
    expect(checkCall({ kind: "delegate", agent: "market_research", objective: "x", tools: ["competitors.list"], criteria: [], maxToolCalls: 1, purpose: "" }, { ...base, permissions: ["competitors.list"] }, lead, e).reason).toMatch(/no capability/);
    expect(d(["evidence.summary"], { depth: 3 }).reason).toMatch(/depth limit/);
    expect(d(["evidence.summary"], {}, 99).reason).toMatch(/cannot exceed/);
    expect(checkCall({ kind: "delegate", agent: "opportunity_validation", objective: "x", tools: [], criteria: [], maxToolCalls: 1, purpose: "" }, base, agentProfile("market_research")!, e).reason).toMatch(/may not delegate/);
  });
});
