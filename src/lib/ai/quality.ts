/**
 * AI quality assurance (pure).
 *
 * Every model result is scored on nine dimensions before anyone sees it as a
 * result. The verdict is pass / warn / fail — and verification is ALWAYS
 * "pending_review": no model and no automated check can certify AI work as
 * verified. Only a person accepts or rejects it (ai_evaluations, enforced by
 * the database).
 */
import type { EvidenceItem, GroundingReport } from "./grounding";
import type { Analysis } from "./reasoning";

export const QUALITY_DIMENSIONS = [
  "factual_grounding", "evidence_quality", "logical_consistency", "completeness", "relevance",
  "citation_validity", "confidence_calibration", "reproducibility", "tool_permission_compliance",
] as const;
export type QualityDimension = (typeof QUALITY_DIMENSIONS)[number];
export type DimensionStatus = "pass" | "warn" | "fail";

export interface DimensionResult { score: number; status: DimensionStatus; notes: string[] }
export interface QualityAssessment {
  verdict: DimensionStatus;
  dimensions: Record<QualityDimension, DimensionResult>;
  /** Always pending_review: AI never certifies itself. */
  verification: "pending_review";
}

export interface QualityInput {
  objective: string;
  analysis: Analysis;
  grounding: GroundingReport;
  evidence: EvidenceItem[];
  /** Unknown refs cited in the recommendation reasoning. */
  recommendationUnknownRefs: string[];
  reproducibility: { requestHash: string; modelPinned: boolean; temperature: number | null };
  toolCompliance: { requested: string[]; refused: string[] };
}

const r = (score: number, notes: string[], warnBelow = 0.75, failBelow = 0.4): DimensionResult => {
  const s = Math.max(0, Math.min(1, Math.round(score * 100) / 100));
  return { score: s, status: s < failBelow ? "fail" : s < warnBelow ? "warn" : "pass", notes };
};

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z]{4,}/g) ?? []);

export function assessQuality(q: QualityInput): QualityAssessment {
  const { analysis: a, grounding: g } = q;
  const factual = g.claims.filter((c) => c.kind === "evidence_backed" || c.kind === "unverified_claim");
  const backed = factual.filter((c) => c.kind === "evidence_backed");

  const grounding = !factual.length
    ? r(0.8, ["No factual claims; only assumptions and hypotheses"])
    : r(backed.length / factual.length - (g.flagged.length ? 0.2 : 0), [
        `${backed.length} of ${factual.length} factual claim(s) are evidence-backed`,
        ...(g.downgraded ? [`${g.downgraded} claim(s) downgraded for missing citations`] : []),
        ...g.flagged.slice(0, 5),
      ]);

  const cited = new Set(backed.flatMap((c) => c.validRefs));
  const citedItems = q.evidence.filter((e) => cited.has(e.ref));
  const quality = g.simulatedCitations > 0
    ? r(0, [`${g.simulatedCitations} citation(s) point at simulated research, which is never evidence`])
    : !citedItems.length
      ? r(0.5, ["No evidence was cited"])
      : r(citedItems.filter((e) => e.sourced).length / citedItems.length * 0.7 + citedItems.filter((e) => e.status === "verified_fact").length / citedItems.length * 0.3,
          [`${citedItems.filter((e) => e.sourced).length}/${citedItems.length} cited record(s) have a source; ${citedItems.filter((e) => e.status === "verified_fact").length} are verified facts`]);

  const logic: string[] = [];
  let logicScore = 1;
  if (a.recommendation.action === "proceed" && a.confidence < 0.4) { logicScore -= 0.4; logic.push("Recommends proceeding with low confidence"); }
  if (a.recommendation.action === "proceed" && a.contradictions.length) { logicScore -= 0.3; logic.push("Recommends proceeding despite named contradictions"); }
  if (a.escalate.needed && a.recommendation.action === "proceed") { logicScore -= 0.3; logic.push("Asks to escalate and to proceed at the same time"); }
  if (a.escalate.needed && !a.escalate.reason) { logicScore -= 0.2; logic.push("Escalation without a reason"); }
  const consistency = r(logicScore, logic.length ? logic : ["Recommendation, confidence and escalation agree"]);

  const missing: string[] = [];
  if (!a.claims.length) missing.push("no claims");
  if (!a.nextActions.length) missing.push("no next actions");
  if (!a.gaps.length && !a.researchQuestions.length && a.confidence < 0.8) missing.push("no gaps or research questions despite limited confidence");
  const completeness = r(1 - missing.length * 0.3, missing.length ? [`Missing: ${missing.join(", ")}`] : ["All sections present"]);

  const ow = words(q.objective);
  const sw = words(`${a.summary} ${a.recommendation.reasoning}`);
  const overlap = ow.size ? [...ow].filter((w) => sw.has(w)).length / ow.size : 1;
  const relevance = r(Math.min(1, 0.4 + overlap), [`${Math.round(overlap * 100)}% of the objective's key terms are addressed`], 0.6, 0.45);

  const badCitations = g.invalidCitations.length + q.recommendationUnknownRefs.length;
  const citations = r(badCitations ? 0 : 1, badCitations ? [`${badCitations} citation(s) do not exist in the evidence index: ${[...g.invalidCitations, ...q.recommendationUnknownRefs].slice(0, 5).join(", ")}`] : ["Every citation resolves to a provided record"]);

  const share = factual.length ? backed.length / factual.length : 0.5;
  const gap = a.confidence - share;
  const calibration = r(1 - Math.max(0, gap), gap > 0.25 ? [`Confidence ${a.confidence} exceeds the evidence-backed share ${share.toFixed(2)}`] : ["Confidence matches the evidence"], 0.75, 0.5);

  const repro: string[] = [`Request hash ${q.reproducibility.requestHash}`];
  let reproScore = 1;
  if (!q.reproducibility.modelPinned) { reproScore -= 0.3; repro.push("The provider served a different model than requested"); }
  if (q.reproducibility.temperature != null && q.reproducibility.temperature > 0.3) { reproScore -= 0.3; repro.push(`Temperature ${q.reproducibility.temperature} makes reruns differ`); }
  repro.push("Model output is not guaranteed to be identical on rerun");
  const reproducibility = r(reproScore * 0.9, repro);

  const tools = q.toolCompliance.refused.length
    ? r(0, [`Requested tools it was not permitted: ${q.toolCompliance.refused.join(", ")}`])
    : r(1, [q.toolCompliance.requested.length ? `${q.toolCompliance.requested.length} tool request(s), all permitted` : "No tool requests"]);

  const dimensions: Record<QualityDimension, DimensionResult> = {
    factual_grounding: grounding, evidence_quality: quality, logical_consistency: consistency, completeness, relevance,
    citation_validity: citations, confidence_calibration: calibration, reproducibility, tool_permission_compliance: tools,
  };
  const statuses = Object.values(dimensions).map((d) => d.status);
  return { verdict: statuses.includes("fail") ? "fail" : statuses.includes("warn") ? "warn" : "pass", dimensions, verification: "pending_review" };
}
