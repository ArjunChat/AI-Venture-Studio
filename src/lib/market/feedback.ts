/**
 * Outcome feedback and calibration (pure, deterministic).
 *
 * A person records what happened to a candidate: approved (promoted),
 * rejected, validated (experiment supported it) or abandoned. Each outcome
 * keeps a snapshot of the assessment as it stood, so the system can learn
 * which signals predicted good outcomes.
 *
 * Learning NEVER changes scoring by itself. `proposeCalibration` suggests
 * dimension weight changes and backtests them against recorded outcomes
 * (pairwise ranking concordance, before and after); a person with
 * settings.manage applies a proposal, and the measured impact is stored with
 * it. Source, extraction, deduplication and research-depth findings are
 * reported as recommendations for a person to act on.
 */
import { DIMENSION_KEYS, type DimensionKey } from "./profiles";

export const OUTCOMES = ["approved", "validated", "rejected", "abandoned"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const isPositive = (o: string) => o === "approved" || o === "validated";
export const OUTCOME_LABELS: Record<Outcome, string> = { approved: "Approved (promoted)", validated: "Validated by experiment", rejected: "Rejected", abandoned: "Abandoned" };

export interface OutcomeSnapshot {
  outcome: Outcome;
  tier: string;
  profile: string;
  dimensions: Partial<Record<DimensionKey, number | null>>;
  connectors: string[];
  demandPoints: number;
  duplicateMerged: boolean;
  reason: string | null;
}

export interface OutcomeStats {
  total: number;
  positive: number;
  byTier: { tier: string; total: number; positive: number }[];
  byConnector: { connector: string; total: number; positive: number; rate: number }[];
  duplicatesMerged: number;
}

export function outcomeStats(xs: OutcomeSnapshot[]): OutcomeStats {
  const t = new Map<string, { total: number; positive: number }>(), c = new Map<string, { total: number; positive: number }>();
  for (const x of xs) {
    const tv = t.get(x.tier) ?? { total: 0, positive: 0 }; tv.total++; if (isPositive(x.outcome)) tv.positive++; t.set(x.tier, tv);
    for (const k of new Set(x.connectors)) { const cv = c.get(k) ?? { total: 0, positive: 0 }; cv.total++; if (isPositive(x.outcome)) cv.positive++; c.set(k, cv); }
  }
  return {
    total: xs.length, positive: xs.filter((x) => isPositive(x.outcome)).length,
    byTier: [...t.entries()].map(([tier, v]) => ({ tier, ...v })),
    byConnector: [...c.entries()].map(([connector, v]) => ({ connector, ...v, rate: Math.round((v.positive / v.total) * 100) / 100 })).sort((a, b) => b.rate - a.rate),
    duplicatesMerged: xs.filter((x) => x.duplicateMerged).length,
  };
}

/** Pairwise concordance: share of (positive, negative) pairs where the positive scores higher. */
export function concordance(xs: OutcomeSnapshot[], weights: Record<DimensionKey, number>): number | null {
  const score = (x: OutcomeSnapshot) => {
    let s = 0, w = 0;
    for (const k of DIMENSION_KEYS) { const v = x.dimensions[k]; if (v != null) { s += v * weights[k]; w += weights[k]; } }
    return w ? s / w : null;
  };
  const pos = xs.filter((x) => isPositive(x.outcome)).map(score).filter((v): v is number => v != null);
  const neg = xs.filter((x) => !isPositive(x.outcome)).map(score).filter((v): v is number => v != null);
  if (!pos.length || !neg.length) return null;
  let good = 0;
  for (const p of pos) for (const n of neg) good += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round((good / (pos.length * neg.length)) * 1000) / 1000;
}

export const MIN_OUTCOMES_FOR_CALIBRATION = 10;
export const MIN_EACH_SIDE = 4;

export interface CalibrationProposal {
  sufficient: boolean;
  reason: string;
  sample: { total: number; positive: number; negative: number };
  changes: { dimension: DimensionKey; from: number; to: number; positiveMean: number; negativeMean: number }[];
  backtest: { before: number | null; after: number | null; delta: number | null };
  recommendations: string[];
  proposedWeights: Record<DimensionKey, number> | null;
}

export function proposeCalibration(xs: OutcomeSnapshot[], current: Record<DimensionKey, number>): CalibrationProposal {
  const pos = xs.filter((x) => isPositive(x.outcome)), neg = xs.filter((x) => !isPositive(x.outcome));
  const sample = { total: xs.length, positive: pos.length, negative: neg.length };
  const stats = outcomeStats(xs);
  const recommendations: string[] = [];
  for (const c of stats.byConnector) if (c.total >= 5 && c.rate === 0) recommendations.push(`Source ${c.connector}: ${c.total} candidates, none approved or validated. Consider a lower cadence or narrower search terms.`);
  for (const c of stats.byConnector) if (c.total >= 5 && c.rate >= 0.5) recommendations.push(`Source ${c.connector}: ${Math.round(c.rate * 100)}% of its candidates were approved or validated. Consider a higher cadence.`);
  if (stats.duplicatesMerged >= 3) recommendations.push(`${stats.duplicatesMerged} candidates were merged as duplicates: review the deduplication threshold.`);
  const insuff = stats.byTier.find((t) => t.tier === "insufficient_information");
  if (insuff && insuff.total >= 5) recommendations.push(`${insuff.total} outcomes were decided on candidates with insufficient information: deepen research before decisions.`);

  if (xs.length < MIN_OUTCOMES_FOR_CALIBRATION || pos.length < MIN_EACH_SIDE || neg.length < MIN_EACH_SIDE) {
    return { sufficient: false, reason: `Calibration needs at least ${MIN_OUTCOMES_FOR_CALIBRATION} outcomes with ${MIN_EACH_SIDE} on each side (have ${pos.length} positive, ${neg.length} negative). Weights stay as they are.`, sample, changes: [], backtest: { before: concordance(xs, current), after: null, delta: null }, recommendations, proposedWeights: null };
  }
  const mean = (list: OutcomeSnapshot[], k: DimensionKey) => { const v = list.map((x) => x.dimensions[k]).filter((n): n is number => n != null); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const proposed = { ...current };
  const changes: CalibrationProposal["changes"] = [];
  for (const k of DIMENSION_KEYS) {
    const pm = mean(pos, k), nm = mean(neg, k);
    if (pm == null || nm == null) continue;
    const diff = pm - nm;
    // Small, bounded steps: ±0.25 per proposal, weights kept within 0.25–2.5.
    const step = diff >= 1 ? 0.25 : diff <= -0.5 ? -0.25 : 0;
    if (!step) continue;
    const to = Math.max(0.25, Math.min(2.5, Math.round((current[k] + step) * 100) / 100));
    if (to !== current[k]) { proposed[k] = to; changes.push({ dimension: k, from: current[k], to, positiveMean: Math.round(pm * 100) / 100, negativeMean: Math.round(nm * 100) / 100 }); }
  }
  const before = concordance(xs, current), after = changes.length ? concordance(xs, proposed) : before;
  const delta = before != null && after != null ? Math.round((after - before) * 1000) / 1000 : null;
  const improves = delta != null && delta > 0;
  return {
    sufficient: true,
    reason: !changes.length ? "No dimension separates positive from negative outcomes enough to change its weight." : improves ? `Backtest: ranking concordance ${before} → ${after} on ${xs.length} recorded outcomes.` : `The changes do not improve ranking on recorded outcomes (${before} → ${after}); not recommended.`,
    sample, changes: improves ? changes : [], backtest: { before, after, delta }, recommendations, proposedWeights: improves ? proposed : null,
  };
}
