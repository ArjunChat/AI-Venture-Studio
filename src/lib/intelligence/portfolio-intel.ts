/**
 * Portfolio intelligence (pure). Compares opportunities and ventures on the
 * dimensions the 14-criteria evaluation already scores, plus strategic fit
 * from a person and validation quality from experiments.
 *
 * No false precision: a dimension without data is null (shown as
 * "unknown"), never zero or an average. Risk-adjusted attractiveness is the
 * weighted score discounted by confidence, and is null when the evaluation
 * has no total. Allocation suggestions are advisory and execute nothing.
 */
import type { CriterionKey, Evaluation } from "./evaluation";

export const PORTFOLIO_DIMENSIONS = [
  { key: "revenue_potential", label: "Revenue potential", criterion: "market_opportunity", higherIsBetter: true },
  { key: "capital_required", label: "Capital required", criterion: "capital_requirements", higherIsBetter: true },
  { key: "gross_margin", label: "Gross margin", criterion: "gross_margin", higherIsBetter: true },
  { key: "acquisition", label: "Acquisition ease", criterion: "acquisition_difficulty", higherIsBetter: true },
  { key: "technical", label: "Technical feasibility", criterion: "technical_feasibility", higherIsBetter: true },
  { key: "time_to_mvp", label: "Time to MVP", criterion: "time_to_mvp", higherIsBetter: true },
  { key: "competition", label: "Competitive intensity", criterion: "competitive_intensity", higherIsBetter: true },
  { key: "distribution", label: "Distribution advantage", criterion: "distribution_advantage", higherIsBetter: true },
] as const satisfies readonly { key: string; label: string; criterion: CriterionKey; higherIsBetter: boolean }[];
export type PortfolioDimension = (typeof PORTFOLIO_DIMENSIONS)[number]["key"];

export const CONFIDENCE_FACTOR = { insufficient: null, low: 0.6, medium: 0.8, high: 1 } as const;

export interface PortfolioItemInput {
  id: string; kind: "opportunity" | "venture"; title: string; stage: string | null;
  evaluation: Evaluation | null;
  strategicFit: number | null; // 1–10, from a person
  experiments: { outcome: "validated" | "invalidated" | "inconclusive" | null }[];
  verifiedEvidence: number;
  latestDecision: string | null;
}
export interface PortfolioRow {
  id: string; kind: "opportunity" | "venture"; title: string; stage: string | null;
  dims: Record<PortfolioDimension, number | null>;
  validationQuality: "none" | "weak" | "moderate" | "strong";
  strategicFit: number | null;
  weightedScore: number | null;
  confidence: Evaluation["confidence"] | "insufficient";
  riskAdjusted: number | null;
  missing: string[];
  latestDecision: string | null;
}

export function validationQuality(i: Pick<PortfolioItemInput, "experiments" | "verifiedEvidence">): PortfolioRow["validationQuality"] {
  const v = i.experiments.filter((e) => e.outcome === "validated").length;
  const done = i.experiments.filter((e) => e.outcome).length;
  if (v >= 2 && i.verifiedEvidence >= 2) return "strong";
  if (v >= 1 || (done >= 1 && i.verifiedEvidence >= 1)) return "moderate";
  if (done >= 1 || i.verifiedEvidence >= 1) return "weak";
  return "none";
}

export function portfolioRow(i: PortfolioItemInput): PortfolioRow {
  const byKey = new Map((i.evaluation?.criteria ?? []).map((c) => [c.criterion, c.score]));
  const dims = {} as Record<PortfolioDimension, number | null>;
  const missing: string[] = [];
  for (const d of PORTFOLIO_DIMENSIONS) {
    const s = byKey.get(d.criterion) ?? null;
    dims[d.key] = s;
    if (s == null) missing.push(d.label);
  }
  if (i.strategicFit == null) missing.push("Strategic fit");
  const confidence = i.evaluation?.confidence ?? "insufficient";
  const f = CONFIDENCE_FACTOR[confidence];
  const ws = i.evaluation?.weightedScore ?? null;
  return {
    id: i.id, kind: i.kind, title: i.title, stage: i.stage, dims, strategicFit: i.strategicFit, weightedScore: ws, confidence,
    riskAdjusted: ws == null || f == null ? null : Math.round(ws * f * 10) / 10,
    validationQuality: validationQuality(i), missing, latestDecision: i.latestDecision,
  };
}

export interface AllocationSuggestion { id: string; title: string; suggestion: "concentrate" | "validate_first" | "hold" | "gather_data"; reason: string }

/** Advisory only. Ranks rows with a risk-adjusted score; the rest need data first. */
export function allocationSuggestions(rows: PortfolioRow[]): AllocationSuggestion[] {
  return [...rows]
    .sort((a, b) => (b.riskAdjusted ?? -1) - (a.riskAdjusted ?? -1) || a.title.localeCompare(b.title))
    .map((r) => {
      if (r.riskAdjusted == null) return { id: r.id, title: r.title, suggestion: "gather_data" as const, reason: "No risk-adjusted score: too few criteria scored or confidence insufficient." };
      if (r.riskAdjusted >= 6 && (r.validationQuality === "strong" || r.validationQuality === "moderate")) return { id: r.id, title: r.title, suggestion: "concentrate" as const, reason: `Risk-adjusted ${r.riskAdjusted} with ${r.validationQuality} validation.` };
      if (r.riskAdjusted >= 5) return { id: r.id, title: r.title, suggestion: "validate_first" as const, reason: `Risk-adjusted ${r.riskAdjusted} but validation is ${r.validationQuality}.` };
      return { id: r.id, title: r.title, suggestion: "hold" as const, reason: `Risk-adjusted ${r.riskAdjusted}: below the bar for more resources.` };
    });
}
