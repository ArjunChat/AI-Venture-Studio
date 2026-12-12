/**
 * Opportunity scoring engine (pure functions, no I/O).
 *
 * All dimensions are oriented so that 10 is the most favourable outcome
 * (e.g. "Competition" 10 = little competition). Scores are 1–10 integers.
 *
 * A score summarises human judgement. It is NOT evidence of commercial
 * validation; the result therefore always reports completeness and how much
 * of the scoring is backed by verified evidence.
 */

export interface ScoreDimension {
  id: string;
  key: string;
  name: string;
  weight: number;
  isActive: boolean;
}

export interface DimensionScore {
  dimensionId: string;
  score: number;
  confidence: "low" | "medium" | "high";
  /** Number of evidence items linked to this score. */
  evidenceCount: number;
  /** Number of linked evidence items with status verified_fact. */
  verifiedEvidenceCount: number;
}

export type EvidenceGapReason = "unscored" | "no_evidence" | "no_verified_evidence" | "low_confidence";

export interface EvidenceGap {
  dimensionId: string;
  dimensionName: string;
  reasons: EvidenceGapReason[];
}

export type ScoreReadiness = "not_scored" | "incomplete" | "complete";

export interface ScoreSummary {
  /** Weighted mean of scored active dimensions (1–10), null if nothing scored. */
  weightedScore: number | null;
  /** Simple mean of scored active dimensions (1–10), null if nothing scored. */
  unweightedScore: number | null;
  scoredCount: number;
  activeCount: number;
  /** 0–1 share of active dimensions that have a score. */
  completeness: number;
  /** 0–1 share of scored dimensions backed by at least one verified fact. */
  verifiedCoverage: number;
  /** 0–1 share of scored dimensions backed by any evidence. */
  evidenceCoverage: number;
  readiness: ScoreReadiness;
  gaps: EvidenceGap[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function isValidScore(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 10;
}

export function summarizeScores(dimensions: ScoreDimension[], scores: DimensionScore[]): ScoreSummary {
  const active = dimensions.filter((d) => d.isActive);
  const byDim = new Map(scores.filter((s) => isValidScore(s.score)).map((s) => [s.dimensionId, s]));
  const scored = active.filter((d) => byDim.has(d.id));

  let weightedSum = 0;
  let weightTotal = 0;
  let plainSum = 0;
  let withEvidence = 0;
  let withVerified = 0;
  for (const d of scored) {
    const s = byDim.get(d.id)!;
    plainSum += s.score;
    const w = Math.max(0, d.weight);
    weightedSum += s.score * w;
    weightTotal += w;
    if (s.evidenceCount > 0) withEvidence++;
    if (s.verifiedEvidenceCount > 0) withVerified++;
  }

  const gaps: EvidenceGap[] = [];
  for (const d of active) {
    const s = byDim.get(d.id);
    const reasons: EvidenceGapReason[] = [];
    if (!s) reasons.push("unscored");
    else {
      if (s.evidenceCount === 0) reasons.push("no_evidence");
      else if (s.verifiedEvidenceCount === 0) reasons.push("no_verified_evidence");
      if (s.confidence === "low") reasons.push("low_confidence");
    }
    if (reasons.length) gaps.push({ dimensionId: d.id, dimensionName: d.name, reasons });
  }

  const scoredCount = scored.length;
  const activeCount = active.length;
  return {
    weightedScore: scoredCount === 0 ? null : weightTotal > 0 ? round1(weightedSum / weightTotal) : round1(plainSum / scoredCount),
    unweightedScore: scoredCount === 0 ? null : round1(plainSum / scoredCount),
    scoredCount,
    activeCount,
    completeness: activeCount === 0 ? 0 : scoredCount / activeCount,
    verifiedCoverage: scoredCount === 0 ? 0 : withVerified / scoredCount,
    evidenceCoverage: scoredCount === 0 ? 0 : withEvidence / scoredCount,
    readiness: scoredCount === 0 ? "not_scored" : scoredCount < activeCount ? "incomplete" : "complete",
    gaps,
  };
}

export const GAP_REASON_LABELS: Record<EvidenceGapReason, string> = {
  unscored: "Not scored",
  no_evidence: "No supporting evidence linked",
  no_verified_evidence: "No verified evidence (claims/assumptions only)",
  low_confidence: "Low scorer confidence",
};

/** Plain-language caveat displayed next to any score. */
export function scoreCaveat(summary: ScoreSummary): string {
  if (summary.readiness === "not_scored") return "Not yet scored.";
  const parts: string[] = [];
  if (summary.readiness === "incomplete") parts.push(`provisional — ${summary.scoredCount}/${summary.activeCount} dimensions scored`);
  parts.push(`${Math.round(summary.verifiedCoverage * 100)}% of scores backed by verified evidence`);
  return `Judgement-based score, not proof of validation (${parts.join("; ")}).`;
}
