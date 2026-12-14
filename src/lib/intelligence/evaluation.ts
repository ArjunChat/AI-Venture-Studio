/**
 * Venture Evaluation Engine (pure, deterministic).
 *
 * Fourteen commercial criteria, each scored 1–10 by a person (or, later, a
 * reviewed model draft) with a rationale and linked evidence. Every
 * criterion is oriented so that 10 is favourable (e.g. "Regulatory risk"
 * 10 = negligible risk).
 *
 * Weights depend on the business model so different models are judged
 * fairly. The result shows each score, its weight, contribution, evidence
 * quality and what is missing. A missing score is never treated as zero or
 * as average: it lowers coverage and confidence instead.
 *
 * A score summarises judgement. It is NOT proof of commercial viability; the
 * caveat and confidence band say so on every result.
 */
import type { BusinessModel } from "./business-models";
import { aggregateEvidence, GRADE_POINTS, type AggregateGrade, type EvidenceLike, classifyEvidence } from "./evidence-quality";

export const CRITERIA = [
  { key: "problem_severity", label: "Problem severity", question: "How costly, frequent and urgent is the problem for the customer?", low: "Minor annoyance", high: "Critical, costly, urgent" },
  { key: "market_opportunity", label: "Market opportunity", question: "Is the reachable market large enough and growing for this model?", low: "Tiny or shrinking", high: "Large and growing" },
  { key: "willingness_to_pay", label: "Willingness to pay", question: "Do customers already spend money or time on this problem?", low: "No evidence of spend", high: "Already paying for worse solutions" },
  { key: "competitive_intensity", label: "Competitive intensity", question: "How crowded is the market? (10 = little credible competition)", low: "Crowded, entrenched leaders", high: "Few credible alternatives" },
  { key: "differentiation", label: "Differentiation", question: "Is there a clear, defensible reason to choose this over alternatives?", low: "Undifferentiated", high: "Clear, hard-to-copy advantage" },
  { key: "technical_feasibility", label: "Technical feasibility", question: "Can it be built reliably with known technology and skills?", low: "Research-grade risk", high: "Straightforward" },
  { key: "time_to_mvp", label: "Time to MVP", question: "How quickly can a sellable first version ship? (10 = fastest)", low: "12+ months", high: "Under 4 weeks" },
  { key: "capital_requirements", label: "Initial capital requirements", question: "How much capital is needed to reach first revenue? (10 = least)", low: "Heavy upfront capital", high: "Bootstrappable" },
  { key: "gross_margin", label: "Gross margin potential", question: "What gross margin is achievable at scale?", low: "Thin or negative", high: "High margin" },
  { key: "acquisition_difficulty", label: "Customer acquisition", question: "How easy is it to acquire customers profitably? (10 = easiest)", low: "No clear affordable channel", high: "Cheap, proven channel" },
  { key: "distribution_advantage", label: "Distribution advantage", question: "Does the studio have an unfair route to these customers (audience, partners, integrations)?", low: "None", high: "Strong existing access" },
  { key: "recurring_revenue", label: "Recurring revenue potential", question: "Will revenue recur without re-selling?", low: "One-off", high: "Contractual, recurring" },
  { key: "operational_complexity", label: "Operational complexity", question: "How simple is it to deliver and support? (10 = simplest)", low: "Heavy operations", high: "Mostly self-serve" },
  { key: "regulatory_risk", label: "Regulatory risk", question: "How exposed is it to regulation, licensing or liability? (10 = least)", low: "Heavily regulated / licensing needed", high: "Negligible" },
] as const;

export type CriterionKey = (typeof CRITERIA)[number]["key"];
export const CRITERION_KEYS = CRITERIA.map((c) => c.key) as CriterionKey[];

const BASE_WEIGHTS: Record<CriterionKey, number> = {
  problem_severity: 1.5, market_opportunity: 1, willingness_to_pay: 1.5, competitive_intensity: 1, differentiation: 1,
  technical_feasibility: 1, time_to_mvp: 1, capital_requirements: 1, gross_margin: 1, acquisition_difficulty: 1.25,
  distribution_advantage: 1, recurring_revenue: 1, operational_complexity: 0.75, regulatory_risk: 1,
};

/** Multipliers on the base weights per business model (1 when not listed). */
const MODEL_ADJUSTMENTS: Record<BusinessModel, Partial<Record<CriterionKey, number>>> = {
  micro_saas: { market_opportunity: 0.6, capital_requirements: 1.25, distribution_advantage: 1.5, operational_complexity: 1.25, recurring_revenue: 1.25 },
  b2b_saas: { recurring_revenue: 1.25, acquisition_difficulty: 1.2, differentiation: 1.2 },
  workflow_automation: { problem_severity: 1.2, willingness_to_pay: 1.2, technical_feasibility: 1.2 },
  vertical_software: { distribution_advantage: 1.3, regulatory_risk: 1.3, market_opportunity: 0.8, recurring_revenue: 1.2 },
  ai_enabled_service: { gross_margin: 1.3, technical_feasibility: 1.3, operational_complexity: 1.2, regulatory_risk: 1.2 },
  // Services are judged on margin and operations less harshly, and on speed and cash efficiency more.
  service_business: { gross_margin: 0.6, recurring_revenue: 0.6, operational_complexity: 0.6, time_to_mvp: 1.3, capital_requirements: 1.3, willingness_to_pay: 1.2 },
  // Marketplaces live or die on acquisition of both sides; recurring revenue matters less.
  marketplace: { acquisition_difficulty: 1.6, distribution_advantage: 1.3, recurring_revenue: 0.6, market_opportunity: 1.2 },
  other: {},
};

export function weightsFor(model: BusinessModel | null | undefined): Record<CriterionKey, number> {
  const adj = MODEL_ADJUSTMENTS[model ?? "other"] ?? {};
  const out = {} as Record<CriterionKey, number>;
  for (const k of CRITERION_KEYS) out[k] = Math.round(BASE_WEIGHTS[k] * (adj[k] ?? 1) * 100) / 100;
  return out;
}

export interface CriterionAssessment {
  criterion: CriterionKey;
  /** 1–10 integer, or null when not assessed. */
  score: number | null;
  rationale?: string | null;
  /** Evidence supporting this criterion (status + source only are used). */
  evidence?: EvidenceLike[];
}

export type MissingReason = "not_scored" | "no_rationale" | "no_evidence" | "speculative_only";

export interface CriterionResult {
  criterion: CriterionKey;
  label: string;
  weight: number;
  score: number | null;
  /** score × weight / total weight of scored criteria (share of the final score). */
  contribution: number | null;
  rationale: string | null;
  evidenceGrade: AggregateGrade;
  evidenceCount: number;
  missing: MissingReason[];
}

export type ConfidenceBand = "insufficient" | "low" | "medium" | "high";
export type Recommendation = "gather_evidence" | "prioritise_validation" | "validate_weakest" | "deprioritise";

export interface Evaluation {
  businessModel: BusinessModel;
  criteria: CriterionResult[];
  /** Weighted mean (1–10) over scored criteria; null when fewer than 3 are scored. */
  weightedScore: number | null;
  /** Share of total weight that has a score (0–1). */
  coverage: number;
  /** Mean evidence quality across scored criteria (0–1). */
  evidenceQuality: number;
  confidence: ConfidenceBand;
  /** High-weight criteria scored 3 or less: material risks regardless of the total. */
  redFlags: { criterion: CriterionKey; label: string; score: number }[];
  missingInformation: string[];
  recommendation: Recommendation;
  caveat: string;
}

export const MIN_SCORED_FOR_TOTAL = 3;

export function isValidCriterionScore(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10;
}

export function evaluate(model: BusinessModel | null | undefined, assessments: CriterionAssessment[]): Evaluation {
  const businessModel: BusinessModel = model ?? "other";
  const weights = weightsFor(businessModel);
  const byKey = new Map(assessments.map((a) => [a.criterion, a]));
  const totalWeight = CRITERION_KEYS.reduce((s, k) => s + weights[k], 0);

  let scoredWeight = 0;
  let weightedSum = 0;
  let qualitySum = 0;
  let scoredCount = 0;
  const rows: CriterionResult[] = CRITERIA.map((c) => {
    const a = byKey.get(c.key);
    const score = a && isValidCriterionScore(a.score) ? a.score : null;
    const evidence = a?.evidence ?? [];
    const agg = aggregateEvidence(evidence);
    const missing: MissingReason[] = [];
    if (score == null) missing.push("not_scored");
    if (score != null && !a?.rationale?.trim()) missing.push("no_rationale");
    if (evidence.length === 0) missing.push("no_evidence");
    else if (evidence.every((e) => GRADE_POINTS[classifyEvidence(e)] === 0)) missing.push("speculative_only");
    if (score != null) {
      scoredCount++;
      scoredWeight += weights[c.key];
      weightedSum += score * weights[c.key];
      qualitySum += agg.score;
    }
    return {
      criterion: c.key, label: c.label, weight: weights[c.key], score, contribution: null,
      rationale: a?.rationale?.trim() || null, evidenceGrade: agg.grade, evidenceCount: agg.count, missing,
    };
  });
  for (const r of rows) if (r.score != null && scoredWeight > 0) r.contribution = Math.round(((r.score * r.weight) / scoredWeight) * 100) / 100;

  const coverage = totalWeight ? scoredWeight / totalWeight : 0;
  const weightedScore = scoredCount >= MIN_SCORED_FOR_TOTAL && scoredWeight > 0 ? Math.round((weightedSum / scoredWeight) * 10) / 10 : null;
  const evidenceQuality = scoredCount ? qualitySum / scoredCount : 0;
  const confidence: ConfidenceBand =
    weightedScore == null || coverage < 0.5 || evidenceQuality === 0 ? "insufficient"
      : coverage >= 0.85 && evidenceQuality >= 0.6 ? "high"
        : coverage >= 0.7 && evidenceQuality >= 0.35 ? "medium"
          : "low";
  const redFlags = rows
    .filter((r) => r.score != null && r.score <= 3 && r.weight >= 1)
    .map((r) => ({ criterion: r.criterion, label: r.label, score: r.score! }));

  const missingInformation: string[] = [];
  for (const r of [...rows].sort((a, b) => b.weight - a.weight)) {
    if (r.missing.includes("not_scored")) missingInformation.push(`${r.label}: not assessed`);
    else if (r.missing.includes("no_evidence")) missingInformation.push(`${r.label}: scored without any evidence`);
    else if (r.missing.includes("speculative_only")) missingInformation.push(`${r.label}: supported only by assumptions`);
  }

  let recommendation: Recommendation;
  if (confidence === "insufficient") recommendation = "gather_evidence";
  else if (redFlags.some((f) => f.criterion === "problem_severity" || f.criterion === "regulatory_risk" || f.criterion === "willingness_to_pay")) recommendation = "deprioritise";
  else if (weightedScore! >= 7 && redFlags.length === 0) recommendation = "prioritise_validation";
  else if (weightedScore! >= 5) recommendation = "validate_weakest";
  else recommendation = "deprioritise";

  return {
    businessModel, criteria: rows, weightedScore, coverage, evidenceQuality, confidence, redFlags, missingInformation, recommendation,
    caveat: evaluationCaveat(weightedScore, coverage, confidence),
  };
}

export const RECOMMENDATION_LABELS: Record<Recommendation, string> = {
  gather_evidence: "Gather evidence before judging",
  prioritise_validation: "Prioritise for validation",
  validate_weakest: "Validate the weakest assumptions first",
  deprioritise: "Deprioritise unless new evidence changes the picture",
};

export const CONFIDENCE_LABELS: Record<ConfidenceBand, string> = {
  insufficient: "Insufficient information",
  low: "Low confidence",
  medium: "Medium confidence",
  high: "High confidence",
};

export const MISSING_LABELS: Record<MissingReason, string> = {
  not_scored: "Not assessed",
  no_rationale: "No rationale",
  no_evidence: "No evidence",
  speculative_only: "Assumptions only",
};

export function evaluationCaveat(score: number | null, coverage: number, confidence: ConfidenceBand): string {
  if (score == null) return "Not enough criteria assessed for a total. Nothing here is a judgement of viability yet.";
  return `Judgement-based estimate (${Math.round(coverage * 100)}% of weight assessed, ${CONFIDENCE_LABELS[confidence].toLowerCase()}). ` +
    "A score is not evidence that the business is commercially viable; only validation results are.";
}

/**
 * Which evidence categories inform which criteria. Evidence is not linked to
 * criteria individually yet, so each criterion considers the opportunity's
 * evidence in its categories. Shown in the UI so the mapping is transparent.
 */
export const EVIDENCE_CATEGORY_CRITERIA: Record<string, CriterionKey[]> = {
  customer_complaint: ["problem_severity"],
  customer_review: ["problem_severity", "differentiation", "competitive_intensity"],
  community_discussion: ["problem_severity", "distribution_advantage"],
  customer_interview: ["problem_severity", "willingness_to_pay", "acquisition_difficulty"],
  industry_report: ["market_opportunity"],
  market_research: ["market_opportunity"],
  competitor_analysis: ["competitive_intensity", "differentiation"],
  pricing: ["willingness_to_pay", "gross_margin", "recurring_revenue"],
  search_trend: ["market_opportunity", "acquisition_difficulty"],
  regulatory: ["regulatory_risk"],
};

export function evidenceByCriterion<E extends EvidenceLike & { category: string }>(items: E[]): Record<CriterionKey, E[]> {
  const out = Object.fromEntries(CRITERION_KEYS.map((k) => [k, [] as E[]])) as Record<CriterionKey, E[]>;
  for (const e of items) for (const k of EVIDENCE_CATEGORY_CRITERIA[e.category] ?? []) out[k].push(e);
  return out;
}
