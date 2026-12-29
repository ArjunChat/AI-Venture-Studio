/**
 * Stage E — learning from validation outcomes (pure).
 *
 * People record what validation showed (problem confirmed or not, budget or
 * none, willing or unwilling to pay, experiment succeeded or failed,
 * committed to a pilot, rejected the solution). Each outcome keeps the
 * selection scores as they stood. A calibration proposal:
 *   - needs ≥ 12 outcomes with ≥ 4 on each side;
 *   - moves any criterion weight by at most ±0.25, within 0.25–2.5;
 *   - must improve ranking concordance on the whole sample AND on a
 *     chronological holdout (the latest third), or it is not proposed;
 *   - is only a proposal: an admin applies it, creating a new weight version.
 * Agents never change weights.
 */
import { SELECTION_KEYS, type SelectionCriterion } from "./selection";
import type { ValidationOutcome } from "./types";

export const POSITIVE_VALIDATION: readonly ValidationOutcome[] = ["problem_confirmed", "has_budget", "willing_to_pay", "experiment_succeeded", "committed_to_pilot"];
export const isPositiveValidation = (o: string) => (POSITIVE_VALIDATION as readonly string[]).includes(o);

export interface ValidationSnapshot { outcome: ValidationOutcome; recordedAt: string; scores: Partial<Record<SelectionCriterion, number | null>> }

export const MIN_VALIDATION_OUTCOMES = 12;
export const MIN_VALIDATION_EACH_SIDE = 4;

export function selectionConcordance(xs: ValidationSnapshot[], w: Record<SelectionCriterion, number>): number | null {
  const score = (x: ValidationSnapshot) => { let s = 0, t = 0; for (const k of SELECTION_KEYS) { const v = x.scores[k]; if (v != null) { s += v * w[k]; t += w[k]; } } return t ? s / t : null; };
  const pos = xs.filter((x) => isPositiveValidation(x.outcome)).map(score).filter((v): v is number => v != null);
  const neg = xs.filter((x) => !isPositiveValidation(x.outcome)).map(score).filter((v): v is number => v != null);
  if (!pos.length || !neg.length) return null;
  let g = 0; for (const p of pos) for (const n of neg) g += p > n ? 1 : p === n ? 0.5 : 0;
  return Math.round((g / (pos.length * neg.length)) * 1000) / 1000;
}

export interface SelectionCalibration {
  sufficient: boolean;
  reason: string;
  sample: { total: number; positive: number; negative: number };
  changes: { criterion: SelectionCriterion; from: number; to: number; positiveMean: number; negativeMean: number; explanation: string }[];
  backtest: { before: number | null; after: number | null; holdoutBefore: number | null; holdoutAfter: number | null };
  proposedWeights: Record<SelectionCriterion, number> | null;
}

export function proposeSelectionCalibration(xs: ValidationSnapshot[], current: Record<SelectionCriterion, number>): SelectionCalibration {
  const pos = xs.filter((x) => isPositiveValidation(x.outcome)), neg = xs.filter((x) => !isPositiveValidation(x.outcome));
  const sample = { total: xs.length, positive: pos.length, negative: neg.length };
  const none = (reason: string): SelectionCalibration => ({ sufficient: false, reason, sample, changes: [], backtest: { before: selectionConcordance(xs, current), after: null, holdoutBefore: null, holdoutAfter: null }, proposedWeights: null });
  if (xs.length < MIN_VALIDATION_OUTCOMES || pos.length < MIN_VALIDATION_EACH_SIDE || neg.length < MIN_VALIDATION_EACH_SIDE) {
    return none(`Needs at least ${MIN_VALIDATION_OUTCOMES} validation outcomes with ${MIN_VALIDATION_EACH_SIDE} on each side (have ${pos.length} positive, ${neg.length} negative). Weights stay as they are.`);
  }
  const sorted = [...xs].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const cut = Math.ceil(sorted.length * (2 / 3));
  const train = sorted.slice(0, cut), hold = sorted.slice(cut);
  const tp = train.filter((x) => isPositiveValidation(x.outcome)), tn = train.filter((x) => !isPositiveValidation(x.outcome));
  const mean = (l: ValidationSnapshot[], k: SelectionCriterion) => { const v = l.map((x) => x.scores[k]).filter((n): n is number => n != null); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const proposed = { ...current };
  const changes: SelectionCalibration["changes"] = [];
  for (const k of SELECTION_KEYS) {
    const pm = mean(tp, k), nm = mean(tn, k);
    if (pm == null || nm == null) continue;
    const d = pm - nm, step = d >= 1 ? 0.25 : d <= -0.5 ? -0.25 : 0;
    if (!step) continue;
    const to = Math.max(0.25, Math.min(2.5, Math.round((current[k] + step) * 100) / 100));
    if (to === current[k]) continue;
    proposed[k] = to;
    changes.push({ criterion: k, from: current[k], to, positiveMean: Math.round(pm * 100) / 100, negativeMean: Math.round(nm * 100) / 100,
      explanation: step > 0 ? `Positive outcomes scored ${Math.round(d * 100) / 100} higher on this criterion in the training period.` : `This criterion scored higher for negative outcomes; it may be misleading.` });
  }
  const before = selectionConcordance(xs, current), after = changes.length ? selectionConcordance(xs, proposed) : before;
  const hb = selectionConcordance(hold, current), ha = changes.length ? selectionConcordance(hold, proposed) : hb;
  const improves = before != null && after != null && after > before && (hb == null || ha == null || ha >= hb);
  return {
    sufficient: true,
    reason: !changes.length ? "No criterion separates positive from negative validation outcomes enough to change its weight."
      : improves ? `Backtest: concordance ${before} → ${after}; holdout ${hb ?? "n/a"} → ${ha ?? "n/a"}.` : `Not proposed: the change does not improve ranking on all outcomes and the holdout (${before} → ${after}; holdout ${hb} → ${ha}).`,
    sample, changes: improves ? changes : [], backtest: { before, after, holdoutBefore: hb, holdoutAfter: ha }, proposedWeights: improves ? proposed : null,
  };
}
