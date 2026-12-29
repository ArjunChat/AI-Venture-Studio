/**
 * Stage E — opportunity comparison and venture selection (pure).
 *
 * Seventeen criteria, each scored 1–5 (5 = favourable) or left unknown, with
 * its basis and whether the score rests on first-hand evidence, public
 * evidence or a heuristic. Weights depend on the Stage D business-model
 * profile. Readiness for a pilot is decided by GATES, not by the weighted
 * score: a high score built on public discussion and heuristics never
 * qualifies. The engine may — and often will — recommend no pilot.
 */
import type { Assessment } from "@/lib/market/assessment";
import type { ProfileKey } from "@/lib/market/profiles";
import { isProfileKey } from "@/lib/market/profiles";
import type { EvidenceReview } from "./evidence-register";
import type { CompetitiveValidation } from "./competitive";
import { competitionScore } from "./competitive";
import type { WtpEvaluation } from "./wtp";
import { wtpScore } from "./wtp";
import type { ExperimentRecord, InterviewRecord } from "./types";

export const SELECTION_VERSION = 1;

export const SELECTION_CRITERIA = [
  { key: "problem_severity", label: "Problem severity" },
  { key: "problem_frequency", label: "Problem frequency" },
  { key: "market_size", label: "Market size" },
  { key: "customer_accessibility", label: "Customer accessibility" },
  { key: "evidence_quality", label: "Evidence quality" },
  { key: "existing_spending", label: "Existing customer spending" },
  { key: "willingness_to_pay", label: "Willingness to pay" },
  { key: "competitive_intensity", label: "Competitive intensity (5 = room to win)" },
  { key: "differentiation", label: "Differentiation potential" },
  { key: "distribution_difficulty", label: "Distribution difficulty (5 = easy)" },
  { key: "technical_feasibility", label: "Technical feasibility" },
  { key: "capital_requirements", label: "Capital requirements (5 = little)" },
  { key: "time_to_mvp", label: "Time to MVP (5 = fastest)" },
  { key: "time_to_first_revenue", label: "Time to first revenue (5 = fastest)" },
  { key: "scalability", label: "Scalability" },
  { key: "regulatory_complexity", label: "Regulatory complexity (5 = least)" },
  { key: "founder_execution", label: "Founder execution requirements (5 = least)" },
] as const;
export type SelectionCriterion = (typeof SELECTION_CRITERIA)[number]["key"];
export const SELECTION_KEYS = SELECTION_CRITERIA.map((c) => c.key) as SelectionCriterion[];
export const criterionLabel = (k: string) => SELECTION_CRITERIA.find((c) => c.key === k)?.label ?? k;

type W = Record<SelectionCriterion, number>;
const BASE: W = {
  problem_severity: 1.5, problem_frequency: 1, market_size: 1, customer_accessibility: 1.25, evidence_quality: 1.5, existing_spending: 1.25, willingness_to_pay: 1.5,
  competitive_intensity: 1, differentiation: 1, distribution_difficulty: 1, technical_feasibility: 0.75, capital_requirements: 0.75, time_to_mvp: 0.75, time_to_first_revenue: 1,
  scalability: 0.75, regulatory_complexity: 0.75, founder_execution: 0.75,
};
/** Weight profiles per business model (Stage D profile keys). Rationale in ADR-019. */
export const SELECTION_WEIGHTS: Record<ProfileKey, W> = {
  b2b_saas: { ...BASE, scalability: 1, competitive_intensity: 1.25 },
  vertical_saas: { ...BASE, customer_accessibility: 1.5, regulatory_complexity: 1, differentiation: 1.25 },
  ai_automation: { ...BASE, technical_feasibility: 1.25, existing_spending: 1.5, problem_frequency: 1.25 },
  marketplace: { ...BASE, distribution_difficulty: 1.5, customer_accessibility: 1.5, capital_requirements: 1, scalability: 1 },
  service_business: { ...BASE, scalability: 0.5, time_to_first_revenue: 1.5, founder_execution: 1.25, technical_feasibility: 0.5 },
  data_product: { ...BASE, differentiation: 1.5, regulatory_complexity: 1, technical_feasibility: 1 },
  consumer_software: { ...BASE, distribution_difficulty: 1.5, market_size: 1.25, willingness_to_pay: 1.25, existing_spending: 1 },
};

export type ScoreSource = "first_hand" | "public_evidence" | "published_statistic" | "heuristic" | "unknown";
export interface CriterionScore { key: SelectionCriterion; label: string; score: number | null; weight: number; source: ScoreSource; basis: string }

export interface SubjectInput {
  candidateId: string;
  title: string;
  status: string;
  profile: string | null;
  assessment: Assessment | null;
  review: EvidenceReview;
  wtp: WtpEvaluation;
  competition: CompetitiveValidation;
  interviews: InterviewRecord[];
  experiments: ExperimentRecord[];
  /** Applied weight version for this profile; defaults to SELECTION_WEIGHTS. */
  weights?: Record<SelectionCriterion, number>;
}

export type Readiness = "ready_for_pilot" | "needs_validation" | "insufficient_evidence" | "rejected";
export const READINESS_LABELS: Record<Readiness, string> = {
  ready_for_pilot: "Ready for a pilot decision", needs_validation: "Promising; needs validation", insufficient_evidence: "Insufficient evidence", rejected: "Rejected by evidence",
};

export interface Gate { key: string; label: string; met: boolean; detail: string }

export interface SubjectScore {
  candidateId: string;
  title: string;
  profile: ProfileKey;
  criteria: CriterionScore[];
  weighted: number | null;
  coverage: { scored: number; firstHand: number; total: number };
  readiness: Readiness;
  gates: Gate[];
  blockers: string[];
  strengths: string[];
  weaknesses: string[];
}

const clamp = (n: number) => Math.max(1, Math.min(5, Math.round(n * 2) / 2));
const dim = (a: Assessment | null, k: string) => a?.commercial.dimensions.find((d) => d.key === k) ?? null;
const fromDim = (a: Assessment | null, key: SelectionCriterion, k: string, w: number): CriterionScore => {
  const d = dim(a, k);
  if (!d || d.score == null) return { key, label: criterionLabel(key), score: null, weight: w, source: "unknown", basis: "Not assessed." };
  const src: ScoreSource = d.basis === "published_data" ? "published_statistic" : d.basis === "evidence" ? "public_evidence" : d.basis === "heuristic" ? "heuristic" : "unknown";
  return { key, label: criterionLabel(key), score: d.score, weight: w, source: src, basis: d.reasons[0] ?? d.label };
};
const fromBand = (key: SelectionCriterion, band: string | undefined, w: number, reasons: string[] | undefined): CriterionScore => {
  const s = band === "low" ? 4 : band === "moderate" ? 3 : band === "high" ? 2 : null;
  return { key, label: criterionLabel(key), score: s, weight: w, source: s == null ? "unknown" : "heuristic", basis: reasons?.[0] ?? (s == null ? "Unknown." : `Heuristic band: ${band}.`) };
};

// Only a clear confirmation counts; "partially" is reported but never counted as confirmed.
const confirmedAccounts = (xs: InterviewRecord[]) => new Set(xs.filter((v) => v.problemConfirmed === "confirmed").map((v) => v.accountLabel.trim().toLowerCase())).size;
const accountCount = (xs: InterviewRecord[]) => new Set(xs.map((v) => v.accountLabel.trim().toLowerCase())).size;

export function scoreSubject(s: SubjectInput): SubjectScore {
  const a = s.assessment;
  const profile: ProfileKey = isProfileKey(s.profile) ? s.profile : isProfileKey(a?.profile) ? a!.profile : "b2b_saas";
  const W = s.weights ?? SELECTION_WEIGHTS[profile];
  const iv = s.interviews, n = accountCount(iv), conf = confirmedAccounts(iv);
  const c: CriterionScore[] = [];
  const L = criterionLabel;

  // Severity and frequency: first-hand when interviews exist, otherwise public evidence capped at 3.
  if (n >= 3) {
    const sev = iv.filter((v) => v.urgency === "high" || (v.problemCostUsdPerYear ?? 0) > 0).length / iv.length;
    c.push({ key: "problem_severity", label: L("problem_severity"), score: clamp(1 + 4 * sev * (conf / n)), weight: W.problem_severity, source: "first_hand", basis: `${conf} of ${n} accounts confirmed the problem; ${Math.round(sev * 100)}% report high urgency or a cost.` });
    const freq = iv.filter((v) => v.frequency === "daily" || v.frequency === "weekly").length / iv.length;
    c.push({ key: "problem_frequency", label: L("problem_frequency"), score: clamp(1 + 4 * freq), weight: W.problem_frequency, source: "first_hand", basis: `${Math.round(freq * 100)}% meet it daily or weekly.` });
  } else {
    const lvl = a?.demand.severity.level;
    c.push({ key: "problem_severity", label: L("problem_severity"), score: lvl === "repeated" ? 3 : lvl === "indicated" ? 2 : null, weight: W.problem_severity, source: lvl && lvl !== "none_observed" ? "public_evidence" : "unknown", basis: lvl ? `Public posts: severity ${lvl.replace(/_/g, " ")} (capped at 3 without interviews).` : "Unknown." });
    const m = a?.demand.frequency.mentions ?? 0;
    c.push({ key: "problem_frequency", label: L("problem_frequency"), score: m ? clamp(Math.min(3, 1 + m / 10)) : null, weight: W.problem_frequency, source: m ? "public_evidence" : "unknown", basis: m ? `${m} public mention(s); mentions are not occurrences (capped at 3).` : "Unknown." });
  }
  c.push(fromDim(a, "market_size", "market_attractiveness", W.market_size));
  {
    const d = fromDim(a, "customer_accessibility", "distribution_accessibility", W.customer_accessibility);
    if (n >= 5) c.push({ ...d, score: clamp(Math.max(d.score ?? 3, 3.5)), source: "first_hand", basis: `${n} accounts were reached for interviews. ${d.basis}` });
    else c.push(d);
  }
  {
    const r = s.review, verified = r.counts.verified_fact, corr = r.counts.corroborated_fact, user = r.counts.user_provided;
    const score = r.firstHandEvidence ? clamp(2 + Math.min(2, conf / 4) + (verified > 2 ? 0.5 : 0) + (r.conflicts.some((x) => x.blocking) ? -1 : 0)) : verified + corr > 0 ? 2 : r.independentPublicSources >= 2 ? 1.5 : 1;
    c.push({ key: "evidence_quality", label: L("evidence_quality"), score, weight: W.evidence_quality, source: r.firstHandEvidence ? "first_hand" : "public_evidence", basis: `${verified} verified, ${corr} corroborated, ${user} user-provided claim(s); ${r.duplicates.length} duplicate(s), ${r.conflicts.length} conflict(s), ${r.stale.length} stale.` });
  }
  {
    const w = s.wtp;
    if (w.existingSpend.accounts) c.push({ key: "existing_spending", label: L("existing_spending"), score: clamp(1 + Math.min(4, w.existingSpend.accounts)), weight: W.existing_spending, source: "first_hand", basis: `${w.existingSpend.accounts} account(s) report current spend (median $${Math.round(w.existingSpend.medianUsdPerYear ?? 0)}/yr).` });
    else if (w.alternativesCost.lowUsdPerYear != null) c.push({ key: "existing_spending", label: L("existing_spending"), score: 2, weight: W.existing_spending, source: "public_evidence", basis: "Competitors publish prices, so someone pays; these customers' spend is unknown." });
    else c.push({ key: "existing_spending", label: L("existing_spending"), score: null, weight: W.existing_spending, source: "unknown", basis: "Unknown." });
    const ws = wtpScore(w);
    c.push({ key: "willingness_to_pay", label: L("willingness_to_pay"), score: ws, weight: W.willingness_to_pay, source: w.strength === "none" || w.strength === "public_statements_only" ? (ws == null ? "unknown" : "public_evidence") : "first_hand", basis: w.summary });
  }
  {
    const cs = competitionScore(s.competition);
    c.push({ key: "competitive_intensity", label: L("competitive_intensity"), score: cs, weight: W.competitive_intensity, source: cs == null ? "unknown" : s.competition.cards.some((x) => x.origin === "recorded_by_person") ? "first_hand" : "public_evidence", basis: s.competition.intensity.basis });
    const diffs = s.competition.cards.filter((x) => x.differentiation).length + s.competition.differentiation.length;
    c.push({ key: "differentiation", label: L("differentiation"), score: diffs ? clamp(Math.min(3.5, 2 + diffs / 2)) : null, weight: W.differentiation, source: diffs ? "public_evidence" : "unknown", basis: diffs ? `${diffs} differentiation angle(s) from sourced complaints or weaknesses; untested (capped at 3.5).` : "No differentiation angle evidenced." });
  }
  c.push(fromBand("distribution_difficulty", a?.sizing.acquisitionDifficulty.band, W.distribution_difficulty, a?.sizing.acquisitionDifficulty.reasons));
  c.push(fromDim(a, "technical_feasibility", "development_complexity", W.technical_feasibility));
  c.push(fromDim(a, "capital_requirements", "capital_requirements", W.capital_requirements));
  {
    const dev = dim(a, "development_complexity")?.score ?? null;
    c.push({ key: "time_to_mvp", label: L("time_to_mvp"), score: dev, weight: W.time_to_mvp, source: dev == null ? "unknown" : "heuristic", basis: dev == null ? "Unknown." : "Planning heuristic from development complexity (no MVP has been scoped)." });
  }
  c.push(fromDim(a, "time_to_first_revenue", "time_to_first_revenue", W.time_to_first_revenue));
  c.push(fromDim(a, "scalability", "scalability", W.scalability));
  c.push(fromDim(a, "regulatory_complexity", "regulatory_risk", W.regulatory_complexity));
  {
    const op = a?.sizing.operationalComplexity.band;
    c.push(fromBand("founder_execution", op, W.founder_execution, a?.sizing.operationalComplexity.reasons));
  }

  const scored = c.filter((x) => x.score != null);
  const wsum = scored.reduce((t, x) => t + x.weight, 0);
  const weighted = scored.length >= 9 && wsum ? Math.round((scored.reduce((t, x) => t + x.score! * x.weight, 0) / wsum) * 10) / 10 : null;

  // ---- Readiness gates (evidence-based; the weighted score is not a gate) ----
  const wtp = s.wtp;
  const refuted = s.experiments.filter((x) => x.status === "completed" && x.outcome === "refuted").length;
  const supported = s.experiments.filter((x) => x.status === "completed" && x.outcome === "supported").length;
  const notConfirmed = iv.filter((v) => v.problemConfirmed === "not_confirmed").length;
  const blocking = s.review.conflicts.filter((x) => x.blocking);
  const gates: Gate[] = [
    { key: "interviews", label: "At least 8 accounts interviewed", met: n >= 8, detail: `${n} account(s)` },
    { key: "problem_confirmed", label: "Problem confirmed by ≥ 60% of accounts (and ≥ 5)", met: n > 0 && conf >= 5 && conf / n >= 0.6, detail: `${conf} of ${n}` },
    { key: "spend_or_budget", label: "Existing spend or budget in ≥ 3 accounts", met: wtp.existingSpend.accounts >= 3 || wtp.budget.has >= 3, detail: `spend ${wtp.existingSpend.accounts}, budget ${wtp.budget.has}` },
    { key: "commitment", label: "Written commitment (LOI or stronger) from ≥ 2 accounts", met: wtp.ladder.filter((l) => l.commitment).reduce((t, l) => t + l.accounts, 0) >= 2, detail: wtp.summary },
    { key: "experiment", label: "At least one completed experiment supports the hypothesis", met: supported > 0, detail: `${supported} supported, ${refuted} refuted` },
    { key: "no_blocking_conflict", label: "No blocking evidence conflict", met: blocking.length === 0, detail: blocking.map((x) => x.topic).join("; ") || "none" },
  ];
  const blockers = gates.filter((g) => !g.met).map((g) => `${g.label} — ${g.detail}`);
  let readiness: Readiness;
  if (s.status === "rejected" || s.status === "merged" || (refuted > 0 && supported === 0) || (n >= 5 && notConfirmed / n > 0.6)) readiness = "rejected";
  else if (gates.every((g) => g.met)) readiness = "ready_for_pilot";
  else if (!s.review.firstHandEvidence) readiness = "insufficient_evidence";
  else readiness = "needs_validation";

  const strengths = scored.filter((x) => x.score! >= 4).sort((p, q) => q.score! * q.weight - p.score! * p.weight).slice(0, 4).map((x) => `${x.label}: ${x.basis}`);
  const weaknesses = c.filter((x) => x.score == null || x.score <= 2).sort((p, q) => q.weight - p.weight).slice(0, 4).map((x) => `${x.label}: ${x.score == null ? "unknown" : x.basis}`);
  return { candidateId: s.candidateId, title: s.title, profile, criteria: c, weighted, coverage: { scored: scored.length, firstHand: c.filter((x) => x.source === "first_hand").length, total: c.length }, readiness, gates, blockers, strengths, weaknesses };
}

// ---------------------------------------------------------------------------
// Portfolio comparison, shortlist and pilot recommendation
// ---------------------------------------------------------------------------
export interface PilotRecommendation {
  candidateId: string;
  title: string;
  thesis: string;
  targetCustomer: string;
  problem: string;
  marketEvidence: string[];
  commercialOpportunity: string;
  positioning: string;
  businessModel: string;
  mvpScope: string[];
  goToMarket: string[];
  operatingCosts: { item: string; monthlyUsd: number; basis: string }[];
  assumptions: string[];
  risks: string[];
  milestones: { label: string; byWeek: number; measure: string }[];
  reasonsToProceed: string[];
  reasonsToReject: string[];
  requiresApproval: string[];
}

export interface Selection {
  version: number;
  generatedAt: string;
  compared: SubjectScore[];
  shortlist: { candidateId: string; title: string; rank: number; readiness: Readiness; weighted: number | null; reasons: string[] }[];
  outcome: "pilot_recommended" | "none_ready";
  recommendation: PilotRecommendation | null;
  noneReadyReason: string | null;
  nextSteps: string[];
  method: string[];
}

const READINESS_ORDER: Record<Readiness, number> = { ready_for_pilot: 0, needs_validation: 1, insufficient_evidence: 2, rejected: 3 };

export function selectVenture(subjects: SubjectInput[], now: string): Selection {
  const scored = subjects.map(scoreSubject);
  const order = [...scored].sort((p, q) => READINESS_ORDER[p.readiness] - READINESS_ORDER[q.readiness]
    || q.coverage.firstHand - p.coverage.firstHand || (q.weighted ?? 0) - (p.weighted ?? 0) || p.title.localeCompare(q.title));
  const shortlist = order.filter((x) => x.readiness !== "rejected").slice(0, 3).map((x, i) => ({
    candidateId: x.candidateId, title: x.title, rank: i + 1, readiness: x.readiness, weighted: x.weighted,
    reasons: [READINESS_LABELS[x.readiness], ...(x.strengths.length ? x.strengths.slice(0, 2) : ["No criterion scores 4 or more yet."]), ...(x.blockers.length ? [`Blocked by: ${x.blockers[0]}`] : [])],
  }));
  const ready = order.filter((x) => x.readiness === "ready_for_pilot");
  const best = ready[0] ?? null;
  const subject = best ? subjects.find((x) => x.candidateId === best.candidateId)! : null;
  const recommendation = best && subject ? buildRecommendation(subject, best) : null;
  const top = order[0];
  return {
    version: SELECTION_VERSION, generatedAt: now, compared: order, shortlist,
    outcome: recommendation ? "pilot_recommended" : "none_ready", recommendation,
    noneReadyReason: recommendation ? null : !subjects.length ? "No candidates are under validation."
      : `No candidate meets every pilot gate.${top ? ` Closest: "${top.title}" (${READINESS_LABELS[top.readiness].toLowerCase()}), blocked by ${top.blockers.length} gate(s): ${top.blockers.slice(0, 2).join("; ")}.` : ""} Selecting a winner now would rest on public discussion and heuristics, not on customer evidence.`,
    nextSteps: recommendation
      ? ["A person reviews the recommendation and decides; promotion to a venture needs an approval.", "Any outreach, spending or commitment in the plan needs its own approval."]
      : shortlist.slice(0, 3).map((x) => { const s = scored.find((y) => y.candidateId === x.candidateId)!; return `${x.title}: ${s.gates.find((g) => !g.met)?.label ?? "review"} next.`; }),
    method: [
      "17 criteria scored 1–5 (5 favourable) or left unknown; each shows whether it rests on first-hand, public, published or heuristic evidence.",
      "Weights depend on the business-model profile; unknown criteria are excluded, and no weighted score is shown with fewer than 9 scored.",
      "A pilot is recommended only when every evidence gate is met; the weighted score orders the shortlist but never qualifies a candidate.",
      "Public posts can raise a candidate to 'insufficient evidence' at most; interviews, commitments and experiments are needed beyond that.",
    ],
  };
}

/** Shortens at a word boundary, with an ellipsis, so no sentence ends mid-word. */
const clip = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);

function buildRecommendation(s: SubjectInput, x: SubjectScore): PilotRecommendation {
  const a = s.assessment, w = s.wtp;
  const conf = confirmedAccounts(s.interviews), n = accountCount(s.interviews);
  const seg = a?.market.potentialCustomers.range ? `${a.market.targetIndustry.codes.map((c) => c.title ?? c.code).join(", ")} with ${a.market.potentialCustomers.range.min}${a.market.potentialCustomers.range.max ? `–${a.market.potentialCustomers.range.max}` : "+"} employees` : s.interviews[0]?.segment ?? "the interviewed segment";
  // Price per account: the median recurring commitment, annualised, of the strongest rung that records one.
  const price = [...w.ladder].reverse().find((l) => l.commitment && l.medianAnnualUsd != null);
  const monthly = price?.medianAnnualUsd ? Math.round(price.medianAnnualUsd / 12) : a?.sizing.acv.valueUsd ? Math.round(a.sizing.acv.valueUsd / 12) : null;
  const statements = s.interviews.flatMap((v) => v.statements.slice(0, 1).map((t) => `“${clip(t, 160)}” — ${v.intervieweeRole}, ${v.accountLabel} (interview, user-provided)`)).slice(0, 3);
  return {
    candidateId: s.candidateId, title: s.title,
    thesis: `${seg} report a recurring problem (${conf} of ${n} accounts confirmed it) and spend or budget for it; a focused product can win a first paying cohort.`,
    targetCustomer: seg,
    problem: clip(a?.validationPack.hypotheses[0]?.statement ?? s.title, 400),
    marketEvidence: [
      ...(a?.market.potentialCustomers.value != null ? [`${a.market.potentialCustomers.value.toLocaleString("en-US")} potential customers (${a.sources.find((p) => p.dataset === "census_cbp")?.label ?? "published statistics"}).`] : []),
      `${conf} of ${n} interviewed accounts confirmed the problem.`, ...statements,
    ],
    commercialOpportunity: `${w.summary} Existing spend median ${w.existingSpend.medianUsdPerYear != null ? `$${Math.round(w.existingSpend.medianUsdPerYear)}/yr` : "unknown"}.${a?.sizing.samUsd.value != null ? ` Serviceable market about $${Math.round(a.sizing.samUsd.value).toLocaleString("en-US")}/yr (customer count × contract value).` : ""}`,
    positioning: s.competition.cards.find((c) => c.differentiation)?.differentiation ?? "Position against the manual workflow customers use today (untested).",
    businessModel: `${a?.profileLabel ?? x.profile} subscription${monthly ? ` at about $${monthly}/month per account (from ${price ? "recorded commitments" : "the assessment's contract value"})` : ""}.`,
    mvpScope: ["The single workflow interviewees described most often, end to end", "Import from the tool they use today", "One report that shows the outcome they measure", "Nothing else until five accounts use it weekly"],
    goToMarket: ["Start with the accounts that signed letters of intent", "Founder-led sales to the confirmed segment; no paid advertising without approval", "Ask each pilot account for one referral, with consent"],
    operatingCosts: [
      { item: "Hosting and database (existing free tiers)", monthlyUsd: 0, basis: "Within current free plan limits; any upgrade needs approval." },
      { item: "AI model calls", monthlyUsd: 0, basis: "Budget is $0; deterministic processing only unless a budget is approved." },
      { item: "Founder time", monthlyUsd: 0, basis: "Not costed; the main constraint." },
    ],
    assumptions: ["Pilot accounts behave like the wider segment", "The price recorded in commitments holds after the pilot", "The workflow can be built without regulated data handling beyond what pilots agree"],
    risks: [...x.weaknesses.slice(0, 3), "Small sample: commitments from a few accounts may not generalise"],
    milestones: [
      { label: "Pilot scope signed with LOI accounts", byWeek: 2, measure: "Signed scope per account" },
      { label: "First account using it weekly", byWeek: 6, measure: "Weekly active accounts ≥ 1" },
      { label: "Three accounts using it weekly", byWeek: 10, measure: "Weekly active accounts ≥ 3" },
      { label: "First paid conversion", byWeek: 14, measure: "Signed paid agreement (admin-recorded)" },
    ],
    reasonsToProceed: x.gates.filter((g) => g.met).map((g) => `${g.label} (${g.detail})`),
    reasonsToReject: [...x.weaknesses, ...s.review.conflicts.map((c) => `Unresolved: ${c.topic}`)].slice(0, 5),
    requiresApproval: ["Promoting the candidate to a venture", "Any customer contact, publishing or spending in the pilot", "Signing pilot agreements or taking payment"],
  };
}
