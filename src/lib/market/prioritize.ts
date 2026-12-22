/**
 * Opportunity prioritization (pure, deterministic).
 *
 * Classifies each candidate into one of six tiers and explains the call:
 * why it deserves attention, why it may fail, what is missing, the next
 * experiment, and what would justify advancing or rejecting it.
 *
 * A tier is a recommendation for where to spend attention. It never approves
 * a venture: promotion stays behind a person's approval.
 */
import type { CommercialScore } from "./commercial";
import type { DemandIntelligence } from "./demand";

export const TIERS = [
  { key: "high_potential_strong_evidence", label: "High potential, strong evidence", rank: 1 },
  { key: "high_potential_insufficient_evidence", label: "High potential, insufficient evidence", rank: 2 },
  { key: "moderate", label: "Moderate", rank: 3 },
  { key: "insufficient_information", label: "Insufficient information", rank: 4 },
  { key: "weak", label: "Weak", rank: 5 },
  { key: "rejected", label: "Rejected", rank: 6 },
] as const;
export type Tier = (typeof TIERS)[number]["key"];
export const tierLabel = (t: string) => TIERS.find((x) => x.key === t)?.label ?? t;
export const tierRank = (t: string) => TIERS.find((x) => x.key === t)?.rank ?? 9;

export interface PriorityInputs {
  status: string;
  commercial: CommercialScore;
  demand: DemandIntelligence;
  evidence: { items: number; independentSources: number; verified: number; reliability: number | null };
  validation: { validated: number; invalidated: number };
  gaps: string[];
  nextExperiment: string | null;
}

export interface Priority {
  tier: Tier;
  label: string;
  why: string[];
  whyAttention: string[];
  whyMayFail: string[];
  missing: string[];
  experiment: string | null;
  advanceIf: string[];
  rejectIf: string[];
}

const dim = (c: CommercialScore, k: string) => c.dimensions.find((d) => d.key === k);

export function prioritize(i: PriorityInputs): Priority {
  const c = i.commercial, d = i.demand.score;
  const why: string[] = [];
  let tier: Tier;
  const strongEvidence = (d.band === "moderate" || d.band === "strong") && i.evidence.verified > 0 && i.evidence.independentSources >= 3;
  const highPotential = c.band === "strong" || c.band === "promising"
    || ((dim(c, "market_attractiveness")?.score ?? 0) >= 4 && (d.band === "emerging" || d.band === "moderate" || d.band === "strong"));

  if (i.status === "rejected" || i.status === "merged") { tier = "rejected"; why.push(i.status === "merged" ? "Merged into another candidate." : "Rejected by a person."); }
  else if (i.validation.invalidated > 0 && i.validation.validated === 0) { tier = "rejected"; why.push("A recorded experiment invalidated the hypothesis."); }
  else if (i.evidence.items < 3 || i.evidence.independentSources < 2 || (c.band === "insufficient" && d.band !== "moderate" && d.band !== "strong" && !highPotential)) {
    tier = "insufficient_information"; why.push(i.evidence.items < 3 || i.evidence.independentSources < 2 ? "Too few independent sources to judge." : "Not enough evidence-based dimensions to form a view.");
  } else if (highPotential && strongEvidence && c.band !== "mixed" && c.band !== "weak") { tier = "high_potential_strong_evidence"; why.push(`Commercial band ${c.band}; demand evidence ${d.band}, verified by a person.`); }
  else if (highPotential) { tier = "high_potential_insufficient_evidence"; why.push(`Looks attractive (${c.band === "insufficient" ? "market and demand signals" : `commercial band ${c.band}`}) but demand evidence is ${d.band}${i.evidence.verified ? "" : " and nothing is verified by a person"}.`); }
  else if (c.band === "weak") { tier = "weak"; why.push("Commercial dimensions score low."); }
  // Widely raised but unproven demand is missing information, not a weak opportunity.
  else if ((d.band === "anecdotal" || d.band === "weak") && i.evidence.independentSources >= 3) { tier = "insufficient_information"; why.push(`The problem is raised by ${i.evidence.independentSources} independent sources, but demand evidence is ${d.band}: spending, buying intent and validation are not evidenced yet.`); }
  else if (d.band === "anecdotal" || d.band === "weak") { tier = "weak"; why.push(`Demand evidence is ${d.band} from few sources.`); }
  else { tier = "moderate"; why.push(`Commercial band ${c.band}; demand evidence ${d.band}.`); }

  const whyAttention = [...c.strengths];
  if (i.demand.complaintVsIntent.intentOrigins) whyAttention.push(`${i.demand.complaintVsIntent.intentOrigins} independent origin(s) state buying intent.`);
  if (i.demand.workarounds.origins >= 2) whyAttention.push(`People cope with workarounds today (${i.demand.workarounds.named.slice(0, 3).join(", ") || "described in sources"}).`);
  const whyMayFail = [...c.weaknesses];
  if (!i.demand.complaintVsIntent.intentOrigins) whyMayFail.push("Nobody in the sources says they pay or would pay: complaints may not turn into purchases.");
  if (!dim(c, "competition")?.score) whyMayFail.push("Competition has not been mapped: incumbents may already solve this.");
  if (i.validation.invalidated) whyMayFail.push(`${i.validation.invalidated} experiment(s) invalidated part of the hypothesis.`);

  const missing = [...new Set([...c.dimensions.filter((x) => x.score == null).map((x) => `${x.label}: ${x.reasons[0]}`), ...i.gaps])].slice(0, 8);
  const advanceIf = [
    "Problem interviews: at least 6 of 10 target customers describe the problem unprompted and already spend money or time on it.",
    ...(i.demand.willingnessToPay.validated ? [] : ["A pricing test or pilot shows people will pay at the hypothesised price."]),
    ...(dim(c, "competition")?.score ? [] : ["A competitor teardown finds a sourced gap that incumbents leave."]),
    "A person verifies the key evidence and approves promotion.",
  ];
  const rejectIf = [
    "Fewer than 3 of 10 interviewees report the problem as significant, or none spend anything on it.",
    "Well-funded competitors already solve it at a price customers accept, with no sourced gap.",
    "The customer count or price evidence puts the serviceable market below what can sustain the business.",
  ];
  return { tier, label: tierLabel(tier), why, whyAttention: whyAttention.slice(0, 5), whyMayFail: whyMayFail.slice(0, 5), missing, experiment: i.nextExperiment, advanceIf, rejectIf };
}

export interface RankedEntry { id: string; tier: Tier; duplicateOf: string | null; status: string; demandPoints: number; indicative: number | null; independentSources: number; updatedAt: string }

/**
 * Portfolio order: tier, then demand evidence, then commercial indication,
 * then independent sources. Duplicates and merged candidates are hidden;
 * weak and rejected ones are hidden unless asked for.
 */
export function rankPortfolio<T extends RankedEntry>(xs: T[], o: { includeWeak?: boolean } = {}): { shown: T[]; hidden: { duplicates: number; weak: number; rejected: number } } {
  const hidden = { duplicates: 0, weak: 0, rejected: 0 };
  const shown = xs.filter((x) => {
    if (x.duplicateOf || x.status === "merged") { hidden.duplicates++; return false; }
    if (!o.includeWeak && x.tier === "rejected") { hidden.rejected++; return false; }
    if (!o.includeWeak && x.tier === "weak") { hidden.weak++; return false; }
    return true;
  });
  shown.sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || b.demandPoints - a.demandPoints || (b.indicative ?? 0) - (a.indicative ?? 0) || b.independentSources - a.independentSources || b.updatedAt.localeCompare(a.updatedAt));
  return { shown, hidden };
}
