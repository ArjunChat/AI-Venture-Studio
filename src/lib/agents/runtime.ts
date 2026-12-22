/**
 * Agent operating system — the standard execution contract (pure).
 *
 * Every agent mission runs through the same thirteen steps:
 *
 *   1 objective    understand what is asked
 *   2 context      load the subject it works on
 *   3 history      retrieve earlier missions on the same subject
 *   4 tools        determine the tools it may use (agent capabilities ∩ grants)
 *   5 permission   check every planned call: granted, internal, role allows it
 *   6 plan         break the work into tool calls and delegations (subtasks)
 *   7 execute      run them within the mission budget
 *   8 evaluate     check the completion criteria
 *   9 evidence     record what the result rests on (and what it does not)
 *  10 records      persist the result and follow-up tasks
 *  11 report      write the progress report
 *  12 follow_ups   propose follow-up tasks
 *  13 escalate     hand decisions it may not make to a person
 *
 * The runtime is provider-independent. By default (reasoning mode
 * "deterministic") the planners and synthesizers in the capability registry
 * are rule-based and a mission makes NO model call. In reasoning mode "model"
 * the runtime asks env.reasoning to plan and to synthesize; a model plan is
 * held to exactly the same permission checks (step 5) and budget, and a model
 * synthesis is grounded and quality-checked before it is used. Whenever the
 * model is unavailable or refused (no catalog entry, $0 budget, limits,
 * emergency stop) the rule-based path runs and the result says so.
 * All I/O goes through RuntimeEnv, which the worker implements against the
 * database (and tests implement in memory).
 *
 * Safeguards: tools with external effects (sending, paying, deploying,
 * advertising) are never executed by an agent — a plan that needs one is
 * escalated. Tool calls and delegations are bounded by the mission budget;
 * delegation depth is bounded and children can only narrow their grants.
 */
import type { Permission } from "@/lib/auth/permissions";

export const CONTRACT_STEPS = [
  "objective", "context", "history", "tools", "permission", "plan", "execute",
  "evaluate", "evidence", "records", "report", "follow_ups", "escalate",
] as const;
export type ContractStep = (typeof CONTRACT_STEPS)[number];
export type TraceStep = ContractStep | "tool_call" | "delegate" | "reasoning";
export type StepStatus = "ok" | "skipped" | "refused" | "failed";

export const RUNTIME_VERSION = 1;
export const MAX_DEPTH = 3;

// ---------------------------------------------------------------------------
// Tools and capabilities
// ---------------------------------------------------------------------------
export type ToolEffect = "read" | "draft" | "external";

/** What a mission works on. "candidate" is a discovery opportunity candidate (Stage C). */
export type SubjectType = "opportunity" | "venture" | "candidate";

export interface ToolSpec {
  key: string;
  label: string;
  description: string;
  /** read: reads records; draft: computes a draft nobody is bound by; external: acts outside VentureOS (never run by agents). */
  effect: ToolEffect;
  /** Role permissions the person who queued the mission must hold. */
  requires: Permission[];
  subjects: SubjectType[];
}

export type Criterion =
  | { kind: "tool_ok"; tool: string }
  | { kind: "min_sourced_evidence"; n: number }
  | { kind: "children_succeeded" }
  | { kind: "children_agree" };

export interface FollowUp { title: string; description: string; priority: "low" | "normal" | "high" }

export type PlannedCall =
  | { kind: "tool"; tool: string; input: Record<string, unknown>; purpose: string }
  | { kind: "delegate"; agent: string; objective: string; tools: string[]; criteria: Criterion[]; maxToolCalls: number; purpose: string };

export interface MissionContext {
  subject: { type: SubjectType; id: string; title: string; status: string | null } | null;
}

export interface HistoryItem { id: string; agentKey: string; status: string; finishedAt: Date | null; summary: string | null }

export interface ChildOutcome { id: string; agentKey: string; status: string; result: Record<string, unknown>; followUps: FollowUp[]; escalationReason: string | null }

export interface Conflict { topic: string; positions: { agent: string; position: string }[] }

export interface Synthesis {
  result: Record<string, unknown>;
  summary: string;
  followUps: FollowUp[];
  conflicts: Conflict[];
  /** What the result rests on, by kind; and anything that must NOT be read as evidence. */
  evidence: { basis: string[]; excluded: string[] };
}

/** What an agent is for and how its work is judged; given to the model and shown in the UI. */
export interface AgentContract {
  objective: string;
  /** What it needs before it can work (subject, grants, records). */
  inputContract: string[];
  /** Fields of its result. */
  outputSchema: string[];
  escalation: string[];
  quality: string[];
  /** What a finished mission must deliver (quality criteria above say how well). */
  deliverables?: string[];
}

export interface AgentProfile {
  key: string;
  contract: AgentContract;
  version: number;
  title: string;
  description: string;
  /** Capability registry entry: the tools this agent may be granted. */
  tools: string[];
  /** Agents it may delegate to. */
  delegatesTo: string[];
  subjects: SubjectType[];
  defaultCriteria: Criterion[];
  defaultBudget: { maxToolCalls: number; maxChildren: number };
  plan(m: MissionView, ctx: MissionContext): PlannedCall[];
  synthesize(m: MissionView, outputs: Record<string, Record<string, unknown>>, children: ChildOutcome[]): Synthesis;
}

export interface MissionView {
  id: string;
  agentKey: string;
  objective: string;
  depth: number;
  permissions: string[];
  criteria: Criterion[];
  maxToolCalls: number;
  maxChildren: number;
  childrenSpawned: number;
  /** Plan and tool outputs stored by the start phase (resume phase only). */
  plan: PlannedCall[];
  outputs: Record<string, Record<string, unknown>>;
  /** Fixed when queued: rule-based only, or model reasoning (with rule-based fallback). */
  reasoningMode?: "deterministic" | "model";
}

// ---------------------------------------------------------------------------
// Model reasoning hooks (implemented by the worker through the AI gateway)
// ---------------------------------------------------------------------------
export type ModelPlanResult =
  | { status: "model"; calls: ({ kind: "tool"; tool: string; purpose: string } | { kind: "delegate"; agent: string; objective: string; purpose: string })[]; rationale: string; invocationId: string; model: string }
  | { status: "unavailable"; reason: string; invocationIds: string[] };

export interface ModelSynthesisResult {
  status: "model";
  /** Grounded analysis (claims retyped by grounding, never by the model alone). */
  analysis: Record<string, unknown> & { summary: string; confidence: number; escalate: { needed: boolean; reason: string | null }; nextActions: FollowUp[]; recommendation: { action: string; reasoning: string } };
  quality: { verdict: "pass" | "warn" | "fail"; failed: string[]; warned: string[] };
  invocationId: string;
  evaluationId: string;
  model: string;
}

export interface ReasoningEnv {
  plan(m: MissionView, ctx: MissionContext, profile: AgentProfile): Promise<ModelPlanResult>;
  synthesize(m: MissionView, ctx: MissionContext, profile: AgentProfile, outputs: Record<string, Record<string, unknown>>, children: ChildOutcome[], draft: Synthesis): Promise<ModelSynthesisResult | { status: "unavailable"; reason: string; invocationIds: string[] }>;
}

export interface DelegationRequest { agent: string; objective: string; tools: string[]; criteria: Criterion[]; maxToolCalls: number }

export interface RuntimeEnv {
  profile(key: string): AgentProfile | undefined;
  tool(key: string): ToolSpec | undefined;
  /** Whether the person who queued the mission currently holds the permission. */
  actorCan(p: Permission): boolean;
  context(): Promise<MissionContext>;
  history(): Promise<HistoryItem[]>;
  callTool(key: string, input: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Creates (or returns the existing) child mission; enforces the database guards. */
  delegate(req: DelegationRequest): Promise<string>;
  children(): Promise<ChildOutcome[]>;
  step(step: TraceStep, status: StepStatus, summary: string, detail?: Record<string, unknown>, toolKey?: string): Promise<void>;
  /** Present when the worker can reach the AI gateway; used only in reasoning mode "model". */
  reasoning?: ReasoningEnv;
}

export interface MissionOutcome {
  status: "succeeded" | "escalated" | "failed" | "awaiting_children";
  plan: PlannedCall[];
  outputs: Record<string, Record<string, unknown>>;
  toolCallsUsed: number;
  result: Record<string, unknown>;
  evaluation: { met: boolean; criteria: { criterion: Criterion; ok: boolean; detail: string }[] };
  report: string;
  followUps: FollowUp[];
  escalationReason: string | null;
  error: string | null;
}

// ---------------------------------------------------------------------------
// Permission check (step 5) — pure
// ---------------------------------------------------------------------------
export interface PermissionVerdict { call: PlannedCall; ok: boolean; reason: string }

export function checkCall(call: PlannedCall, m: MissionView, profile: AgentProfile, env: Pick<RuntimeEnv, "tool" | "profile" | "actorCan">): PermissionVerdict {
  if (call.kind === "delegate") {
    const child = env.profile(call.agent);
    if (!profile.delegatesTo.includes(call.agent) || !child) return { call, ok: false, reason: `${profile.key} may not delegate to ${call.agent}` };
    if (m.depth + 1 > MAX_DEPTH) return { call, ok: false, reason: `Delegation depth limit (${MAX_DEPTH}) reached` };
    const widened = call.tools.filter((t) => !m.permissions.includes(t));
    if (widened.length) return { call, ok: false, reason: `Delegation would grant tools this mission does not hold: ${widened.join(", ")}` };
    const foreign = call.tools.filter((t) => !child.tools.includes(t));
    if (foreign.length) return { call, ok: false, reason: `${call.agent} has no capability for ${foreign.join(", ")}` };
    if (call.maxToolCalls > m.maxToolCalls) return { call, ok: false, reason: "A delegated budget cannot exceed the parent's" };
    return { call, ok: true, reason: `May delegate to ${call.agent}` };
  }
  const spec = env.tool(call.tool);
  if (!spec) return { call, ok: false, reason: `Unknown tool ${call.tool}` };
  if (spec.effect === "external") return { call, ok: false, reason: `${spec.label} acts outside VentureOS: agents never do this; a person must decide` };
  if (!profile.tools.includes(call.tool)) return { call, ok: false, reason: `${profile.key} has no capability for ${call.tool}` };
  if (!m.permissions.includes(call.tool)) return { call, ok: false, reason: `${call.tool} was not granted to this mission` };
  const missing = spec.requires.filter((p) => !env.actorCan(p));
  if (missing.length) return { call, ok: false, reason: `The person who queued this mission lacks ${missing.join(", ")}` };
  return { call, ok: true, reason: `${call.tool} granted` };
}

// ---------------------------------------------------------------------------
// Evaluation (step 8) — pure
// ---------------------------------------------------------------------------
export function evaluateCriteria(criteria: Criterion[], outputs: Record<string, Record<string, unknown>>, children: ChildOutcome[], conflicts: Conflict[]): MissionOutcome["evaluation"] {
  const results = criteria.map((c) => {
    switch (c.kind) {
      case "tool_ok": return { criterion: c, ok: c.tool in outputs, detail: c.tool in outputs ? `${c.tool} ran` : `${c.tool} did not run` };
      case "min_sourced_evidence": {
        const n = Number(outputs["evidence.summary"]?.sourced ?? 0);
        return { criterion: c, ok: n >= c.n, detail: `${n} sourced evidence item(s); ${c.n} needed` };
      }
      case "children_succeeded": {
        const bad = children.filter((ch) => ch.status !== "succeeded");
        return { criterion: c, ok: children.length > 0 && bad.length === 0, detail: !children.length ? "No delegated missions" : bad.length ? `${bad.length} delegated mission(s) did not succeed: ${bad.map((b) => `${b.agentKey} ${b.status}`).join(", ")}` : `${children.length} delegated mission(s) succeeded` };
      }
      case "children_agree": return { criterion: c, ok: conflicts.length === 0, detail: conflicts.length ? `${conflicts.length} conflict(s) between delegated results` : "Delegated results agree" };
    }
  });
  return { met: results.every((r) => r.ok), criteria: results };
}

// ---------------------------------------------------------------------------
// The contract
// ---------------------------------------------------------------------------
const outcome = (o: Partial<MissionOutcome> & Pick<MissionOutcome, "status">): MissionOutcome => ({
  plan: [], outputs: {}, toolCallsUsed: 0, result: {}, evaluation: { met: false, criteria: [] }, report: "", followUps: [], escalationReason: null, error: null, ...o,
});

/**
 * Runs one phase of a mission. "start" plans and executes; if it delegated,
 * it returns awaiting_children. "resume" runs once every child has finished
 * and completes the contract from the stored plan and outputs.
 */
export async function runMission(m: MissionView, phase: "start" | "resume", env: RuntimeEnv): Promise<MissionOutcome> {
  // 1. objective
  const profile = env.profile(m.agentKey);
  if (!profile) {
    await env.step("objective", "failed", `No agent profile ${m.agentKey} in the capability registry`);
    return outcome({ status: "failed", error: `Unknown agent ${m.agentKey}`, report: `No agent profile ${m.agentKey}` });
  }
  await env.step("objective", "ok", m.objective.slice(0, 1000), { agent: profile.key, version: profile.version, phase });

  // 2. context
  const ctx = await env.context();
  if (!ctx.subject || !profile.subjects.includes(ctx.subject.type)) {
    const reason = `${profile.title} needs ${profile.subjects.join(" or ")} to work on, and none is linked`;
    await env.step("context", "refused", reason);
    return escalate(env, outcome({ status: "escalated" }), reason);
  }
  await env.step("context", "ok", `${ctx.subject.type} "${ctx.subject.title}"${ctx.subject.status ? ` (${ctx.subject.status})` : ""}`, { subject: ctx.subject });

  // 3. history
  const hist = await env.history();
  await env.step("history", "ok", hist.length ? `${hist.length} earlier mission(s) on this subject; last ${hist[0].agentKey} ${hist[0].status}` : "No earlier missions on this subject",
    { missions: hist.slice(0, 10).map((h) => ({ id: h.id, agent: h.agentKey, status: h.status })) });

  // 4. tools
  const available = profile.tools.filter((t) => m.permissions.includes(t));
  await env.step("tools", "ok", available.length ? `May use ${available.join(", ")}` : "No tools granted", { available, granted: m.permissions, capabilities: profile.tools });

  // 6 (planned first so 5 can check it). In the resume phase the stored plan is reused.
  const useModel = m.reasoningMode === "model" && !!env.reasoning;
  let plan = phase === "start" ? profile.plan(m, ctx) : m.plan;
  let planSource = "rule-based";
  if (phase === "start" && useModel) {
    const mp = await env.reasoning!.plan(m, ctx, profile);
    if (mp.status === "model") {
      const proposed = fromModelPlan(mp.calls, m, profile, env);
      const bad = proposed.map((c) => checkCall(c, m, profile, env)).filter((v) => !v.ok);
      if (!proposed.length) {
        await env.step("reasoning", "refused", "The model proposed an empty plan; the rule-based plan is used", { invocationId: mp.invocationId });
      } else if (bad.length) {
        await env.step("reasoning", "refused", `The model proposed calls this mission may not make (${bad.map((b) => b.reason).join("; ")}); the rule-based plan is used`.slice(0, 1000), { invocationId: mp.invocationId, rejected: bad.map((b) => b.reason) });
      } else {
        plan = withRequiredTools(proposed, m);
        planSource = `model (${mp.model})`;
        await env.step("reasoning", "ok", `Model planned: ${mp.rationale}`.slice(0, 1000), { invocationId: mp.invocationId, model: mp.model, rationale: mp.rationale });
      }
    } else {
      await env.step("reasoning", "skipped", `Model planning unavailable: ${mp.reason}`.slice(0, 1000), { invocationIds: mp.invocationIds });
    }
  }

  // 5. permission
  const verdicts = plan.map((c) => checkCall(c, m, profile, env));
  const refused = verdicts.filter((v) => !v.ok);
  await env.step("permission", refused.length ? "refused" : "ok", refused.length ? refused.map((r) => r.reason).join("; ") : `${plan.length} planned call(s) permitted`,
    { verdicts: verdicts.map((v) => ({ call: v.call.kind === "tool" ? v.call.tool : `delegate:${v.call.agent}`, ok: v.ok, reason: v.reason })) });
  if (phase === "start") await env.step("plan", "ok", `${plan.map((c) => (c.kind === "tool" ? c.tool : `delegate → ${c.agent}`)).join(" → ") || "Nothing to do"} [${planSource}]`, { plan, source: planSource });
  if (refused.length) return escalate(env, outcome({ status: "escalated", plan }), `Not permitted: ${refused.map((r) => r.reason).join("; ")}`);

  // 7. execute
  let outputs: Record<string, Record<string, unknown>> = phase === "resume" ? { ...m.outputs } : {};
  let calls = 0;
  if (phase === "start") {
    const toolCalls = plan.filter((c): c is Extract<PlannedCall, { kind: "tool" }> => c.kind === "tool");
    const delegations = plan.filter((c): c is Extract<PlannedCall, { kind: "delegate" }> => c.kind === "delegate");
    if (toolCalls.length > m.maxToolCalls) return escalate(env, outcome({ status: "escalated", plan }), `The plan needs ${toolCalls.length} tool calls; the budget allows ${m.maxToolCalls}`);
    // Children created by an earlier attempt are reused by env.delegate, so the plan is checked against the whole budget.
    if (delegations.length > m.maxChildren) return escalate(env, outcome({ status: "escalated", plan }), `The plan needs ${delegations.length} delegated missions; the budget allows ${m.maxChildren}`);
    for (const c of toolCalls) {
      const out = await env.callTool(c.tool, c.input);
      calls++;
      outputs[c.tool] = out;
      await env.step("tool_call", "ok", `${c.tool}: ${c.purpose}`.slice(0, 1000), { output: out }, c.tool);
    }
    for (const d of delegations) {
      const id = await env.delegate({ agent: d.agent, objective: d.objective, tools: d.tools, criteria: d.criteria, maxToolCalls: d.maxToolCalls });
      await env.step("delegate", "ok", `Delegated to ${d.agent}: ${d.objective}`.slice(0, 1000), { childId: id, tools: d.tools, criteria: d.criteria, maxToolCalls: d.maxToolCalls });
    }
    await env.step("execute", "ok", `${calls} tool call(s), ${delegations.length} delegation(s)`, { toolCalls: calls, delegations: delegations.length });
    if (delegations.length) return outcome({ status: "awaiting_children", plan, outputs, toolCallsUsed: calls, report: `Waiting for ${delegations.length} delegated mission(s)` });
  } else {
    await env.step("execute", "ok", "Resumed after delegated missions finished");
  }
  outputs = { ...outputs };

  const children = await env.children();
  let s = profile.synthesize(m, outputs, children);
  let executor: "rule_based" | "model_backed" = "rule_based";
  let modelInfo: Record<string, unknown> = m.reasoningMode === "model" ? { requested: "model", used: "rule_based" } : {};
  let modelEscalation: string | null = null;
  if (useModel) {
    const ms = await env.reasoning!.synthesize(m, ctx, profile, outputs, children, s);
    if (ms.status === "model") {
      executor = "model_backed";
      const a = ms.analysis;
      const seen = new Set(s.followUps.map((f) => f.title.toLowerCase()));
      s = {
        ...s,
        result: { ...s.result, analysis: a, ruleBasedSummary: s.summary },
        summary: `${a.summary}\n\nRecommendation: ${a.recommendation.action} — ${a.recommendation.reasoning}\n\nModel-backed (${ms.model}); quality ${ms.quality.verdict}; awaiting human review.`,
        followUps: [...s.followUps, ...a.nextActions.filter((f) => !seen.has(f.title.toLowerCase()))].slice(0, 10),
        evidence: { basis: [...s.evidence.basis, "model analysis of the records above (pending human review)"], excluded: s.evidence.excluded },
      };
      modelInfo = { requested: "model", used: "model", invocationId: ms.invocationId, evaluationId: ms.evaluationId, model: ms.model, quality: ms.quality, reviewStatus: "pending_review" };
      if (ms.quality.verdict === "fail") modelEscalation = `The AI quality check failed (${ms.quality.failed.join(", ")}). A person must review the analysis.`;
      else if (a.escalate.needed) modelEscalation = `The model found the evidence insufficient: ${a.escalate.reason ?? "no reason given"}`;
      await env.step("reasoning", ms.quality.verdict === "fail" ? "failed" : "ok", `Model synthesis: ${a.recommendation.action}, confidence ${a.confidence}; quality ${ms.quality.verdict}${ms.quality.failed.length ? ` (failed: ${ms.quality.failed.join(", ")})` : ""}`.slice(0, 1000),
        { invocationId: ms.invocationId, evaluationId: ms.evaluationId, model: ms.model, quality: ms.quality });
    } else {
      modelInfo = { requested: "model", used: "rule_based", reason: ms.reason, invocationIds: ms.invocationIds };
      await env.step("reasoning", "skipped", `Model synthesis unavailable, rule-based result used: ${ms.reason}`.slice(0, 1000), { invocationIds: ms.invocationIds });
    }
  }

  // 8. evaluate
  const evaluation = evaluateCriteria(m.criteria, outputs, children, s.conflicts);
  await env.step("evaluate", evaluation.met ? "ok" : "failed", evaluation.criteria.map((c) => `${c.ok ? "✓" : "✗"} ${c.detail}`).join("; ") || "No completion criteria", evaluation as unknown as Record<string, unknown>);

  // 9. evidence
  await env.step("evidence", "ok", `Based on: ${s.evidence.basis.join(", ") || "nothing recorded"}${s.evidence.excluded.length ? `; not evidence: ${s.evidence.excluded.join(", ")}` : ""}`.slice(0, 1000), s.evidence);

  // Without a model request the mission provably made no model call ($0). With one, the worker
  // fills modelCalls/costUsd from the invocation ledger (null = unknown, never assumed 0).
  const result = useModel
    ? { ...s.result, conflicts: s.conflicts, executor, reasoning: modelInfo, modelCalls: null, costUsd: null }
    : { ...s.result, conflicts: s.conflicts, executor, modelCalls: 0, costUsd: 0 };
  const base = outcome({ status: "succeeded", plan, outputs, toolCallsUsed: calls, result, evaluation, report: s.summary, followUps: s.followUps });

  // 10–13 are recorded by finish(): records, report, follow_ups, escalate.
  if (s.conflicts.length) return escalate(env, base, `Delegated results conflict: ${s.conflicts.map((c) => `${c.topic} (${c.positions.map((p) => `${p.agent}: ${p.position}`).join(" vs ")})`).join("; ")}. A person must decide.`, true);
  if (!evaluation.met) return escalate(env, base, `Completion criteria not met: ${evaluation.criteria.filter((c) => !c.ok).map((c) => c.detail).join("; ")}`, true);
  if (modelEscalation) return escalate(env, base, modelEscalation, true);
  return base;
}

/** Turns a model plan into planned calls with the runtime's own inputs, grants, criteria and budgets. */
function fromModelPlan(calls: Extract<ModelPlanResult, { status: "model" }>["calls"], m: MissionView, profile: AgentProfile, env: Pick<RuntimeEnv, "profile">): PlannedCall[] {
  return calls.map((c): PlannedCall => {
    if (c.kind === "tool") return { kind: "tool", tool: c.tool, input: {}, purpose: c.purpose };
    const child = env.profile(c.agent);
    const tools = (child?.tools ?? []).filter((t) => m.permissions.includes(t));
    return {
      kind: "delegate", agent: c.agent, objective: c.objective, tools,
      criteria: (child?.defaultCriteria ?? []).filter((k) => k.kind !== "tool_ok" || tools.includes(k.tool)),
      maxToolCalls: Math.min(child?.defaultBudget.maxToolCalls ?? 1, m.maxToolCalls), purpose: c.purpose,
    };
  }).filter((c, i, all) => all.findIndex((x) => JSON.stringify(x.kind === "tool" ? x.tool : x.agent) === JSON.stringify(c.kind === "tool" ? c.tool : c.agent)) === i);
}

/** Tools named by tool_ok completion criteria are always run, whatever the model planned. */
function withRequiredTools(plan: PlannedCall[], m: MissionView): PlannedCall[] {
  const have = new Set(plan.filter((c) => c.kind === "tool").map((c) => (c as { tool: string }).tool));
  const extra = m.criteria.filter((c): c is { kind: "tool_ok"; tool: string } => c.kind === "tool_ok" && !have.has(c.tool) && m.permissions.includes(c.tool))
    .map((c): PlannedCall => ({ kind: "tool", tool: c.tool, input: {}, purpose: "Required by the completion criteria" }));
  return [...extra, ...plan];
}

async function escalate(env: RuntimeEnv, o: MissionOutcome, reason: string, recorded = false): Promise<MissionOutcome> {
  if (!recorded) await env.step("evaluate", "skipped", "Not evaluated: the mission stopped before completing");
  return { ...o, status: "escalated", escalationReason: reason.slice(0, 2000), report: o.report ? `${o.report}\n\nEscalated: ${reason}` : `Escalated: ${reason}` };
}

/** Steps 10–13, recorded after the outcome is persisted. */
export async function recordClosingSteps(env: Pick<RuntimeEnv, "step">, o: MissionOutcome, tasksCreated: number) {
  await env.step("records", "ok", `Stored result${tasksCreated ? ` and ${tasksCreated} follow-up task(s)` : ""}`, { tasksCreated });
  await env.step("report", "ok", (o.report || "No report").slice(0, 1000));
  await env.step("follow_ups", o.followUps.length ? "ok" : "skipped", o.followUps.length ? o.followUps.map((f) => f.title).join("; ").slice(0, 1000) : "No follow-ups", { followUps: o.followUps });
  await env.step("escalate", o.status === "escalated" ? "ok" : "skipped", o.escalationReason ?? "Nothing needs a person's decision");
}
