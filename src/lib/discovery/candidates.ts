/**
 * Candidate builder (pure, deterministic).
 *
 * Turns a qualifying signal cluster into an opportunity candidate. Everything
 * on a candidate is one of:
 *   - externally sourced evidence (verbatim quote + link + retrieval date)
 *   - a deterministic count with its basis
 *   - a HYPOTHESIS, labelled as such (solution, business model, pricing,
 *     distribution) — untested by definition
 *   - null / listed under missingInformation when nothing supports a value.
 *
 * Nothing here invents customer interviews, sales, demand, market sizes or
 * validation results. The preliminary score uses the 14-criteria engine and
 * scores ONLY criteria the evidence can speak to; the rest stay unscored.
 */
import { evaluate, type CriterionAssessment, type Evaluation } from "@/lib/intelligence/evaluation";
import type { BusinessModel } from "@/lib/intelligence/business-models";
import { findDuplicate, type ExistingOpportunity } from "@/lib/research/synthesis";
import type { ResearchDimension } from "@/lib/research/types";
import { connector } from "./connectors";
import { sentences } from "./normalize";
import { clusterReliability, industryLabel, signalLabel, type ItemExtraction, type ItemForSignals, type SignalCluster, type SignalType } from "./signals";

export type ResultLabel = "deterministic_extraction" | "model_generated_analysis" | "externally_sourced_evidence" | "simulated" | "human_verified";
export const RESULT_LABELS: Record<ResultLabel, string> = {
  deterministic_extraction: "Deterministic extraction",
  model_generated_analysis: "Model-generated analysis",
  externally_sourced_evidence: "Externally sourced evidence",
  simulated: "Simulated",
  human_verified: "Human-verified",
};

export interface EvidenceRef {
  itemId: string;
  connectorId: string;
  url: string;
  title: string;
  quote: string;
  publishedAt: string | null;
  origin: string;
  signals: SignalType[];
  label: "externally_sourced_evidence";
}

export interface Hypothesis { text: string; label: "deterministic_extraction"; status: "untested" }

export interface CandidateIntelligence {
  title: string;
  problemStatement: string;
  targetCustomer: string | null;
  industry: string;
  industryLabel: string;
  signalTypes: { type: SignalType; label: string; items: number }[];
  supportingEvidence: EvidenceRef[];
  independentSources: number;
  alternatives: string[];
  competitors: string[];
  potentialSolution: Hypothesis;
  businessModel: Hypothesis & { model: BusinessModel };
  pricing: Hypothesis;
  distribution: Hypothesis;
  marketAttractiveness: SignalCluster["metrics"];
  evidenceQuality: { grade: "weak" | "moderate"; reliability: number; basis: string };
  keyAssumptions: string[];
  majorRisks: string[];
  missingInformation: string[];
  validationExperiments: string[];
  nextResearchAction: { kind: "market_size" | "willingness_to_pay" | "competitors" | "problem_depth" | "segment"; text: string };
  duplicateOf: { id: string; title: string; similarity: number } | null;
  labels: ResultLabel[];
  generatedBy: "deterministic";
}

const DIMENSION_FOR: Record<SignalType, ResearchDimension> = {
  repeated_complaint: "recurring_problem",
  manual_workflow: "workflow_inefficiency",
  fragmented_market: "inefficient_solution",
  regulatory_complexity: "regulatory_or_tech_change",
  underserved_segment: "underserved_segment",
  inefficient_process: "workflow_inefficiency",
  enabling_technology: "regulatory_or_tech_change",
  hiring_change: "emerging_need",
  emerging_demand: "emerging_need",
  recurring_negative_feedback: "recurring_problem",
  too_expensive_or_complex: "pricing_gap",
};
export const dimensionForSignal = (s: SignalType | null): ResearchDimension => (s ? DIMENSION_FOR[s] : "recurring_problem");

function modelFor(c: SignalCluster): BusinessModel {
  const t = c.types;
  if ((t.manual_workflow ?? 0) + (t.inefficient_process ?? 0) >= Math.max(1, (t.regulatory_complexity ?? 0))) return "workflow_automation";
  if (c.industry === "healthcare_admin" || c.industry === "construction_real_estate" || c.industry === "logistics") return "vertical_software";
  if (c.industry === "ai_workflows") return "ai_enabled_service";
  return "b2b_saas";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildCandidate(
  c: SignalCluster,
  items: ItemForSignals[],
  ex: Map<string, ItemExtraction>,
  opts: { existing?: ExistingOpportunity[]; knownCompetitors?: string[] } = {},
): CandidateIntelligence {
  const byId = new Map(items.map((i) => [i.id, i]));
  // One quote per origin first, so the list shows independent voices, then the rest.
  const refs: EvidenceRef[] = [];
  const seenOrigins = new Set<string>();
  const pass = (first: boolean) => {
    for (const id of c.itemIds) {
      const i = byId.get(id); const e = ex.get(id);
      if (!i || !e || e.quarantined) continue;
      if (first === seenOrigins.has(i.origin)) continue;
      // Spending records and filings carry no problem cue: their first sentence is the evidence.
      const p = e.problemSentences[0] ?? (i.metrics.award_amount_usd != null || i.connectorId === "sec_edgar_fts" ? { text: sentences(i.text)[0] ?? "", signals: [] as SignalType[] } : null);
      if (!p || p.text.length < 10) continue;
      if (refs.some((r) => r.itemId === id || r.quote === p.text)) continue; // identical text reposted is one quote
      seenOrigins.add(i.origin);
      refs.push({ itemId: id, connectorId: i.connectorId, url: i.url, title: i.title, quote: p.text, publishedAt: i.publishedAt, origin: i.origin, signals: p.signals, label: "externally_sourced_evidence" });
    }
  };
  pass(true); pass(false);
  const supportingEvidence = refs.slice(0, 12);

  const segment = c.segments[0] ?? null;
  const primary = c.primaryType;
  const signalTypes = Object.entries(c.types).sort((a, b) => b[1] - a[1]).map(([type, n]) => ({ type: type as SignalType, label: signalLabel(type), items: n }));
  const typesText = signalTypes.slice(0, 3).map((s) => s.label.toLowerCase()).join(", ");
  const title = `${cap(c.theme)}${segment ? ` for ${segment}` : ""}`.slice(0, 200);
  const problemStatement = `Public sources mention ${c.theme}${segment ? ` among ${segment}` : ""} together with ${typesText || "problem signals"} (${c.itemIds.length} items from ${c.origins.length} independent origins). ` +
    `This is a pattern in public text, not a validated problem.`;
  const known = (opts.knownCompetitors ?? []).filter((n) => n.length >= 3);
  const text = items.filter((i) => c.itemIds.includes(i.id)).map((i) => `${i.title} ${i.text}`).join("\n").toLowerCase();
  const competitors = [...new Set([...c.metrics.competitiveIntensity.named, ...known.filter((n) => new RegExp(`\\b${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text))])].slice(0, 15);
  const model = modelFor(c);
  const m = c.metrics;
  const missing: string[] = [];
  if (!segment) missing.push("Target customer: no segment is named consistently by the sources.");
  if (m.marketSize.value == null) missing.push("Market size: unknown (discovery sources do not measure it).");
  if (m.willingnessToPay.value == null && m.existingSpending.value == null) missing.push("Willingness to pay: no source shows spending or an explicit statement about paying.");
  if (m.competitiveIntensity.value == null && !competitors.length) missing.push("Competitors: none identified yet; absence of evidence is not absence of competitors.");
  if (m.severity.level !== "repeated") missing.push("Severity: fewer than two independent sources state a concrete cost, delay or blocker.");
  missing.push("Validation: none. No customer interviews, experiments or sales exist for this candidate.");

  const reliability = clusterReliability(c);
  const grade: "weak" | "moderate" = c.origins.length >= 3 && reliability >= 0.5 ? "moderate" : "weak";
  const nextResearchAction: CandidateIntelligence["nextResearchAction"] = m.willingnessToPay.value == null && m.existingSpending.value == null
    ? { kind: "willingness_to_pay", text: `Look for evidence that ${segment ?? "buyers"} already pay for a workaround (vendor pricing pages, procurement records, job postings for the role).` }
    : !competitors.length ? { kind: "competitors", text: `Map vendors already selling into "${c.theme}" and their pricing.` }
      : !segment ? { kind: "segment", text: "Identify which customer segment experiences this most often." }
        : { kind: "market_size", text: `Estimate the number of ${segment} in the US from a public statistical source (e.g. Census County Business Patterns once configured).` };

  return {
    title,
    problemStatement,
    targetCustomer: segment,
    industry: c.industry,
    industryLabel: industryLabel(c.industry),
    signalTypes,
    supportingEvidence,
    independentSources: c.origins.length,
    alternatives: c.alternatives,
    competitors,
    potentialSolution: { text: `Software that removes the ${primary ? signalLabel(primary).toLowerCase() : "problem"} around ${c.theme}${segment ? ` for ${segment}` : ""}.`, label: "deterministic_extraction", status: "untested" },
    businessModel: { model, text: `${model.replace(/_/g, " ")} (chosen from the dominant signal type; untested).`, label: "deterministic_extraction", status: "untested" },
    pricing: { text: c.alternatives.length ? `Price against the cost of the current alternative (${c.alternatives.slice(0, 2).join(", ")}); no price evidence yet.` : "No pricing evidence; price must be tested.", label: "deterministic_extraction", status: "untested" },
    distribution: { text: segment ? `Reach ${segment} where the signals were found (${[...new Set(c.connectors.map((id) => connector(id)?.label ?? id))].slice(0, 3).join(", ")}); untested.` : "Unknown until a segment is identified.", label: "deterministic_extraction", status: "untested" },
    marketAttractiveness: m,
    evidenceQuality: { grade, reliability, basis: `Unverified public claims from ${c.origins.length} independent origins (source reliability ${reliability}). No item is verified; a person must verify before it counts as fact.` },
    keyAssumptions: [
      `The problem around "${c.theme}" is common beyond the ${c.itemIds.length} items found.`,
      `${segment ? cap(segment) : "The affected customers"} would change their current way of working.`,
      "Someone with budget feels this problem enough to pay.",
    ],
    majorRisks: [
      "Public sources over-represent vocal or technical users.",
      ...(competitors.length ? [`Named organizations already operate here (${competitors.slice(0, 3).join(", ")}).`] : []),
      ...(c.types.regulatory_complexity ? ["Regulatory requirements may change or demand certifications."] : []),
      ...(c.industry === "healthcare_admin" ? ["Healthcare data is regulated (HIPAA): product and research must avoid patient data."] : []),
    ],
    missingInformation: missing,
    validationExperiments: [
      `Problem interviews with 5–10 ${segment ?? "people in the affected role"} (requires your approval; none have been run).`,
      "A landing page or concierge test measuring sign-ups at a stated price (requires your approval).",
      ...(m.existingSpending.value != null ? ["Review the cited federal awards to see what buyers actually purchased."] : []),
    ],
    nextResearchAction,
    duplicateOf: [findDuplicate({ title, problemStatement, segment: segment ?? "" }, opts.existing ?? []), findDuplicate({ title: c.theme, problemStatement: c.theme, segment: "" }, opts.existing ?? [])]
      .filter((d): d is NonNullable<typeof d> => d != null).sort((a, b) => b.similarity - a.similarity)[0] ?? null,
    labels: ["deterministic_extraction", "externally_sourced_evidence"],
    generatedBy: "deterministic",
  };
}

/**
 * Preliminary 14-criteria score. Only criteria with a deterministic,
 * evidence-based reading are scored; each carries its rationale and evidence
 * (unverified claims with sources). Everything else is unscored: never
 * guessed, never averaged in.
 */
export function preliminaryScore(c: CandidateIntelligence): { evaluation: Evaluation; assessments: CriterionAssessment[]; note: string } {
  const ev = c.supportingEvidence.map((r) => ({ status: "unverified_claim", sourceUrl: r.url }));
  const m = c.marketAttractiveness;
  const a: CriterionAssessment[] = [];
  if (m.severity.level === "repeated") a.push({ criterion: "problem_severity", score: 6, rationale: m.severity.basis, evidence: ev });
  else if (m.severity.level === "indicated") a.push({ criterion: "problem_severity", score: 4, rationale: m.severity.basis, evidence: ev });
  if (m.existingSpending.value != null) a.push({ criterion: "willingness_to_pay", score: 6, rationale: m.existingSpending.basis, evidence: ev.slice(0, 5) });
  else if (m.willingnessToPay.value != null) a.push({ criterion: "willingness_to_pay", score: 5, rationale: m.willingnessToPay.basis, evidence: ev.slice(0, 5) });
  const n = c.competitors.length;
  if (n > 0) a.push({ criterion: "competitive_intensity", score: n <= 2 ? 6 : n <= 5 ? 4 : 3, rationale: `${n} organization(s) named by the sources; a lower bound, not a market map.`, evidence: ev.slice(0, 3) });
  if (c.signalTypes.some((s) => s.type === "regulatory_complexity")) a.push({ criterion: "regulatory_risk", score: 4, rationale: "Regulatory documents or compliance language appear in the sources.", evidence: ev.slice(0, 3) });
  const evaluation = evaluate(c.businessModel.model, a.filter((x) => x.score != null));
  return { evaluation, assessments: a.filter((x) => x.score != null), note: "Preliminary, deterministic and unreviewed. Unscored criteria are unknown, not average." };
}

// ---------------------------------------------------------------------------
// Decision draft for a candidate (Decision Analyst)
// ---------------------------------------------------------------------------
export type CandidateDecision = "investigate" | "validate" | "build" | "pause" | "abandon";
export const CONSEQUENTIAL_CANDIDATE_DECISIONS: readonly CandidateDecision[] = ["build", "abandon"];

export interface CandidateDecisionInput {
  independentSources: number;
  evidenceGrade: "weak" | "moderate";
  severity: "none_observed" | "indicated" | "repeated" | null;
  spendingOrWtpKnown: boolean;
  segmentKnown: boolean;
  verifiedEvidence: number;
  validationResults: number;
  newestEvidenceAt: string | null;
  stillQualifies: boolean;
}

/**
 * Rule-based draft. "build" needs human-verified evidence AND recorded
 * validation results, which discovery alone never produces; "abandon" is
 * only suggested when the signal no longer qualifies. Both are consequential:
 * a person decides, through an approval.
 */
export function draftCandidateDecision(i: CandidateDecisionInput, now = new Date()): { decision: CandidateDecision; reasons: string[]; requiresApproval: boolean; nextAction: string } {
  const reasons: string[] = [];
  const stale = i.newestEvidenceAt ? now.getTime() - new Date(i.newestEvidenceAt).getTime() > 180 * 86400_000 : true;
  let decision: CandidateDecision;
  if (!i.stillQualifies) { decision = "abandon"; reasons.push("The signal no longer has enough independent support."); }
  else if (stale) { decision = "pause"; reasons.push("No evidence newer than 180 days."); }
  else if (i.verifiedEvidence > 0 && i.validationResults > 0 && i.spendingOrWtpKnown) { decision = "build"; reasons.push("Verified evidence and recorded validation results exist."); }
  else if (i.evidenceGrade === "moderate" && i.severity === "repeated" && i.segmentKnown) {
    decision = "validate"; reasons.push(`${i.independentSources} independent sources describe a concrete cost or blocker for a named segment.`);
    if (!i.spendingOrWtpKnown) reasons.push("Willingness to pay is unknown: validation must test it.");
  } else {
    decision = "investigate";
    if (i.evidenceGrade === "weak") reasons.push("Evidence is weak (few independent origins).");
    if (i.severity !== "repeated") reasons.push("Severity is not established by two or more independent sources.");
    if (!i.segmentKnown) reasons.push("No consistent target customer.");
  }
  if (i.verifiedEvidence === 0) reasons.push("No evidence has been verified by a person.");
  if (i.validationResults === 0) reasons.push("No validation experiment has been run.");
  const nextAction = {
    investigate: "Request more research on the missing information.",
    validate: "Design a validation experiment (needs your approval before anything external happens).",
    build: "Request approval to promote and plan an MVP.",
    pause: "Keep watching the sources; revisit when new evidence appears.",
    abandon: "Reject the candidate unless new evidence appears.",
  }[decision];
  return { decision, reasons, requiresApproval: CONSEQUENTIAL_CANDIDATE_DECISIONS.includes(decision), nextAction };
}
