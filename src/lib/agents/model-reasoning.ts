import "server-only";
/**
 * Model reasoning for agent missions (worker only), through the AI gateway.
 *
 * plan        the model proposes tool calls and delegations; the runtime
 *             checks them exactly like a rule-based plan (step 5)
 * synthesize  the model interprets the records, forms hypotheses, weighs
 *             contradictions and recommends; its claims are grounded against
 *             the evidence index, the result is scored on nine quality
 *             dimensions and stored as an evaluation PENDING HUMAN REVIEW
 *
 * When the gateway refuses or fails, the runtime falls back to the rule-based
 * path and says so. Nothing here can mark a result verified.
 */
import type { Queryable } from "@/lib/db/types";
import { groundClaims, unknownRefs } from "@/lib/ai/grounding";
import { assessQuality, type QualityDimension } from "@/lib/ai/quality";
import { analysisSchema, planPrompt, planSchema, requestHash, synthesisPrompt, systemPrompt } from "@/lib/ai/reasoning";
import { invokeModel, type ServiceRunner } from "@/lib/services/ai-gateway";
import { agentProfile, toolSpec } from "./registry";
import type { ReasoningEnv } from "./runtime";
import { evidenceIndex, type ToolScope } from "./tools";

export function makeReasoningEnv(opts: { orgId: string; actorId: string | null; missionId: string; agentKey: string; scope: ToolScope; run: ServiceRunner; signal?: AbortSignal }): ReasoningEnv {
  const base = { orgId: opts.orgId, actorId: opts.actorId, signal: opts.signal, scope: { agentKey: opts.agentKey, agentMissionId: opts.missionId, ventureId: opts.scope.ventureId, opportunityId: opts.scope.opportunityId } };
  return {
    async plan(m, ctx, profile) {
      const tools = profile.tools.filter((t) => m.permissions.includes(t)).map((key) => ({ key, description: toolSpec(key)?.description ?? key }));
      const delegates = profile.delegatesTo.map((key) => ({ key, description: agentProfile(key)?.contract.objective ?? key }));
      const r = await invokeModel({
        ...base, task: "planning", purpose: `Plan ${profile.title.toLowerCase()} mission`,
        system: systemPrompt(profile.title, profile.contract),
        prompt: planPrompt({ objective: m.objective, subject: ctx.subject, tools, delegates, budget: { maxToolCalls: m.maxToolCalls, maxChildren: m.maxChildren - m.childrenSpawned } }),
        schema: planSchema, schemaName: "mission_plan", maxOutputTokens: 1024,
      }, opts.run);
      if (r.status !== "succeeded") return { status: "unavailable", reason: r.reason, invocationIds: r.attempts.map((a) => a.invocationId) };
      return { status: "model", calls: r.value.calls, rationale: r.value.rationale, invocationId: r.invocationId, model: r.model };
    },

    async synthesize(m, ctx, profile, outputs, children, draft) {
      const evidence = await opts.run((tx: Queryable) => evidenceIndex(tx, opts.scope));
      const system = systemPrompt(profile.title, profile.contract);
      const prompt = synthesisPrompt({
        objective: m.objective, subject: ctx.subject, toolOutputs: outputs,
        delegated: children.map((c) => ({ agent: c.agentKey, status: c.status, result: c.result, escalation: c.escalationReason })),
        evidence, deterministicDraft: { summary: draft.summary, result: draft.result, conflicts: draft.conflicts },
      });
      const r = await invokeModel({ ...base, task: "synthesis", purpose: `Synthesize ${profile.title.toLowerCase()} result`, system, prompt, schema: analysisSchema, schemaName: "agent_analysis" }, opts.run);
      if (r.status !== "succeeded") return { status: "unavailable", reason: r.reason, invocationIds: r.attempts.map((a) => a.invocationId) };

      const a = r.value;
      const grounding = groundClaims(a.claims, evidence);
      const quality = assessQuality({
        objective: m.objective, analysis: a, grounding, evidence,
        recommendationUnknownRefs: unknownRefs(a.recommendation.evidenceRefs, evidence),
        reproducibility: { requestHash: requestHash({ system, prompt }), modelPinned: !r.servedModel || r.servedModel.startsWith(r.model), temperature: null },
        toolCompliance: { requested: r.toolCalls.map((t) => t.name), refused: r.toolCalls.map((t) => t.name) },
      });
      const evaluationId = await opts.run(async (tx) => (await tx.query<{ id: string }>(
        `insert into public.ai_evaluations (organization_id, invocation_id, agent_mission_id, verdict, dimensions, grounding)
         values ($1,$2,$3,$4,$5::jsonb,$6::jsonb) returning id`,
        [opts.orgId, r.invocationId, opts.missionId, quality.verdict, JSON.stringify(quality.dimensions),
          JSON.stringify({ downgraded: grounding.downgraded, invalidCitations: grounding.invalidCitations, simulatedCitations: grounding.simulatedCitations, flagged: grounding.flagged.slice(0, 20), evidenceRefs: evidence.length })]))[0].id);
      const by = (s: string) => (Object.entries(quality.dimensions) as [QualityDimension, { status: string }][]).filter(([, d]) => d.status === s).map(([k]) => k);
      return {
        status: "model",
        analysis: { ...a, claims: grounding.claims, grounding: { downgraded: grounding.downgraded, invalidCitations: grounding.invalidCitations, flagged: grounding.flagged } },
        quality: { verdict: quality.verdict, failed: by("fail"), warned: by("warn") },
        invocationId: r.invocationId, evaluationId, model: r.model,
      };
    },
  };
}
