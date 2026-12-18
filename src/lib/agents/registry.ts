/**
 * Agent operating system — tool registry and capability registry (pure).
 *
 * Tools are described here; their implementations live in ./tools (database
 * reads, server only). Agents are configurations of ONE shared runtime
 * (./runtime): each profile names the tools it may be granted, whom it may
 * delegate to, its default completion criteria and budget, a rule-based
 * planner and a synthesizer. Adding an agent never adds a new execution path.
 */
import type { AgentProfile, ChildOutcome, Conflict, Criterion, FollowUp, MissionContext, MissionView, PlannedCall, ToolSpec } from "./runtime";

const SUBJECTS: ToolSpec["subjects"] = ["opportunity", "venture"];

export const TOOLS: readonly ToolSpec[] = Object.freeze([
  { key: "subject.read", label: "Read subject", description: "Reads the opportunity or venture: title, stage, problem statement, latest score.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "evidence.summary", label: "Summarize evidence", description: "Counts the subject's evidence by epistemic status and how much of it is sourced.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "research.findings", label: "Summarize research findings", description: "Counts research findings by stance and classification; simulated findings are counted separately and never treated as evidence.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "competitors.list", label: "List competitors", description: "Lists competitor profiles linked to the subject with their observation counts.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "decision.recommend", label: "Draft a decision", description: "Runs the rule-based decision engine and returns a draft recommendation. Nothing is stored or decided.", effect: "draft", requires: ["research.write"], subjects: SUBJECTS },
  // External actions are registered so plans that need them are recognised — and escalated. Agents never run them.
  { key: "email.send", label: "Send email", description: "Contact a person outside VentureOS.", effect: "external", requires: ["approval.decide"], subjects: SUBJECTS },
  { key: "payment.create", label: "Make a payment", description: "Commit money.", effect: "external", requires: ["approval.decide"], subjects: SUBJECTS },
  { key: "deploy.production", label: "Deploy to production", description: "Publish software.", effect: "external", requires: ["approval.decide"], subjects: SUBJECTS },
  { key: "ads.launch", label: "Launch advertising", description: "Spend on advertising.", effect: "external", requires: ["approval.decide"], subjects: SUBJECTS },
] satisfies ToolSpec[]);

export const toolSpec = (key: string) => TOOLS.find((t) => t.key === key);
export const GRANTABLE_TOOLS = TOOLS.filter((t) => t.effect !== "external").map((t) => t.key);

// ---------------------------------------------------------------------------
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v ?? 0) || 0);
const title = (ctx: MissionContext) => ctx.subject?.title ?? "the subject";
const fu = (t: string, d: string, priority: FollowUp["priority"] = "normal"): FollowUp => ({ title: t.slice(0, 200), description: d.slice(0, 2000), priority });
const tool = (t: string, purpose: string, input: Record<string, unknown> = {}): PlannedCall => ({ kind: "tool", tool: t, input, purpose });

const evidenceAuditor: AgentProfile = {
  key: "market_research",
  version: 1,
  title: "Evidence auditor",
  description: "Audits the evidence and research behind a subject and names the gaps. Never counts simulated findings as evidence.",
  tools: ["subject.read", "evidence.summary", "research.findings"],
  delegatesTo: [],
  subjects: ["opportunity", "venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "evidence.summary" }, { kind: "tool_ok", tool: "research.findings" }],
  defaultBudget: { maxToolCalls: 4, maxChildren: 0 },
  plan: () => [tool("evidence.summary", "Count evidence by status and sourcing"), tool("research.findings", "Count real and simulated research findings")],
  synthesize(_m, o) {
    const e = o["evidence.summary"] ?? {};
    const f = o["research.findings"] ?? {};
    const sourced = num(e.sourced), verified = num(e.verified), real = num(f.real), simulated = num(f.simulated), contradicting = num(f.contradicting);
    const sufficient = sourced >= 3 && verified >= 1;
    const followUps: FollowUp[] = [];
    if (sourced < 3) followUps.push(fu("Collect sourced evidence", `Only ${sourced} evidence item(s) have a source. Record at least ${3 - sourced} more with source links before a decision.`, "high"));
    if (verified < 1) followUps.push(fu("Verify a key claim", "No evidence is a verified fact yet. Verify the most important claim from a primary source.", "high"));
    if (real === 0) followUps.push(fu("Run real research", simulated ? `All ${simulated} research finding(s) are simulated. Run internal or web research on real sources.` : "No research findings yet. Queue a research run on internal evidence or listed URLs."));
    return {
      result: { verdict: sufficient ? "sufficient" : "insufficient", sourced, verified, total: num(e.total), realFindings: real, simulatedFindings: simulated, contradicting },
      summary: `Evidence is ${sufficient ? "sufficient" : "insufficient"} for a decision: ${sourced} sourced item(s), ${verified} verified; ${real} real research finding(s)${contradicting ? ` (${contradicting} contradicting)` : ""}${simulated ? `; ${simulated} simulated finding(s) excluded` : ""}.`,
      followUps,
      conflicts: [],
      evidence: { basis: [`${num(e.total)} evidence record(s)`, `${real} research finding(s)`], excluded: simulated ? [`${simulated} simulated finding(s)`] : [] },
    };
  },
};

const competitorMapper: AgentProfile = {
  key: "competitor_intelligence",
  version: 1,
  title: "Competitor mapper",
  description: "Lists the competitors linked to a subject and what has been observed about them.",
  tools: ["subject.read", "competitors.list"],
  delegatesTo: [],
  subjects: ["opportunity", "venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "competitors.list" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: () => [tool("competitors.list", "List linked competitors and observations")],
  synthesize(_m, o) {
    const c = o["competitors.list"] ?? {};
    const items = (Array.isArray(c.competitors) ? c.competitors : []) as { name: string; observations: number }[];
    const thin = items.filter((x) => num(x.observations) === 0);
    const followUps: FollowUp[] = [];
    if (!items.length) followUps.push(fu("Identify competitors", "No competitor is linked. Record direct competitors, alternatives and the status quo."));
    else if (thin.length) followUps.push(fu("Observe competitors", `${thin.length} competitor(s) have no sourced observation: ${thin.slice(0, 5).map((x) => x.name).join(", ")}.`, "low"));
    return {
      result: { competitors: items.length, names: items.map((x) => x.name).slice(0, 20), withoutObservations: thin.length },
      summary: items.length ? `${items.length} competitor(s) linked; ${thin.length} without a sourced observation.` : "No competitor linked.",
      followUps, conflicts: [],
      evidence: { basis: [`${items.length} competitor profile(s)`], excluded: [] },
    };
  },
};

const decisionAnalyst: AgentProfile = {
  key: "opportunity_scoring",
  version: 1,
  title: "Decision analyst",
  description: "Drafts a decision recommendation with the rule-based engine. The draft binds nobody; a person decides.",
  tools: ["subject.read", "decision.recommend"],
  delegatesTo: [],
  subjects: ["opportunity", "venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "decision.recommend" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: () => [tool("decision.recommend", "Draft a recommendation from recorded evidence")],
  synthesize(_m, o) {
    const d = o["decision.recommend"] ?? {};
    const missing = (Array.isArray(d.missing) ? d.missing : []) as string[];
    return {
      result: { decision: d.decision ?? null, confidence: d.confidence ?? null, requiresApproval: d.requiresApproval ?? true, nextAction: d.nextAction ?? null, missing: missing.slice(0, 6) },
      summary: d.decision ? `Draft recommendation: ${String(d.decision).replace(/_/g, " ")} (${d.confidence} confidence). ${d.summary ?? ""}`.trim() : "No recommendation could be drafted.",
      followUps: missing.slice(0, 3).map((x) => fu(`Fill gap: ${x}`.slice(0, 200), `The decision engine reports this as missing: ${x}`)),
      conflicts: [],
      evidence: { basis: [`${num(d.realSupporting)} supporting and ${num(d.realContradicting)} contradicting real finding(s)`, `${num(d.verified)} verified evidence item(s)`], excluded: num(d.simulatedIgnored) ? [`${num(d.simulatedIgnored)} simulated finding(s)`] : [] },
    };
  },
};

const CONSEQUENTIAL = new Set(["advance", "build_mvp", "pivot", "abandon"]);

/** Conflict resolution: disagreements are surfaced, never silently resolved. */
export function detectConflicts(children: ChildOutcome[]): Conflict[] {
  const audit = children.find((c) => c.agentKey === "market_research" && c.status === "succeeded");
  const decision = children.find((c) => c.agentKey === "opportunity_scoring" && c.status === "succeeded");
  const out: Conflict[] = [];
  if (audit && decision) {
    const verdict = String(audit.result.verdict ?? "");
    const d = String(decision.result.decision ?? "");
    if (verdict === "insufficient" && CONSEQUENTIAL.has(d)) {
      out.push({ topic: "Is the evidence strong enough to act?", positions: [{ agent: "market_research", position: "evidence insufficient" }, { agent: "opportunity_scoring", position: `recommends ${d.replace(/_/g, " ")}` }] });
    }
  }
  return out;
}

const validationLead: AgentProfile = {
  key: "opportunity_validation",
  version: 1,
  title: "Validation lead",
  description: "Coordinates an assessment: delegates the evidence audit, competitor map and decision draft, then reconciles them. Conflicts go to a person.",
  tools: ["subject.read", "evidence.summary", "research.findings", "competitors.list", "decision.recommend"],
  delegatesTo: ["market_research", "competitor_intelligence", "opportunity_scoring"],
  subjects: ["opportunity", "venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "subject.read" }, { kind: "children_succeeded" }, { kind: "children_agree" }],
  defaultBudget: { maxToolCalls: 6, maxChildren: 3 },
  plan(m: MissionView, ctx: MissionContext) {
    const t = title(ctx);
    const calls: PlannedCall[] = [tool("subject.read", "Read the subject")];
    const sub = (agent: string, objective: string, tools: string[], criteria: Criterion[]) => {
      const granted = tools.filter((x) => m.permissions.includes(x));
      if (granted.length === tools.length) calls.push({ kind: "delegate", agent, objective, tools: granted, criteria, maxToolCalls: Math.min(4, m.maxToolCalls), purpose: objective });
    };
    sub("market_research", `Audit the evidence and research behind "${t}"`, ["evidence.summary", "research.findings"], evidenceAuditor.defaultCriteria);
    sub("competitor_intelligence", `Map the competitors of "${t}"`, ["competitors.list"], competitorMapper.defaultCriteria);
    sub("opportunity_scoring", `Draft a decision recommendation for "${t}"`, ["decision.recommend"], decisionAnalyst.defaultCriteria);
    return calls;
  },
  synthesize(_m, o, children) {
    const by = (k: string) => children.find((c) => c.agentKey === k);
    const conflicts = detectConflicts(children);
    const audit = by("market_research"), comp = by("competitor_intelligence"), dec = by("opportunity_scoring");
    const subject = o["subject.read"] ?? {};
    const seen = new Set<string>();
    const followUps = children.flatMap((c) => c.followUps).filter((f) => (seen.has(f.title) ? false : (seen.add(f.title), true))).slice(0, 10);
    const parts = [
      audit ? `Evidence: ${audit.status === "succeeded" ? String(audit.result.verdict) : audit.status}` : null,
      comp ? `Competitors: ${comp.status === "succeeded" ? String(comp.result.competitors) : comp.status}` : null,
      dec ? `Draft decision: ${dec.status === "succeeded" ? String(dec.result.decision ?? "none").replace(/_/g, " ") : dec.status}` : null,
    ].filter(Boolean);
    return {
      result: {
        subject: { title: subject.title ?? null, stage: subject.stage ?? null },
        evidence: audit?.result ?? null, competitors: comp?.result ?? null, decision: dec?.result ?? null,
        children: children.map((c) => ({ id: c.id, agent: c.agentKey, status: c.status })),
      },
      summary: `${parts.join(" · ")}${conflicts.length ? ` · ${conflicts.length} conflict(s) for a person to resolve` : ""}.`,
      followUps, conflicts,
      evidence: { basis: children.map((c) => `${c.agentKey} (${c.status})`), excluded: ["Any simulated finding (excluded by the delegated agents)"] },
    };
  },
};

export const PROFILES: readonly AgentProfile[] = Object.freeze([validationLead, evidenceAuditor, competitorMapper, decisionAnalyst]);
export const agentProfile = (key: string) => PROFILES.find((p) => p.key === key);
/** Profiles a person may start a mission with (the others are reached by delegation too). */
export const STARTABLE_PROFILES = PROFILES.map((p) => p.key);
