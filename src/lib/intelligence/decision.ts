/**
 * Venture decision engine (pure, rule-based).
 *
 * Produces ONE recommendation for an opportunity or venture, with a full
 * explanation: supporting and contradicting evidence, assumptions, missing
 * information, risks, next action, confidence and limitations. It never
 * approves, spends, signs, contacts or launches: every recommendation is a
 * draft for a person to accept or reject, and the consequential ones
 * (advance, build_mvp, pivot, abandon) also need a formal approval.
 *
 * Only real, sourced evidence counts. Simulated research findings are
 * counted separately and listed as a limitation, never as support.
 */
import type { Evaluation } from "./evaluation";

export const DECISIONS = ["advance", "research_more", "run_experiment", "build_mvp", "pivot", "pause", "abandon"] as const;
export type Decision = (typeof DECISIONS)[number];

export const DECISION_LABELS: Record<Decision, string> = {
  advance: "Advance",
  research_more: "Research more",
  run_experiment: "Run a validation experiment",
  build_mvp: "Build an MVP",
  pivot: "Pivot",
  pause: "Pause",
  abandon: "Abandon",
};

/** Decisions whose acceptance commits resources or ends work: need an approved approval request as well. */
export const CONSEQUENTIAL_DECISIONS: Decision[] = ["advance", "build_mvp", "pivot", "abandon"];

export interface EvidenceItem { id?: string; statement: string; status: "verified_fact" | "unverified_claim" | "assumption" | "hypothesis"; sourceUrl: string | null; stance?: "supporting" | "contradicting" | "neutral" }
export interface FindingItem { id?: string; statement: string; stance: "supporting" | "contradicting" | "neutral"; classification: "claim" | "assumption" | "hypothesis"; sourceUrl: string | null; simulated: boolean }
export interface ExperimentItem { id?: string; title: string; status: string; outcome: "validated" | "invalidated" | "inconclusive" | null; requiresContact?: boolean }

export interface DecisionInput {
  subject: "opportunity" | "venture";
  title: string;
  stage: string | null;
  evaluation: Evaluation | null;
  evidence: EvidenceItem[];
  findings: FindingItem[];
  assumptions: { statement: string; validated: boolean | null }[];
  experiments: ExperimentItem[];
  competitorCount: number;
  problemCount: number;
  /** Validated institutional insights that apply to this context. */
  insights: { title: string; kind: string; effect: "supports" | "warns" }[];
}

export interface Explanation {
  summary: string;
  supporting: string[];
  contradicting: string[];
  assumptions: string[];
  missing: string[];
  risks: string[];
  nextAction: string;
  limitations: string[];
  rulesFired: string[];
}

export interface DecisionResult {
  decision: Decision;
  confidence: "low" | "medium" | "high";
  requiresApproval: boolean;
  explanation: Explanation;
  basis: { realSupporting: number; realContradicting: number; verified: number; simulatedIgnored: number; score: number | null; coverage: number };
}

const cap = <T>(xs: T[], n = 6) => xs.slice(0, n);

export function recommendDecision(input: DecisionInput): DecisionResult {
  const realFindings = input.findings.filter((f) => !f.simulated && f.sourceUrl);
  const simulatedIgnored = input.findings.length - realFindings.length;
  const ev = input.evidence;
  const verified = ev.filter((e) => e.status === "verified_fact" && e.sourceUrl);
  const sourcedClaims = ev.filter((e) => e.status === "unverified_claim" && e.sourceUrl);
  const evContra = ev.filter((e) => e.stance === "contradicting");
  const supporting = [
    ...verified.filter((e) => e.stance !== "contradicting").map((e) => `Verified: ${e.statement}`),
    ...sourcedClaims.filter((e) => e.stance !== "contradicting").map((e) => `Sourced claim (unverified): ${e.statement}`),
    ...realFindings.filter((f) => f.stance === "supporting").map((f) => `Research finding (${f.classification}): ${f.statement}`),
  ];
  const contradicting = [
    ...evContra.map((e) => `${e.status === "verified_fact" ? "Verified" : "Claim"}: ${e.statement}`),
    ...realFindings.filter((f) => f.stance === "contradicting").map((f) => `Research finding: ${f.statement}`),
  ];
  const realSupporting = supporting.length;
  const realContradicting = contradicting.length;
  const ev8n = input.evaluation;
  const score = ev8n?.weightedScore ?? null;
  const coverage = ev8n?.coverage ?? 0;
  const experiments = input.experiments;
  const validated = experiments.filter((x) => x.outcome === "validated");
  const invalidated = experiments.filter((x) => x.outcome === "invalidated");
  const running = experiments.filter((x) => ["planned", "approved", "running", "in_progress"].includes(x.status) && !x.outcome);
  const redFlags = ev8n?.redFlags ?? [];
  const unvalidatedAssumptions = input.assumptions.filter((a) => a.validated !== true);
  const warns = input.insights.filter((i) => i.effect === "warns");

  const rules: string[] = [];
  let decision: Decision;
  let nextAction: string;

  if (invalidated.length >= 2 && validated.length === 0) {
    decision = "abandon"; rules.push("two_or_more_invalidated_no_validated");
    nextAction = "Review the invalidated experiments with the team and record the lessons before closing this out.";
  } else if (invalidated.length >= 1 && (realSupporting > 0 || validated.length > 0)) {
    decision = "pivot"; rules.push("invalidated_core_but_problem_evidence");
    nextAction = "Reframe the segment or solution around the evidence that held up, then re-score.";
  } else if (realSupporting + verified.length === 0 && realContradicting === 0) {
    decision = "research_more"; rules.push("no_real_evidence");
    nextAction = "Collect sourced evidence of the problem (complaints, reviews, interviews) before anything else.";
  } else if (realContradicting > realSupporting && realContradicting >= 2) {
    decision = "pause"; rules.push("contradictions_outweigh_support");
    nextAction = "Pause and look for the segment where the contradicting evidence does not apply; otherwise stop.";
  } else if (score != null && score < 4 && coverage >= 0.5) {
    decision = "pause"; rules.push("low_score_with_coverage");
    nextAction = "Pause: the scored criteria are weak. Revisit only if new evidence changes the weakest criteria.";
  } else if (!ev8n || score == null || coverage < 0.5) {
    decision = "research_more"; rules.push("insufficient_scoring_coverage");
    nextAction = "Score more of the 14 criteria with rationale and evidence (at least half the weight).";
  } else if (validated.length >= 1 && score >= 6.5 && redFlags.length === 0 && input.subject === "venture") {
    decision = "build_mvp"; rules.push("validated_experiment_good_score_venture");
    nextAction = "Request approval for an MVP build scoped to the validated hypothesis.";
  } else if (validated.length >= 1 && score >= 6.5 && redFlags.length === 0) {
    decision = "advance"; rules.push("validated_experiment_good_score");
    nextAction = "Request approval to advance this opportunity to the next stage.";
  } else if (running.length) {
    decision = "run_experiment"; rules.push("experiment_in_progress");
    nextAction = `Finish the running experiment ("${running[0].title}") and record its outcome.`;
  } else {
    decision = "run_experiment"; rules.push("evidence_without_validation");
    nextAction = "Design a validation experiment on the weakest high-weight criterion (contact or spend still needs approval).";
  }

  // Confidence: never high without verified evidence AND a validated experiment.
  let confidence: DecisionResult["confidence"] = "low";
  if (verified.length >= 2 && validated.length >= 1 && coverage >= 0.7) confidence = "high";
  else if ((verified.length >= 1 || realSupporting >= 3) && coverage >= 0.5) confidence = "medium";
  if (decision === "research_more") confidence = "low";

  const missing = [...(ev8n?.missingInformation ?? [])];
  if (!ev8n) missing.push("No evaluation recorded against the 14 criteria");
  if (!input.competitorCount) missing.push("No competitors or alternatives recorded");
  if (!input.problemCount) missing.push("No customer problem recorded and linked");
  if (!experiments.length) missing.push("No validation experiment yet");
  if (!verified.length) missing.push("No verified evidence (sourced and checked by a person)");

  const risks = [
    ...redFlags.map((r) => `${r.label} scored ${r.score}/10`),
    ...warns.map((w) => `Past lesson (${w.kind}): ${w.title}`),
  ];
  if (realContradicting) risks.push(`${realContradicting} piece(s) of contradicting evidence`);

  const limitations = ["Rule-based recommendation: no AI model was used.", "Scores are human or rule-based estimates, not measurements."];
  if (simulatedIgnored) limitations.push(`${simulatedIgnored} simulated research finding(s) were ignored: simulated research is never evidence.`);
  if (!verified.length) limitations.push("Nothing here is verified yet; claims come from sources a person has not checked.");
  if (CONSEQUENTIAL_DECISIONS.includes(decision)) limitations.push("Accepting this recommendation requires an approved approval request; it executes nothing.");

  const summary = `${DECISION_LABELS[decision]} — ${realSupporting} supporting and ${realContradicting} contradicting real item(s); ` +
    `score ${score == null ? "not available" : `${score}/10`} at ${Math.round(coverage * 100)}% coverage; ${validated.length} validated / ${invalidated.length} invalidated experiment(s).`;

  return {
    decision,
    confidence,
    requiresApproval: CONSEQUENTIAL_DECISIONS.includes(decision),
    explanation: {
      summary,
      supporting: cap(supporting, 8),
      contradicting: cap(contradicting, 8),
      assumptions: cap(unvalidatedAssumptions.map((a) => a.statement), 8),
      missing: cap([...new Set(missing)], 10),
      risks: cap(risks, 8),
      nextAction,
      limitations,
      rulesFired: rules,
    },
    basis: { realSupporting, realContradicting, verified: verified.length, simulatedIgnored, score, coverage },
  };
}
