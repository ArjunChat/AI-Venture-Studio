/**
 * Commercial attractiveness score (pure, deterministic).
 *
 * Fourteen dimensions, each scored on a 1–5 scale in half points, or left
 * unscored when there is no basis. Every score carries its reasons, its basis
 * label (evidence, published data, heuristic) and the evidence behind it.
 *
 * The overall result is a BAND, not a number: weighted mean of scored
 * dimensions, reported only when enough evidence-based dimensions are scored.
 * Heuristic dimensions (business-type rules of thumb) can move the band at
 * most by their weight and never on their own: without evidence-based
 * dimensions the band is "insufficient".
 *
 * The 14 dimensions also feed the existing 14-criteria evaluation engine
 * (as draft assessments on its 1–10 scale) so one scoring history is kept.
 */
import type { CriterionAssessment, CriterionKey } from "@/lib/intelligence/evaluation";
import type { DemandIntelligence } from "./demand";
import type { CompetitiveLandscape } from "./competition";
import type { MarketIntelligence } from "./market";
import type { Sizing } from "./sizing";
import { DIMENSIONS, PROFILES, type DimensionKey, type ProfileKey } from "./profiles";

export type ScoreBasis = "evidence" | "published_data" | "heuristic" | "none";
export interface DimensionScore {
  key: DimensionKey;
  label: string;
  score: number | null;
  basis: ScoreBasis;
  reasons: string[];
  evidence: { text: string; url: string | null }[];
  weight: number;
}

export type CommercialBand = "strong" | "promising" | "mixed" | "weak" | "insufficient";
export const COMMERCIAL_BAND_LABELS: Record<CommercialBand, string> = {
  strong: "Strong", promising: "Promising", mixed: "Mixed", weak: "Weak", insufficient: "Insufficient evidence",
};

export interface CommercialScore {
  profile: ProfileKey;
  dimensions: DimensionScore[];
  band: CommercialBand;
  /** Weighted mean, rounded to the half point, shown only with its band. */
  indicative: number | null;
  coverage: { scored: number; evidenceBased: number; total: number };
  strengths: string[];
  weaknesses: string[];
  caveat: string;
}

export interface CommercialInputs {
  profile: ProfileKey;
  market: MarketIntelligence;
  demand: DemandIntelligence;
  landscape: CompetitiveLandscape;
  sizing: Sizing;
  evidenceQuality: { grade: string; reliability: number | null; independentSources: number; verified: number };
  distribution: { channels: string[]; segmentNamed: boolean };
  regulatedIndustry: boolean;
  /** Calibrated weights a person applied (tested and recorded); defaults to the profile's. */
  weights?: Partial<Record<DimensionKey, number>> | null;
}

const half = (n: number) => Math.max(1, Math.min(5, Math.round(n * 2) / 2));
const MIN_EVIDENCE_DIMENSIONS = 4;

export function scoreCommercial(i: CommercialInputs): CommercialScore {
  const p = { ...PROFILES[i.profile], weights: { ...PROFILES[i.profile].weights, ...(i.weights ?? {}) } };
  const out: DimensionScore[] = [];
  const put = (key: DimensionKey, score: number | null, basis: ScoreBasis, reasons: string[], evidence: { text: string; url: string | null }[] = []) =>
    out.push({ key, label: DIMENSIONS.find((d) => d.key === key)!.label, score: score == null ? null : half(score), basis: score == null ? "none" : basis, reasons, evidence: evidence.slice(0, 3), weight: p.weights[key] });
  const heur = (key: DimensionKey, extra: string[] = []) => { const h = p.heuristics[key]; if (h) put(key, h.score, "heuristic", [`${p.label} rule of thumb: ${h.reason}`, ...extra]); else put(key, null, "none", ["No basis."]); };

  // Market attractiveness: published counts and growth.
  const n = i.market.potentialCustomers.value, g = i.market.growth.establishmentsPct.value;
  if (n != null) {
    let s = n >= 100_000 ? 4.5 : n >= 25_000 ? 4 : n >= 5_000 ? 3 : n >= 1_000 ? 2 : 1.5;
    const r = [`${n.toLocaleString("en-US")} potential customer establishments (Census CBP).`];
    if (g != null) { if (g >= 2) { s += 0.5; r.push(`Establishments grew ${g}% (${i.market.growth.period}).`); } else if (g <= -2) { s -= 0.5; r.push(`Establishments fell ${g}% (${i.market.growth.period}).`); } else r.push(`Establishment count roughly flat (${g}%).`); }
    put("market_attractiveness", s, "published_data", r, i.market.potentialCustomers.sources.slice(0, 1).map((s) => ({ text: s.label, url: s.url })));
  } else put("market_attractiveness", null, "none", [i.market.potentialCustomers.basis]);

  // Demand.
  const d = i.demand.score;
  if (d.band === "none") put("customer_demand", null, "none", ["No sourced items."]);
  else put("customer_demand", 1 + (d.points / d.max) * 4, "evidence", [`Demand evidence ${d.band} (${d.points}/${d.max} on the evidence ladder).`, i.demand.complaintVsIntent.note],
    [...i.demand.willingnessToPay.quotes, ...i.demand.severity.quotes].map((e) => ({ text: e.text, url: e.url })));

  // Evidence quality.
  const eq = i.evidenceQuality;
  if (eq.independentSources === 0) put("evidence_quality", null, "none", ["No independent sources."]);
  else {
    const s = 1 + Math.min(2, eq.independentSources / 3) + (eq.reliability ?? 0.4) * 1.5 + (eq.verified > 0 ? 0.5 : 0);
    put("evidence_quality", s, "evidence", [`${eq.independentSources} independent source(s); reliability ${eq.reliability != null ? Math.round(eq.reliability * 100) + "%" : "unknown"}; grade ${eq.grade}.`, eq.verified ? `${eq.verified} item(s) verified by a person.` : "Nothing verified by a person yet."]);
  }

  // Willingness to pay.
  const w = i.demand.willingnessToPay;
  if (w.validated) put("willingness_to_pay", 4.5, "evidence", ["A recorded experiment validated willingness to pay."]);
  else if (w.origins > 0 || i.sizing.acv.source === "competitor_price") {
    const s = 2 + Math.min(1.5, w.origins * 0.5) + (i.sizing.acv.source === "competitor_price" ? 0.5 : 0);
    put("willingness_to_pay", s, "evidence", [w.basis, ...(i.sizing.acv.source === "competitor_price" ? ["Competitors charge for this (observed prices)."] : [])], w.quotes.map((e) => ({ text: e.text, url: e.url })));
  } else put("willingness_to_pay", null, "none", [w.basis]);

  // Competition: only when the landscape has been researched.
  const L = i.landscape;
  if (!L.visibility.researched) put("competition", null, "none", [L.visibility.note]);
  else {
    let s = L.visibility.profiled >= 8 ? 2 : L.visibility.profiled >= 4 ? 3 : 3.5;
    const r = [L.visibility.note];
    if (L.differentiation.length) { s += 0.5; r.push(`${L.differentiation.length} differentiation opening(s) backed by sources.`); }
    if (L.visibility.publicCompanies) { s -= 0.5; r.push(`${L.visibility.publicCompanies} public company competitor(s).`); }
    put("competition", s, "evidence", r, L.differentiation.flatMap((x) => x.evidence));
  }

  // Distribution accessibility.
  const dr: string[] = []; let ds = 3; let dk = 0;
  if (i.distribution.segmentNamed) { dk++; dr.push("The customer segment is named, so it can be targeted."); ds += 0.5; } else dr.push("No specific customer segment is named.");
  if (i.distribution.channels.length) { dk++; dr.push(`Channel hypotheses: ${i.distribution.channels.slice(0, 3).join(", ")} (untested).`); }
  if (i.sizing.acquisitionDifficulty.band !== "unknown") { dk++; ds += i.sizing.acquisitionDifficulty.band === "low" ? 1 : i.sizing.acquisitionDifficulty.band === "high" ? -1 : 0; dr.push(`Acquisition difficulty ${i.sizing.acquisitionDifficulty.band}.`); }
  put("distribution_accessibility", dk >= 2 ? ds : null, "heuristic", dk >= 2 ? dr : ["Too little is known about the customer or channels.", ...dr]);

  // Revenue potential.
  const sam = i.sizing.samUsd.value;
  if (sam != null) put("revenue_potential", sam >= 1e9 ? 5 : sam >= 2.5e8 ? 4 : sam >= 5e7 ? 3 : sam >= 1e7 ? 2 : 1, i.sizing.acv.source === "competitor_price" ? "published_data" : "heuristic", [`Serviceable market ~$${sam.toLocaleString("en-US")} a year: ${i.sizing.samUsd.basis}`, i.sizing.acv.basis]);
  else put("revenue_potential", null, "none", [i.sizing.samUsd.basis]);

  heur("gross_margin");
  heur("development_complexity", i.regulatedIndustry ? ["Regulated data adds compliance work."] : []);
  heur("capital_requirements");
  heur("time_to_first_revenue");
  heur("defensibility");
  heur("scalability");
  // Regulatory risk: regulated industry or heavy Federal Register activity lowers it.
  const docs = i.market.regulations.value?.documents ?? null;
  if (docs == null && !i.regulatedIndustry) put("regulatory_risk", null, "none", ["Regulatory activity not retrieved."]);
  else {
    const s = i.regulatedIndustry ? 2 : docs != null && docs >= 100 ? 2.5 : docs != null && docs >= 20 ? 3.5 : 4.5;
    put("regulatory_risk", s, docs != null ? "published_data" : "heuristic", [
      ...(i.regulatedIndustry ? ["The industry handles regulated data or activity."] : []),
      ...(docs != null ? [`${docs} Federal Register document(s) mention "${i.market.regulations.value!.phrase}" since ${i.market.regulations.value!.since}.`] : []),
    ], (i.market.regulations.value?.recent ?? []).map((r) => ({ text: r.title, url: r.url })));
  }

  const order = DIMENSIONS.map((x) => x.key);
  out.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  const scored = out.filter((x) => x.score != null);
  const evidenceBased = scored.filter((x) => x.basis === "evidence" || x.basis === "published_data");
  const wsum = scored.reduce((a, x) => a + x.weight, 0);
  const mean = wsum ? scored.reduce((a, x) => a + x.score! * x.weight, 0) / wsum : null;
  const evMean = evidenceBased.length ? evidenceBased.reduce((a, x) => a + x.score! * x.weight, 0) / evidenceBased.reduce((a, x) => a + x.weight, 0) : null;
  let band: CommercialBand = "insufficient";
  if (evidenceBased.length >= MIN_EVIDENCE_DIMENSIONS && mean != null && evMean != null) {
    // The evidence-based mean caps the band: heuristics cannot lift a weak evidence picture.
    const m = Math.min(mean, evMean + 0.5);
    band = m >= 4 ? "strong" : m >= 3.4 ? "promising" : m >= 2.6 ? "mixed" : "weak";
    const demand = out.find((x) => x.key === "customer_demand")!;
    if (band === "strong" && (demand.score ?? 0) < 4) band = "promising";
  }
  return {
    profile: i.profile, dimensions: out, band,
    indicative: band === "insufficient" || mean == null ? null : Math.round(mean * 2) / 2,
    coverage: { scored: scored.length, evidenceBased: evidenceBased.length, total: out.length },
    strengths: scored.filter((x) => x.score! >= 4 && x.basis !== "heuristic").map((x) => `${x.label}: ${x.reasons[0]}`).slice(0, 4),
    weaknesses: scored.filter((x) => x.score! <= 2).map((x) => `${x.label}: ${x.reasons[0]}`).slice(0, 4),
    caveat: `Band, not a precise score. ${evidenceBased.length} of ${out.length} dimensions rest on evidence or published data; the rest are ${p.label} rules of thumb or unscored. ${band === "insufficient" ? `At least ${MIN_EVIDENCE_DIMENSIONS} evidence-based dimensions are needed for a band.` : ""}`.trim(),
  };
}

/** Maps the 14 dimensions onto the 14 evaluation criteria (1–10), for the existing engine. */
const TO_CRITERION: Partial<Record<DimensionKey, CriterionKey>> = {
  customer_demand: "problem_severity", market_attractiveness: "market_opportunity", willingness_to_pay: "willingness_to_pay", competition: "competitive_intensity",
  development_complexity: "technical_feasibility", time_to_first_revenue: "time_to_mvp", capital_requirements: "capital_requirements", gross_margin: "gross_margin",
  distribution_accessibility: "distribution_advantage", regulatory_risk: "regulatory_risk", defensibility: "differentiation",
};

export function toCriterionAssessments(c: CommercialScore): CriterionAssessment[] {
  return c.dimensions.flatMap((d) => {
    const k = TO_CRITERION[d.key];
    if (!k || d.score == null || d.basis === "heuristic") return [];
    return [{
      criterion: k, score: Math.round(d.score * 2), rationale: `${d.label}: ${d.reasons.join(" ")}`,
      evidence: d.evidence.filter((e) => e.url).map((e) => ({ status: "unverified_claim", sourceUrl: e.url })),
    }];
  });
}
