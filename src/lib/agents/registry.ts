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
const CANDIDATE: ToolSpec["subjects"] = ["candidate"];

export const TOOLS: readonly ToolSpec[] = Object.freeze([
  { key: "subject.read", label: "Read subject", description: "Reads the opportunity or venture: title, stage, problem statement, latest score.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "evidence.summary", label: "Summarize evidence", description: "Counts the subject's evidence by epistemic status and how much of it is sourced.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "research.findings", label: "Summarize research findings", description: "Counts research findings by stance and classification; simulated findings are counted separately and never treated as evidence.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "competitors.list", label: "List competitors", description: "Lists competitor profiles linked to the subject with their observation counts.", effect: "read", requires: ["workspace.read"], subjects: SUBJECTS },
  { key: "venture.product", label: "Read product progress", description: "Reads a venture's build projects, task status, blocked work and latest launch-readiness assessment.", effect: "read", requires: ["workspace.read"], subjects: ["venture"] },
  { key: "venture.gtm", label: "Read GTM and revenue", description: "Reads a venture's GTM plan, channel assessments, revenue models and growth experiments with recorded results.", effect: "read", requires: ["workspace.read"], subjects: ["venture"] },
  { key: "decision.recommend", label: "Draft a decision", description: "Runs the rule-based decision engine and returns a draft recommendation. Nothing is stored or decided.", effect: "draft", requires: ["research.write"], subjects: SUBJECTS },
  // Discovery candidates (Stage C): read the candidate's sourced intelligence; draft a decision.
  { key: "candidate.read", label: "Read candidate", description: "Reads a discovery candidate: problem statement, target customer, signal types, assumptions, risks, missing information, preliminary score.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.evidence", label: "Audit candidate evidence", description: "Counts the candidate's evidence records by source and origin; simulated and quarantined (instruction-like) items are excluded.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.market", label: "Read market signals", description: "Reads the separate market metrics: frequency, independent sources, severity, spending, willingness to pay, market size, competition, validation. Unknown stays unknown.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.competitors", label: "List candidate competitors", description: "Lists organizations the sources name in the candidate's space and their sourced observations.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.market_data", label: "Read public market data", description: "Reads the candidate's assessment from published statistics (Census County Business Patterns, USAspending, Federal Register): establishments, employees, potential customers, growth, fragmentation, federal spend, each with its source and vintage. Unknown stays unknown.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.demand", label: "Read demand evidence", description: "Reads the structured demand evidence: complaints separated from buying intent, severity, workarounds, switching costs, urgency, stated willingness to pay, buyer roles, purchase process, and the demand-evidence score.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "candidate.sizing", label: "Read sizing and economics", description: "Reads the bottom-up sizing: customer counts, contract value and its source, TAM/SAM (when both inputs are known), SOM scenarios (labelled assumptions), gross margin planning range, acquisition, time to revenue, capital and complexity.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.programme", label: "Read the validation programme", description: "Reads the candidate's validation programme: ideal customer profile (facts separated from assumptions), problem hypotheses, interview question count and sample plan.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.interviews", label: "Summarize interviews", description: "Summarizes recorded customer interviews by account label: problem confirmation, frequency, budget, authority, urgency, objections. Contact details are never available.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.evidence", label: "Review validation evidence", description: "Classifies every claim (verified, corroborated, single-source, user-provided, assumption, hypothesis, unknown) and lists duplicates, conflicts, stale and unsupported claims.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.wtp", label: "Read willingness to pay", description: "Reads the willingness-to-pay ladder (interest, stated, LOI, agreement, deposit, revenue) kept distinct, the eight factors, committed and paid amounts, and caveats.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.competition", label: "Read competitive validation", description: "Reads direct, indirect, manual, internal-build, substitute, open-source and emerging alternatives with sourced pricing only and the unknowns listed.", effect: "read", requires: ["workspace.read"], subjects: CANDIDATE },
  { key: "validation.experiments", label: "Draft validation experiments", description: "Lists the candidate's experiments and drafts the next $0 experiment plans with thresholds and approval gates. Nothing is stored, sent or spent.", effect: "draft", requires: ["research.write"], subjects: CANDIDATE },
  { key: "validation.selection", label: "Draft the selection", description: "Scores the candidate on the 17 selection criteria, checks the six pilot gates and compares the organisation's candidates in validation. A draft; an admin selects.", effect: "draft", requires: ["research.write"], subjects: CANDIDATE },
  { key: "candidate.assess", label: "Draft a candidate decision", description: "Rule-based draft: investigate, validate, build, pause or abandon. Nothing is stored or decided.", effect: "draft", requires: ["research.write"], subjects: CANDIDATE },
  // External actions are registered so plans that need them are recognised — and escalated. Agents never run them.
  { key: "email.send", label: "Send email", description: "Contact a person outside VentureOS.", effect: "external", requires: ["approval.decide"], subjects: [...SUBJECTS, ...CANDIDATE] },
  { key: "payment.create", label: "Make a payment", description: "Commit money.", effect: "external", requires: ["approval.decide"], subjects: [...SUBJECTS, ...CANDIDATE] },
  { key: "deploy.production", label: "Deploy to production", description: "Publish software.", effect: "external", requires: ["approval.decide"], subjects: [...SUBJECTS, ...CANDIDATE] },
  { key: "ads.launch", label: "Launch advertising", description: "Spend on advertising.", effect: "external", requires: ["approval.decide"], subjects: [...SUBJECTS, ...CANDIDATE] },
] satisfies ToolSpec[]);

export const toolSpec = (key: string) => TOOLS.find((t) => t.key === key);
export const GRANTABLE_TOOLS = TOOLS.filter((t) => t.effect !== "external").map((t) => t.key);

// ---------------------------------------------------------------------------
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v ?? 0) || 0);
const title = (ctx: MissionContext) => ctx.subject?.title ?? "the subject";
const fu = (t: string, d: string, priority: FollowUp["priority"] = "normal"): FollowUp => ({ title: t.slice(0, 200), description: d.slice(0, 2000), priority });
const tool = (t: string, purpose: string, input: Record<string, unknown> = {}): PlannedCall => ({ kind: "tool", tool: t, input, purpose });

const QUALITY_BASE = ["every factual claim cites a provided record or is typed assumption/hypothesis/unverified", "simulated findings are never evidence", "gaps and contradictions are named"];

const evidenceAuditor: AgentProfile = {
  key: "market_research",
  version: 2,
  contract: {
    objective: "Audit the evidence and research behind a subject, research the market questions it raises, and name the gaps before anyone decides.",
    inputContract: ["an opportunity or venture", "grants: evidence.summary, research.findings"],
    outputSchema: ["verdict sufficient|insufficient", "sourced, verified, total", "realFindings, simulatedFindings, contradicting", "model mode: claims, hypotheses, researchQuestions, gaps"],
    escalation: ["fewer than 3 sourced items or no verified fact when a decision is pending", "all findings are simulated", "findings contradict each other"],
    quality: [...QUALITY_BASE, "market sizes are never stated without a cited record"],
  },
  title: "Evidence auditor",
  description: "Audits the evidence and research behind a subject and names the gaps. Never counts simulated findings as evidence.",
  tools: ["subject.read", "evidence.summary", "research.findings", "candidate.evidence"],
  delegatesTo: [],
  subjects: ["opportunity", "venture", "candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "evidence.summary" }, { kind: "tool_ok", tool: "research.findings" }],
  defaultBudget: { maxToolCalls: 4, maxChildren: 0 },
  plan: (_m, ctx) => ctx.subject?.type === "candidate"
    ? [tool("candidate.evidence", "Count the candidate's evidence by source and independent origin")]
    : [tool("evidence.summary", "Count evidence by status and sourcing"), tool("research.findings", "Count real and simulated research findings")],
  synthesize(_m, o) {
    if (o["candidate.evidence"]) {
      const c = o["candidate.evidence"];
      const findings = num(c.findings), origins = num(c.independentOrigins), promoted = num(c.promotedByPeople);
      const sufficient = origins >= 3 && promoted >= 1;
      const followUps: FollowUp[] = [];
      if (origins < 3) followUps.push(fu("Find more independent sources", `Only ${origins} independent origin(s) support this candidate. Repeated mentions from one origin are not independent.`, "high"));
      if (promoted < 1) followUps.push(fu("Verify a key claim", "No evidence record has been reviewed and promoted by a person. Verify the strongest quote against its source.", "high"));
      return {
        result: { verdict: sufficient ? "sufficient" : "insufficient", findings, independentOrigins: origins, promotedByPeople: promoted, simulatedExcluded: num(c.simulatedExcluded), quarantinedExcluded: num(c.quarantinedExcluded), byConnector: c.byConnector ?? {} },
        summary: `Evidence is ${sufficient ? "sufficient" : "insufficient"} for a decision: ${findings} unverified public claim(s) from ${origins} independent origin(s); ${promoted} reviewed by a person${num(c.quarantinedExcluded) ? `; ${num(c.quarantinedExcluded)} instruction-like item(s) excluded` : ""}.`,
        followUps, conflicts: [],
        evidence: { basis: [`${findings} evidence record(s)`], excluded: [num(c.simulatedExcluded) ? `${num(c.simulatedExcluded)} simulated` : "", num(c.quarantinedExcluded) ? `${num(c.quarantinedExcluded)} quarantined` : ""].filter(Boolean) },
      };
    }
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
  version: 2,
  contract: {
    objective: "Map the competitors and alternatives linked to a subject and what has actually been observed about them.",
    inputContract: ["an opportunity or venture", "grant: competitors.list"],
    outputSchema: ["competitors, names, withoutObservations", "model mode: positioning hypotheses and observation gaps"],
    escalation: ["no competitor is linked for a subject heading to a build decision", "every competitor lacks a sourced observation"],
    quality: [...QUALITY_BASE, "competitor weaknesses are hypotheses unless an observation is cited"],
  },
  title: "Competitor mapper",
  description: "Lists the competitors linked to a subject and what has been observed about them.",
  tools: ["subject.read", "competitors.list", "candidate.competitors"],
  delegatesTo: [],
  subjects: ["opportunity", "venture", "candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "competitors.list" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: (_m, ctx) => [ctx.subject?.type === "candidate" ? tool("candidate.competitors", "List organizations the sources name in this space") : tool("competitors.list", "List linked competitors and observations")],
  synthesize(_m, o) {
    const c = o["competitors.list"] ?? o["candidate.competitors"] ?? {};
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
  version: 2,
  contract: {
    objective: "Evaluate the opportunity and draft a decision recommendation with its reasoning. The draft binds nobody; a person decides.",
    inputContract: ["an opportunity or venture", "grant: decision.recommend (needs research.write)"],
    outputSchema: ["decision, confidence, requiresApproval, nextAction, missing", "model mode: recommendation with reasoning and cited evidence"],
    escalation: ["the decision is consequential (advance, build, pivot, abandon)", "evidence is missing for a dimension the decision rests on"],
    quality: [...QUALITY_BASE, "confidence matches the share of evidence-backed claims"],
  },
  title: "Decision analyst",
  description: "Drafts a decision recommendation with the rule-based engine. The draft binds nobody; a person decides.",
  tools: ["subject.read", "decision.recommend", "candidate.assess"],
  delegatesTo: [],
  subjects: ["opportunity", "venture", "candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "decision.recommend" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: (_m, ctx) => [ctx.subject?.type === "candidate" ? tool("candidate.assess", "Draft investigate / validate / build / pause / abandon") : tool("decision.recommend", "Draft a recommendation from recorded evidence")],
  synthesize(_m, o) {
    if (o["candidate.assess"]) {
      const d = o["candidate.assess"];
      const reasons = (Array.isArray(d.reasons) ? d.reasons : []) as string[];
      return {
        result: { decision: d.decision ?? null, requiresApproval: d.requiresApproval ?? true, nextAction: d.nextAction ?? null, reasons: reasons.slice(0, 8), draftOnly: true },
        summary: d.decision ? `Draft decision: ${String(d.decision)}. ${d.nextAction ?? ""}`.trim() : "No decision could be drafted.",
        followUps: d.decision && d.decision !== "pause" ? [fu(`Review draft: ${String(d.decision)}`, `${reasons.join(" ")} ${d.nextAction ?? ""}`.trim(), d.requiresApproval ? "high" : "normal")] : [],
        conflicts: [],
        evidence: { basis: [`${num(d.verifiedEvidence)} person-reviewed evidence record(s)`], excluded: [] },
      };
    }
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
  version: 2,
  contract: {
    objective: "Coordinate validation of an opportunity: delegate the evidence audit, competitor map and decision draft, review the delegated results, reconcile them and escalate conflicts.",
    inputContract: ["an opportunity or venture", "grants for the tools of the agents it delegates to"],
    outputSchema: ["subject, evidence, competitors, decision, children", "model mode: hypotheses with tests, contradictions, recommendation"],
    escalation: ["delegated results conflict", "a delegated mission failed or escalated", "evidence is insufficient for the recommended action"],
    quality: [...QUALITY_BASE, "each delegated result is reviewed, not just repeated"],
  },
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

const productLead: AgentProfile = {
  key: "product_development",
  version: 1,
  contract: {
    objective: "Review a venture's product build: progress, blocked work and launch readiness, and recommend what to unblock next.",
    inputContract: ["a venture", "grant: venture.product"],
    outputSchema: ["projects, tasks by status, blocked, launchReady, launchScore"],
    escalation: ["blocked tasks with no owner", "launch is proposed while the latest assessment is not launch-ready"],
    quality: [...QUALITY_BASE, "progress is reported from task records, not estimated"],
  },
  title: "Product development lead",
  description: "Reads build projects, tasks and the latest launch-readiness assessment of a venture and names what blocks it.",
  tools: ["subject.read", "venture.product"],
  delegatesTo: [],
  subjects: ["venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "venture.product" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: () => [tool("venture.product", "Read build projects, tasks and launch readiness")],
  synthesize(_m, o) {
    const p = o["venture.product"] ?? {};
    const blocked = num(p.blocked), done = num(p.tasksDone), total = num(p.tasksTotal), projects = num(p.projects);
    const followUps: FollowUp[] = [];
    if (!projects) followUps.push(fu("Plan the build", "No build project exists for this venture. Create a project from its blueprint."));
    if (blocked) followUps.push(fu("Unblock tasks", `${blocked} task(s) are blocked. Resolve the blockers before adding work.`, "high"));
    if (p.launchReady === false) followUps.push(fu("Close launch-readiness gaps", "The latest launch assessment is not launch-ready.", "high"));
    return {
      result: { projects, tasksTotal: total, tasksDone: done, blocked, launchReady: p.launchReady ?? null, launchScore: p.launchScore ?? null },
      summary: projects ? `${projects} project(s); ${done}/${total} task(s) done, ${blocked} blocked; launch ready: ${p.launchReady == null ? "not assessed" : p.launchReady ? "yes" : "no"}.` : "No build project yet.",
      followUps, conflicts: [],
      evidence: { basis: [`${total} task record(s)`, p.launchReady == null ? "no launch assessment" : "latest launch assessment"], excluded: [] },
    };
  },
};

const gtmStrategist: AgentProfile = {
  key: "gtm_strategy",
  version: 1,
  contract: {
    objective: "Review a venture's go-to-market and revenue plan against recorded experiment results and recommend the next experiment.",
    inputContract: ["a venture", "grant: venture.gtm"],
    outputSchema: ["hasPlan, channels, revenueModels, experiments by status, withResults"],
    escalation: ["an experiment needs spending or external execution", "revenue assumptions have no recorded result behind them"],
    quality: [...QUALITY_BASE, "revenue figures are assumptions unless a recorded result is cited", "never proposes contacting customers or spending: those need a person's approval"],
  },
  title: "GTM and revenue strategist",
  description: "Reads the GTM plan, channels, revenue models and growth experiments of a venture and names what is unvalidated.",
  tools: ["subject.read", "venture.gtm"],
  delegatesTo: [],
  subjects: ["venture"],
  defaultCriteria: [{ kind: "tool_ok", tool: "venture.gtm" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: () => [tool("venture.gtm", "Read GTM plan, channels, revenue models and experiments")],
  synthesize(_m, o) {
    const g = o["venture.gtm"] ?? {};
    const withResults = num(g.experimentsWithResults), experiments = num(g.experiments);
    const followUps: FollowUp[] = [];
    if (!g.hasPlan) followUps.push(fu("Draft a GTM plan", "No GTM plan is recorded for this venture."));
    if (!num(g.revenueModels)) followUps.push(fu("Model revenue", "No revenue model is recorded. Add one with explicit assumptions."));
    if (experiments && !withResults) followUps.push(fu("Record experiment results", `${experiments} growth experiment(s) have no recorded results; revenue assumptions remain unvalidated.`, "high"));
    return {
      result: { hasPlan: !!g.hasPlan, channels: num(g.channels), revenueModels: num(g.revenueModels), experiments, experimentsWithResults: withResults, byStatus: g.experimentsByStatus ?? {} },
      summary: `GTM plan: ${g.hasPlan ? "recorded" : "missing"}; ${num(g.channels)} channel assessment(s); ${num(g.revenueModels)} revenue model(s); ${experiments} experiment(s), ${withResults} with results.`,
      followUps, conflicts: [],
      evidence: { basis: [`${withResults} experiment result(s)`], excluded: ["revenue model inputs (assumptions, not evidence)"] },
    };
  },
};


// ---------------------------------------------------------------------------
// Discovery agents (Stage C) — candidates from continuous discovery
// ---------------------------------------------------------------------------
const customerProblem: AgentProfile = {
  key: "customer_problem",
  version: 1,
  contract: {
    objective: "Describe the customer problem behind a discovery candidate from its sourced quotes: who has it, how it shows up, and what is still unknown.",
    inputContract: ["a discovery candidate", "grants: candidate.read, candidate.evidence (candidate.demand when assessed)"],
    outputSchema: ["segment, signalTypes, quotes (with links), independentOrigins, unknowns", "demand: complaints vs buying intent, severity, workarounds, buyer roles, demand-evidence band"],
    escalation: ["no consistent segment", "fewer than two independent origins"],
    quality: [...QUALITY_BASE, "never invents interviews, quotes or customers; quotes are verbatim with links"],
  },
  title: "Customer problem agent",
  description: "Describes the problem behind a discovery candidate from verbatim, linked quotes and names what is unknown about the customer.",
  tools: ["candidate.read", "candidate.evidence", "candidate.demand"],
  delegatesTo: [],
  subjects: ["candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "candidate.read" }, { kind: "tool_ok", tool: "candidate.evidence" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: (m) => [tool("candidate.read", "Read the candidate"), tool("candidate.evidence", "Read the sourced quotes"), ...(m.permissions.includes("candidate.demand") ? [tool("candidate.demand", "Read complaints, workarounds and buying intent separately")] : [])],
  synthesize(_m, o) {
    const c = o["candidate.read"] ?? {}, e = o["candidate.evidence"] ?? {}, d = o["candidate.demand"] ?? {};
    const demand = d.assessed ? { band: (d.score as { band?: string })?.band ?? null, complaintVsIntent: d.complaintVsIntent ?? null, severity: d.severity ?? null, workarounds: d.workarounds ?? null, buyerIdentity: d.buyerIdentity ?? null } : null;
    const segment = (c.targetCustomer as string | null) ?? null;
    const origins = num(e.independentOrigins);
    const followUps: FollowUp[] = [];
    if (!segment) followUps.push(fu("Identify the customer", "The sources do not name one segment consistently. Research which customers experience this most.", "high"));
    if (origins < 2) followUps.push(fu("Find independent sources", "Fewer than two independent origins describe this problem."));
    followUps.push(fu("Plan problem interviews", `Interview 5–10 ${segment ?? "affected people"} to test whether the problem is real and costly. Needs your approval; no one has been contacted.`, "normal"));
    return {
      result: { segment, signalTypes: c.signalTypes ?? [], quotes: e.quotes ?? [], independentOrigins: origins, unknowns: c.missingInformation ?? [], demand },
      summary: `${segment ? `Segment: ${segment}.` : "Segment unknown."} ${origins} independent origin(s) describe ${Array.isArray(c.signalTypes) && c.signalTypes.length ? (c.signalTypes as { label: string }[]).slice(0, 2).map((x) => x.label.toLowerCase()).join(" and ") : "the problem"}.${demand ? ` Demand evidence: ${demand.band}${(demand.complaintVsIntent as { intentOrigins?: number } | null)?.intentOrigins ? "" : " (complaints only; no buying intent observed)"}.` : ""} No customer has been interviewed.`,
      followUps, conflicts: [],
      evidence: { basis: [`${num(e.findings)} sourced quote(s)`], excluded: ["simulated and instruction-like items"] },
    };
  },
};

const marketAnalysis: AgentProfile = {
  key: "market_analysis",
  version: 2,
  contract: {
    objective: "Report the market behind a discovery candidate from published public statistics and sourced signals, as separate measurements, and say which are unknown.",
    inputContract: ["a discovery candidate", "grants: candidate.market, candidate.market_data"],
    outputSchema: ["industry codes and fit, establishments, potential customers, growth, fragmentation, federal spend, regulation — each with source and vintage", "unknown measurements", "gaps"],
    escalation: ["market size or willingness to pay is asserted without a source", "the segment cannot be mapped to an industry classification"],
    quality: [...QUALITY_BASE, "mention counts are never presented as demand", "market sizes are never estimated without a cited statistical source", "every figure states its dataset and vintage"],
    deliverables: ["the customer population from a named public dataset", "what the data cannot say (private spend, adoption)"],
  },
  title: "Market research agent",
  description: "Reports industry size, potential customers, growth, fragmentation, federal spend and regulatory activity from public datasets, plus the discovery signals. Unknown stays unknown.",
  tools: ["candidate.market", "candidate.market_data"],
  delegatesTo: [],
  subjects: ["candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "candidate.market" }],
  defaultBudget: { maxToolCalls: 3, maxChildren: 0 },
  plan: (m) => [tool("candidate.market", "Read the separate market measurements"), ...(m.permissions.includes("candidate.market_data") ? [tool("candidate.market_data", "Read the published statistics behind the market")] : [])],
  synthesize(_m, o) {
    const m = o["candidate.market"] ?? {};
    const d = o["candidate.market_data"] ?? {};
    const val = (k: string) => (m[k] as { value?: unknown } | undefined)?.value ?? null;
    const fv = (k: string) => (d[k] as { value?: unknown } | undefined)?.value ?? null;
    const customers = fv("potentialCustomers") as number | null;
    const gaps = (Array.isArray(d.gaps) ? d.gaps : []) as string[];
    const unknown = ["existingSpending", "willingnessToPay", "competitiveIntensity"].filter((k) => val(k) == null).concat(customers == null ? ["potentialCustomers"] : []);
    const followUps: FollowUp[] = [];
    if (!d.assessed) followUps.push(fu("Assess the market", "The candidate has no market assessment yet. Queue an assessment so public statistics are retrieved.", "normal"));
    else if (customers == null) followUps.push(fu("Size the customer population", gaps[0] ?? "No public statistic covers this segment yet. Map it to an industry classification or enter a sourced count.", "normal"));
    const codes = (d.industry as { codes?: { code: string; title: string | null }[] } | undefined)?.codes ?? [];
    return {
      result: { measurements: m, publicData: d.assessed ? { codes, potentialCustomers: customers, establishments: fv("establishments"), growthPct: fv("growthPct"), fragmentation: fv("fragmentation"), federalObligationsUsd: fv("federalObligationsUsd"), sources: d.sources ?? [] } : null, unknown, gaps },
      summary: d.assessed
        ? `${customers != null ? `${customers.toLocaleString("en-US")} potential customer establishments (${codes.map((c) => c.title ?? c.code).slice(0, 2).join(", ")}; published data)` : "Potential customers unknown"}; growth ${fv("growthPct") ?? "unknown"}%; private spend unknown; willingness to pay ${val("willingnessToPay") ?? "unknown"}.`
        : `Frequency ${val("frequency") ?? "?"} (mentions, not demand); ${val("independentSources") ?? "?"} independent source(s); market not yet assessed.`,
      followUps, conflicts: [],
      evidence: { basis: ["discovery signal metrics with their stated basis", ...(Array.isArray(d.sources) ? (d.sources as { dataset: string; vintage: string }[]).map((x) => `${x.dataset} ${x.vintage}`) : [])], excluded: ["mention counts as demand"] },
    };
  },
};

const financialAnalyst: AgentProfile = {
  key: "financial_analyst",
  version: 1,
  contract: {
    objective: "Work out what a discovery candidate could realistically earn and cost, bottom-up, and say which inputs are assumptions and which are missing.",
    inputContract: ["a discovery candidate", "grant: candidate.sizing"],
    outputSchema: ["customers (total, serviceable), contract value and its source, TAM/SAM when both inputs are known, SOM scenarios labelled assumptions, gross margin planning range, acquisition, time to revenue, capital, complexity"],
    escalation: ["revenue is sized from an untested price only", "no contract value is known"],
    quality: [...QUALITY_BASE, "never presents a scenario as a forecast", "revenue needs a sourced customer count and a sourced or person-entered price", "gross margin is a planning range, not evidence"],
    deliverables: ["a bottom-up revenue range or the reason it cannot be computed", "the single most useful missing input"],
  },
  title: "Financial analyst",
  description: "Sizes revenue bottom-up from published customer counts and observed prices, and states capital, margin and time to revenue as labelled heuristics.",
  tools: ["candidate.sizing"],
  delegatesTo: [],
  subjects: ["candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "candidate.sizing" }],
  defaultBudget: { maxToolCalls: 2, maxChildren: 0 },
  plan: () => [tool("candidate.sizing", "Read the bottom-up sizing and unit economics")],
  synthesize(_m, o) {
    const z = o["candidate.sizing"] ?? {};
    if (!z.assessed) return { result: { assessed: false }, summary: "Not sized yet: the candidate has no assessment.", followUps: [fu("Assess the candidate", "Queue an assessment before any revenue or cost is discussed.")], conflicts: [], evidence: { basis: [], excluded: [] } };
    const acv = (z.acv ?? {}) as { valueUsd: number | null; source: string | null };
    const sam = (z.samUsd as { value?: number | null } | undefined)?.value ?? null;
    const scen = (z.somScenarios as { scenarios?: { name: string; revenueUsd: number | null }[] } | null)?.scenarios ?? [];
    const band = (k: string) => (z[k] as { band?: string } | undefined)?.band ?? "unknown";
    const followUps: FollowUp[] = [];
    if (acv.valueUsd == null) followUps.push(fu("Find real prices", "No competitor price or stated price is recorded. Record what alternatives charge (with links) or enter a contract value as an assumption.", "high"));
    else if (acv.source !== "competitor_price") followUps.push(fu("Test pricing", `The contract value comes from ${String(acv.source).replace(/_/g, " ")}, not an observed competitor price. A pricing experiment (needs approval) would test it.`, "normal"));
    const money = (n: number | null | undefined) => (n == null ? "unknown" : `$${Math.round(n).toLocaleString("en-US")}`);
    return {
      result: { acv, samUsd: sam, scenarios: scen, grossMargin: z.grossMargin ?? null, acquisition: band("acquisitionDifficulty"), timeToRevenue: band("timeToFirstRevenue"), capital: band("capitalRequirements"), complexity: band("operationalComplexity"), caveats: z.caveats ?? [] },
      summary: `Contract value ${money(acv.valueUsd)}${acv.source ? ` (${String(acv.source).replace(/_/g, " ")})` : ""}; serviceable market ${money(sam)}${scen.length ? `; scenarios ${scen.map((x) => `${x.name} ${money(x.revenueUsd)}`).join(", ")} (assumptions, not forecasts)` : ""}. Capital ${band("capitalRequirements")}, time to first revenue ${band("timeToFirstRevenue")}.`,
      followUps, conflicts: [],
      evidence: { basis: ["published customer counts", acv.source ? `contract value: ${acv.source}` : "no contract value"], excluded: ["scenarios as forecasts"] },
    };
  },
};

// ---------------------------------------------------------------------------
// Stage E: validation specialists (read and draft only; never contact anyone)
// ---------------------------------------------------------------------------
const QUALITY_VALIDATION = [...QUALITY_BASE, "never invents interviews, customers, quotes, prices or commitments", "stated interest is never reported as purchase intent", "uncertainty and conflicts are reported, not resolved silently"];
const vSpecialist = (key: string, title: string, description: string, objective: string, tools: string[], outputSchema: string[], escalation: string[],
  synthesize: AgentProfile["synthesize"], plan?: AgentProfile["plan"]): AgentProfile => ({
  key, version: 1, title, description, tools, delegatesTo: [], subjects: ["candidate"],
  contract: { objective, inputContract: ["a candidate in validation", `grants: ${tools.join(", ")}`], outputSchema, escalation, quality: QUALITY_VALIDATION },
  defaultCriteria: [{ kind: "tool_ok", tool: tools[0] }], defaultBudget: { maxToolCalls: tools.length + 1, maxChildren: 0 },
  plan: plan ?? ((m) => tools.filter((t) => m.permissions.includes(t)).map((t) => tool(t, toolSpec(t)?.label ?? t))),
  synthesize,
});
const notIn = (x: Record<string, unknown>) => x.inValidation === false;
const skip = (what: string) => ({ result: { inValidation: false }, summary: `Not in validation: no ${what} exists yet.`, followUps: [fu("Start validation", "A person puts the candidate under validation to prepare the programme. Nothing is sent.")], conflicts: [], evidence: { basis: [], excluded: [] } });

const customerDiscovery = vSpecialist("customer_discovery", "Customer discovery agent",
  "Reads the ideal customer profile and problem hypotheses, tracks interview coverage against the sample plan, and says who to interview next. Never contacts anyone.",
  "Track the customer discovery programme for a candidate: who the customer is (facts vs assumptions), which hypotheses remain untested, and how far interviews have come.",
  ["validation.programme", "validation.interviews"], ["icp facts and assumptions", "untested hypotheses", "accounts interviewed vs target"], ["fewer than 8 accounts interviewed", "ICP fields are mostly assumptions"],
  (_m, o) => {
    const p = o["validation.programme"] ?? {}, iv = o["validation.interviews"] ?? {};
    if (notIn(p)) return skip("programme");
    const icp = (p.icp ?? {}) as Record<string, { basis: string }>;
    const assumed = Object.entries(icp).filter(([, f]) => f.basis !== "fact").map(([k]) => k);
    const target = (p.sample as { target?: number; minimumAccounts?: number } | null)?.minimumAccounts ?? 8;
    const accounts = num(iv.accounts);
    const followUps: FollowUp[] = [];
    if (accounts < target) followUps.push(fu("Hold more interviews", `${accounts} of at least ${target} accounts interviewed. A person schedules them through their own network; nothing is sent by VentureOS.`, "high"));
    if (assumed.length) followUps.push(fu("Confirm the customer profile", `Still assumptions: ${assumed.slice(0, 5).join(", ").replace(/_/g, " ")}.`));
    return { result: { assumedIcpFields: assumed, hypotheses: p.hypotheses ?? [], interviews: num(iv.interviews), accounts, target, problemConfirmed: iv.problemConfirmed ?? {} },
      summary: `${accounts}/${target} accounts interviewed; ${assumed.length} of ${Object.keys(icp).length} profile fields are assumptions.`, followUps, conflicts: [],
      evidence: { basis: [`${num(iv.interviews)} recorded interview(s)`], excluded: ["contact details"] } };
  });

const customerResearch = vSpecialist("customer_research", "Customer research agent",
  "Classifies every claim about the candidate by evidence strength and reports duplicates, conflicts, stale and unsupported claims.",
  "Audit the evidence behind a candidate in validation: classify claims, detect copies of the same source, contradictions, stale items and unsupported claims.",
  ["validation.evidence"], ["claims by class", "duplicates, conflicts, stale, unsupported"], ["a blocking conflict exists", "no first-hand evidence"],
  (_m, o) => {
    const e = o["validation.evidence"] ?? {};
    if (notIn(e)) return skip("evidence review");
    const conflicts = (e.conflicts ?? []) as { topic: string; blocking: boolean }[];
    const followUps: FollowUp[] = [];
    if (!e.firstHandEvidence) followUps.push(fu("Gather first-hand evidence", "Every claim rests on public discussion or published statistics. Public discussion is not validation.", "high"));
    for (const c of conflicts.filter((x) => x.blocking)) followUps.push(fu(`Resolve: ${c.topic}`, "The evidence disagrees; a person reviews it before selection.", "high"));
    return { result: { counts: e.counts, claims: e.claims, conflicts, duplicates: e.duplicates, stale: e.stale, unsupported: e.unsupported, firstHandEvidence: e.firstHandEvidence },
      summary: `${num(e.independentPublicSources)} independent public source(s); first-hand evidence ${e.firstHandEvidence ? "present" : "absent"}; ${conflicts.length} conflict(s), ${num(e.duplicates)} duplicate(s), ${num(e.stale)} stale.`,
      followUps, conflicts: [], evidence: { basis: ["evidence register"], excluded: ["duplicates counted once"] } };
  });

const wtpAnalyst = vSpecialist("wtp_analyst", "Willingness-to-pay analyst",
  "Reads the willingness-to-pay ladder and keeps interest, statements, letters of intent, agreements, deposits and revenue distinct.",
  "Report how strong the evidence of payment is for a candidate, from interest to money received, and what is missing.",
  ["validation.wtp"], ["strength", "ladder", "factors", "committed and paid amounts", "caveats"], ["only stated interest exists", "stated price below the contract value used for sizing"],
  (_m, o) => {
    const w = o["validation.wtp"] ?? {};
    if (notIn(w)) return skip("willingness-to-pay evidence");
    const strength = String(w.strength);
    const followUps: FollowUp[] = [];
    if (["none", "public_statements_only", "interest", "stated"].includes(strength)) followUps.push(fu("Seek a written commitment", "No letter of intent or stronger exists. Stated interest is not purchase intent. An LOI request needs approval.", "high"));
    return { result: { strength, ladder: w.ladder, factors: w.factors, committedUsdPerYear: w.committedUsdPerYear, paidUsd: w.paidUsd, caveats: w.caveats },
      summary: `${String(w.summary ?? strength)}. Committed $${num(w.committedUsdPerYear).toLocaleString("en-US")}/yr; paid $${num(w.paidUsd).toLocaleString("en-US")}.`,
      followUps, conflicts: [], evidence: { basis: ["commercial evidence records", "interviews"], excluded: ["stated interest as purchase intent"] } };
  });

const competitiveValidation = vSpecialist("competitive_validation", "Competitive validation agent",
  "Maps direct, indirect, manual, internal-build, substitute, open-source and emerging alternatives with sourced pricing only.",
  "Validate the competitive picture for a candidate across all seven categories and list what is unknown.",
  ["validation.competition"], ["cards by category", "missing categories", "unknowns", "differentiation"], ["no alternatives recorded", "pricing unknown for every direct competitor"],
  (_m, o) => {
    const c = o["validation.competition"] ?? {};
    if (notIn(c)) return skip("competitive record");
    const missing = (c.missingCategories ?? []) as string[];
    const followUps: FollowUp[] = missing.length ? [fu("Research missing alternatives", `Nothing recorded for: ${missing.join(", ").replace(/_/g, " ")}. Record only what a source shows.`)] : [];
    return { result: { cards: c.cards, byCategory: c.byCategory, missingCategories: missing, intensity: c.intensity, differentiation: c.differentiation },
      summary: `${(c.cards as unknown[] | undefined)?.length ?? 0} alternative(s) recorded; ${missing.length} of 7 categories empty; intensity ${String((c.intensity as { band?: string } | undefined)?.band ?? c.intensity ?? "unknown")}.`,
      followUps, conflicts: [], evidence: { basis: ["competitor entries with sources"], excluded: ["unsourced prices"] } };
  });

const experimentDesign = vSpecialist("experiment_design", "Experiment design agent",
  "Drafts the next $0 validation experiments with hypotheses, sample sizes, thresholds and approval gates. Prepares; never executes.",
  "Design the next validation experiments for a candidate, at $0, with success and failure thresholds and the approvals each needs.",
  ["validation.experiments"], ["existing experiments", "recommended plans with gates"], ["a recommended experiment needs external contact, publishing, spending, commitments or personal data"],
  (_m, o) => {
    const x = o["validation.experiments"] ?? {};
    if (notIn(x)) return skip("experiment");
    const plans = (x.recommended ?? []) as { title: string; gates: string[] }[];
    const followUps = plans.map((p) => fu(`Prepare: ${p.title}`, p.gates.length ? `Needs approval before it runs: ${p.gates.join(", ").replace(/_/g, " ")}.` : "No approval gate; a person runs it."));
    return { result: { existing: x.existing, recommended: plans, draftOnly: true }, summary: `${plans.length} experiment(s) drafted at $0; ${plans.filter((p) => p.gates.length).length} need approval before running.`, followUps, conflicts: [], evidence: { basis: ["validation status"], excluded: [] } };
  });

const commercialDueDiligence = vSpecialist("commercial_due_diligence", "Commercial due diligence agent",
  "Checks the commercial case: sizing inputs against first-hand willingness to pay, and flags where the revenue case rests on assumptions.",
  "Test whether a candidate's commercial case holds once first-hand willingness-to-pay evidence is set against the sizing assumptions.",
  ["candidate.sizing", "validation.wtp"], ["contract value vs stated or committed prices", "revenue case basis"], ["stated prices fall well below the contract value used for sizing", "revenue sized from an untested price"],
  (_m, o) => {
    const z = o["candidate.sizing"] ?? {}, w = o["validation.wtp"] ?? {};
    const acv = (z.acv ?? {}) as { valueUsd?: number | null; source?: string | null };
    const conflicts: Conflict[] = [];
    const committed = num(w.committedUsdPerYear);
    const stated = ((w.factors as { key: string; value?: number | null }[] | undefined) ?? []).find((f) => f.key === "stated_wtp")?.value ?? null;
    if (acv.valueUsd && stated != null && stated > 0 && stated < acv.valueUsd / 3) {
      conflicts.push({ topic: "Is the contract value realistic?", positions: [{ agent: "financial_analyst", position: `sizing uses $${Math.round(acv.valueUsd)}/yr` }, { agent: "wtp_analyst", position: `customers state about $${Math.round(stated)}/yr` }] });
    }
    return { result: { acv, committedUsdPerYear: committed, statedUsdPerYear: stated, wtpStrength: w.strength ?? null, basis: acv.source ?? null },
      summary: `Sizing uses ${acv.valueUsd ? `$${Math.round(acv.valueUsd).toLocaleString("en-US")}/yr (${String(acv.source).replace(/_/g, " ")})` : "no contract value"}; first-hand: ${String(w.strength ?? "none")}, committed $${committed.toLocaleString("en-US")}/yr.`,
      followUps: committed ? [] : [fu("Ground the revenue case", "No committed revenue exists; every revenue figure is a scenario.")], conflicts, evidence: { basis: ["assessment sizing", "commercial evidence"], excluded: ["scenarios as forecasts"] } };
  });

const ventureSelection = vSpecialist("venture_selection", "Venture selection analyst",
  "Scores a candidate on the 17 selection criteria, checks the six pilot gates, and compares the candidates in validation. May recommend none.",
  "Say whether a candidate is ready for a pilot, how it compares with the other candidates in validation, and why — or that none is ready.",
  ["validation.selection"], ["readiness, gates, blockers", "criteria with their source", "portfolio comparison"], ["a pilot is recommended (an admin decides)", "no candidate is ready"],
  (_m, o) => {
    const x = o["validation.selection"] ?? {};
    if (notIn(x)) return skip("selection score");
    const port = (x.portfolio ?? {}) as { outcome?: string; recommended?: string | null; noneReadyReason?: string | null; compared?: number };
    const blockers = (x.blockers ?? []) as string[];
    return { result: { readiness: x.readiness, weighted: x.weighted, gates: x.gates, blockers, criteria: x.criteria, portfolio: port, draftOnly: true },
      summary: `Readiness: ${String(x.readiness).replace(/_/g, " ")}${blockers.length ? ` (${blockers.length} gate(s) unmet)` : ""}. Portfolio of ${port.compared ?? 0}: ${port.outcome === "pilot_recommended" ? `pilot recommended — "${port.recommended}" (an admin decides)` : "no candidate ready for a pilot"}.`,
      followUps: blockers.slice(0, 3).map((b) => fu("Close a pilot gate", b, "high")), conflicts: [], evidence: { basis: ["selection criteria", "pilot gates"], excluded: ["heuristics as evidence"] } };
  });

const VALIDATION_SPECIALISTS = [customerDiscovery, customerResearch, wtpAnalyst, competitiveValidation, experimentDesign, commercialDueDiligence, ventureSelection];
/** Objectives that put the Opportunity analyst in validation mode. */
export const VALIDATION_OBJECTIVE_PREFIX = "Validate";
/** Child budget for a mission: the analyst in validation mode delegates to all seven specialists. */
export const maxChildrenFor = (p: AgentProfile, objective: string) =>
  p.key === "opportunity_analyst" && objective.startsWith(VALIDATION_OBJECTIVE_PREFIX) ? VALIDATION_SPECIALISTS.length : p.defaultBudget.maxChildren;

const opportunityAnalyst: AgentProfile = {
  key: "opportunity_analyst",
  version: 1,
  contract: {
    objective: "Analyse a discovery candidate end to end: delegate the customer problem, market, competitor map, financials, evidence audit and decision draft, reconcile them, and say what to research next.",
    inputContract: ["a discovery candidate", "grants for the delegated agents' candidate tools"],
    outputSchema: ["problem, market, competitors, financials, evidence, decision, tier, nextResearch, children"],
    escalation: ["delegated results conflict", "a consequential decision (build, abandon) is drafted", "evidence is insufficient"],
    quality: [...QUALITY_BASE, "no customer interviews, sales, demand, market size or validation results are invented"],
  },
  title: "Opportunity analyst",
  description: "Coordinates the analysis of a discovery candidate and reconciles the specialists. A person decides; promotion needs an approval.",
  tools: ["candidate.read", "candidate.evidence", "candidate.market", "candidate.market_data", "candidate.demand", "candidate.sizing", "candidate.competitors", "candidate.assess",
    "validation.programme", "validation.interviews", "validation.evidence", "validation.wtp", "validation.competition", "validation.experiments", "validation.selection"],
  delegatesTo: ["customer_problem", "market_analysis", "competitor_intelligence", "financial_analyst", "market_research", "opportunity_scoring", ...VALIDATION_SPECIALISTS.map((p) => p.key)],
  subjects: ["candidate"],
  defaultCriteria: [{ kind: "tool_ok", tool: "candidate.read" }, { kind: "children_succeeded" }, { kind: "children_agree" }],
  defaultBudget: { maxToolCalls: 6, maxChildren: 6 },
  plan(m: MissionView, ctx: MissionContext) {
    const t = title(ctx);
    const calls: PlannedCall[] = [tool("candidate.read", "Read the candidate")];
    const sub = (agent: string, objective: string, tools: string[], criteria: Criterion[]) => {
      if (tools.every((x) => m.permissions.includes(x))) calls.push({ kind: "delegate", agent, objective, tools, criteria, maxToolCalls: Math.min(3, m.maxToolCalls), purpose: objective });
    };
    const opt = (xs: string[]) => xs.filter((x) => m.permissions.includes(x));
    if (m.objective.startsWith(VALIDATION_OBJECTIVE_PREFIX)) {
      // Validation mode: the seven Stage E specialists (read and draft only).
      for (const p of VALIDATION_SPECIALISTS) sub(p.key, `${p.contract.objective.split(":")[0].replace(/ for a candidate.*$/, "")} — "${t}"`.slice(0, 500), p.tools, p.defaultCriteria);
      return calls;
    }
    sub("customer_problem", `Describe the customer problem behind "${t}"`, ["candidate.read", "candidate.evidence", ...opt(["candidate.demand"])], customerProblem.defaultCriteria);
    sub("market_analysis", `Report the market for "${t}" from public data`, ["candidate.market", ...opt(["candidate.market_data"])], marketAnalysis.defaultCriteria);
    sub("competitor_intelligence", `Map the organizations already in the space of "${t}"`, ["candidate.competitors"], [{ kind: "tool_ok", tool: "candidate.competitors" }]);
    sub("financial_analyst", `Size "${t}" bottom-up: customers, price, revenue range, cost to build and run`, ["candidate.sizing"], financialAnalyst.defaultCriteria);
    sub("market_research", `Audit the evidence behind "${t}"`, ["candidate.evidence"], [{ kind: "tool_ok", tool: "candidate.evidence" }]);
    sub("opportunity_scoring", `Draft a decision for "${t}"`, ["candidate.assess"], [{ kind: "tool_ok", tool: "candidate.assess" }]);
    return calls;
  },
  synthesize(m, o, children) {
    const by = (k: string) => children.find((c) => c.agentKey === k);
    if (m.objective.startsWith(VALIDATION_OBJECTIVE_PREFIX)) return synthesizeValidation(o, children);
    const audit = by("market_research"), dec = by("opportunity_scoring");
    const conflicts: Conflict[] = [];
    const decision = String(dec?.result.decision ?? "");
    if (audit?.status === "succeeded" && dec?.status === "succeeded" && String(audit.result.verdict) === "insufficient" && (decision === "build" || decision === "validate")) {
      conflicts.push({ topic: "Is the evidence strong enough to act?", positions: [{ agent: "market_research", position: "evidence insufficient" }, { agent: "opportunity_scoring", position: `drafts ${decision}` }] });
    }
    const seen = new Set<string>();
    const followUps = children.flatMap((c) => c.followUps).filter((f) => (seen.has(f.title) ? false : (seen.add(f.title), true))).slice(0, 10);
    const c = o["candidate.read"] ?? {};
    return {
      result: {
        candidate: { title: c.title ?? null, status: c.status ?? null, industry: c.industry ?? null },
        problem: by("customer_problem")?.result ?? null, market: by("market_analysis")?.result ?? null, competitors: by("competitor_intelligence")?.result ?? null, financials: by("financial_analyst")?.result ?? null,
        tier: (dec?.result.tier as Record<string, unknown> | null | undefined) ?? null,
        evidence: audit?.result ?? null, decision: dec?.result ?? null, nextResearch: followUps.slice(0, 3).map((f) => f.title),
        children: children.map((x) => ({ id: x.id, agent: x.agentKey, status: x.status })),
      },
      summary: [
        audit ? `Evidence: ${audit.status === "succeeded" ? String(audit.result.verdict) : audit.status}` : null,
        dec ? `Draft: ${dec.status === "succeeded" ? decision || "none" : dec.status}` : null,
        conflicts.length ? `${conflicts.length} conflict(s) for a person` : null,
      ].filter(Boolean).join(" · ") + ". Nothing is decided until a person reviews it.",
      followUps, conflicts,
      evidence: { basis: children.map((x) => `${x.agentKey} (${x.status})`), excluded: ["simulated and instruction-like items"] },
    };
  },
};

/** Validation mode: reconcile the seven specialists; disagreements go to a person. */
function synthesizeValidation(o: Record<string, Record<string, unknown>>, children: ChildOutcome[]): ReturnType<AgentProfile["synthesize"]> {
  const by = (k: string) => children.find((c) => c.agentKey === k);
  const sel = by("venture_selection"), wtp = by("wtp_analyst"), research = by("customer_research"), dd = by("commercial_due_diligence");
  const conflicts: Conflict[] = [];
  const readiness = String(sel?.result.readiness ?? "");
  const strength = String(wtp?.result.strength ?? "");
  if (readiness === "ready_for_pilot" && ["none", "public_statements_only", "interest", "stated"].includes(strength)) {
    conflicts.push({ topic: "Is there purchase intent?", positions: [{ agent: "venture_selection", position: "ready for a pilot" }, { agent: "wtp_analyst", position: `only ${strength.replace(/_/g, " ")} evidence` }] });
  }
  const blocking = ((research?.result.conflicts ?? []) as { topic: string; blocking: boolean }[]).filter((x) => x.blocking);
  if (readiness === "ready_for_pilot" && blocking.length) {
    conflicts.push({ topic: "Does the evidence agree?", positions: [{ agent: "venture_selection", position: "ready for a pilot" }, { agent: "customer_research", position: `blocking conflict: ${blocking[0].topic}` }] });
  }
  for (const c of children) if (c.status === "escalated" && c.escalationReason?.startsWith("Delegated results conflict")) conflicts.push({ topic: `${c.agentKey} escalated`, positions: [{ agent: c.agentKey, position: c.escalationReason.slice(0, 300) }] });
  const seen = new Set<string>();
  const followUps = children.flatMap((c) => c.followUps).filter((f) => (seen.has(f.title) ? false : (seen.add(f.title), true))).slice(0, 10);
  const c = o["candidate.read"] ?? {};
  return {
    result: {
      mode: "validation", candidate: { title: c.title ?? null, status: c.status ?? null },
      discovery: by("customer_discovery")?.result ?? null, evidence: research?.result ?? null, willingnessToPay: wtp?.result ?? null, competition: by("competitive_validation")?.result ?? null,
      experiments: by("experiment_design")?.result ?? null, commercial: dd?.result ?? null, selection: sel?.result ?? null,
      nextSteps: followUps.slice(0, 3).map((f) => f.title), children: children.map((x) => ({ id: x.id, agent: x.agentKey, status: x.status })),
    },
    summary: [sel ? `Readiness: ${readiness.replace(/_/g, " ") || sel.status}` : null, wtp ? `Payment evidence: ${strength.replace(/_/g, " ") || wtp.status}` : null,
      conflicts.length ? `${conflicts.length} disagreement(s) for a person` : null].filter(Boolean).join(" · ") + ". An admin selects; nothing is contacted, published or spent.",
    followUps, conflicts,
    evidence: { basis: children.map((x) => `${x.agentKey} (${x.status})`), excluded: ["contact details", "stated interest as purchase intent", "simulated records"] },
  };
}

/** The Discovery Lead runs discovery cycles (as the agent of their background jobs); it is not started as a mission. */
export const DISCOVERY_LEAD = {
  key: "discovery_lead",
  title: "Discovery lead",
  description: "Runs each discovery cycle on the background worker: selects due sources, retrieves, normalizes, deduplicates, extracts signals, creates evidence records and candidates, and queues an assessment for each new or refreshed candidate.",
  runsAs: "discovery cycle jobs (discovery_retrieve → discovery_analyze → discovery_synthesize)",
} as const;

/** The Market assessor computes each candidate's assessment (as the agent of its background jobs); it is not started as a mission. */
export const MARKET_ASSESSOR = {
  key: "market_assessor",
  title: "Market assessor",
  description: "Retrieves the public statistics a candidate needs (Census County Business Patterns, USAspending, Federal Register, SEC), then computes market, demand, competition, sizing, the commercial score and the priority tier deterministically, and queues the Opportunity analyst mission.",
  runsAs: "assessment jobs (assessment_retrieve → assessment_compute)",
} as const;

export const PROFILES: readonly AgentProfile[] = Object.freeze([validationLead, evidenceAuditor, competitorMapper, decisionAnalyst, productLead, gtmStrategist, opportunityAnalyst, customerProblem, marketAnalysis, financialAnalyst, ...VALIDATION_SPECIALISTS]);
export const agentProfile = (key: string) => PROFILES.find((p) => p.key === key);
/** Profiles a person may start a mission with (the others are reached by delegation too). */
export const STARTABLE_PROFILES = PROFILES.map((p) => p.key);
