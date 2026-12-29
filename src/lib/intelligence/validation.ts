/**
 * Validation Experiment Engine (pure, deterministic).
 *
 * Turns the weakest or least-evidenced parts of an evaluation into concrete
 * experiments with decision rules set IN ADVANCE (success and failure
 * criteria), so results cannot be rationalised afterwards.
 *
 * Everything generated here is a PLAN (status "planned"). Nothing is ever
 * recorded as executed by this engine: running an experiment is a human act,
 * and experiments that contact people or spend money require an approved
 * approval first (enforced by the database, see migration 20261214000100).
 *
 * Cost figures are planning assumptions (ranges, USD), not quotes.
 */
import type { CriterionKey, Evaluation } from "./evaluation";

import { buildExperiment } from "@/lib/customer-validation/experiments";

export const EXPERIMENT_TYPES = [
  { value: "customer_discovery", label: "Customer discovery interviews" },
  { value: "competitor_analysis", label: "Competitor & substitute analysis" },
  { value: "landing_page", label: "Landing page test" },
  { value: "waitlist", label: "Waitlist campaign" },
  { value: "outreach", label: "Direct outreach campaign" },
  { value: "pricing_test", label: "Pricing test" },
  { value: "concierge_mvp", label: "Concierge MVP" },
  { value: "paid_pilot", label: "Paid pilot proposal" },
  { value: "problem_survey", label: "Problem survey" },
  { value: "manual_service_pilot", label: "Manual service pilot" },
  { value: "prototype_usability", label: "Prototype usability test" },
  { value: "letter_of_intent", label: "Letter of intent request" },
] as const;
export type ExperimentType = (typeof EXPERIMENT_TYPES)[number]["value"];

export const EXPERIMENT_STATUSES = [
  { value: "planned", label: "Planned", tone: "slate" },
  { value: "approved", label: "Approved to run", tone: "blue" },
  { value: "running", label: "Running", tone: "violet" },
  { value: "completed", label: "Completed", tone: "green" },
  { value: "cancelled", label: "Cancelled", tone: "neutral" },
] as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[number]["value"];

export const EXPERIMENT_OUTCOMES = [
  { value: "supported", label: "Hypothesis supported", tone: "green" },
  { value: "refuted", label: "Hypothesis refuted", tone: "red" },
  { value: "inconclusive", label: "Inconclusive", tone: "amber" },
] as const;
export type ExperimentOutcome = (typeof EXPERIMENT_OUTCOMES)[number]["value"];

/** Why an experiment needs an approved approval before it may run. */
export type ApprovalReason = "external_communication" | "spending";

export interface ExperimentPlan {
  type: ExperimentType;
  title: string;
  hypothesis: string;
  targetAudience: string;
  method: string[];
  resources: string[];
  estimatedCostUsd: { min: number; max: number };
  durationDays: number;
  successCriteria: string;
  failureCriteria: string;
  expectedLearning: string;
  nextDecision: string;
  targetsCriteria: CriterionKey[];
  requiresApproval: ApprovalReason[];
}

export interface OpportunityBrief {
  title: string;
  problemStatement?: string | null;
  targetCustomer?: string | null;
  proposedSolution?: string | null;
  monetizationModel?: string | null;
}

const UNKNOWN_CUSTOMER = "[target customer not yet defined]";
const UNKNOWN_PROBLEM = "[problem not yet stated]";

function brief(o: OpportunityBrief) {
  return {
    customer: o.targetCustomer?.trim() || UNKNOWN_CUSTOMER,
    problem: o.problemStatement?.trim() || UNKNOWN_PROBLEM,
    solution: o.proposedSolution?.trim() || "the proposed solution",
  };
}

const short = (s: string, n = 140) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Templates. Contact with people or money spent ⇒ approval reasons. */
const TEMPLATES: Record<ExperimentType, (o: OpportunityBrief) => Omit<ExperimentPlan, "targetsCriteria">> = {
  customer_discovery: (o) => {
    const b = brief(o);
    return {
      type: "customer_discovery", title: "Problem interviews (10–15 conversations)",
      hypothesis: `${b.customer} experience "${short(b.problem)}" often enough and at enough cost that they actively look for a fix.`,
      targetAudience: b.customer,
      method: [
        "Recruit 10–15 people matching the target customer through your own network or communities (no paid lists).",
        "Run 30-minute problem interviews about past behaviour; do not pitch the solution.",
        "Record: last occurrence, frequency, current workaround, money/time spent, who decides on purchases.",
      ],
      resources: ["Interview script", "Calendar booking link", "Notes template"],
      estimatedCostUsd: { min: 0, max: 0 }, durationDays: 14,
      successCriteria: "At least 6 of 10 interviewees describe the problem unprompted and already spend money or ≥2 hours/week on a workaround.",
      failureCriteria: "Fewer than 3 of 10 report the problem as significant, or no one spends anything on it today.",
      expectedLearning: "Whether the problem is real, frequent and costly enough; the language customers use; who buys.",
      nextDecision: "Continue to solution and pricing tests, narrow the segment, or stop.",
      requiresApproval: ["external_communication"],
    };
  },
  competitor_analysis: (o) => {
    const b = brief(o);
    return {
      type: "competitor_analysis", title: "Competitor and substitute teardown (desk research)",
      hypothesis: `Existing tools and workarounds leave ${b.customer} with a material gap that ${b.solution} can fill.`,
      targetAudience: "Desk research only — no contact with people.",
      method: [
        "List direct competitors, indirect alternatives and the status quo (spreadsheets, agencies, doing nothing).",
        "Capture each one's public pricing page, positioning and target segment, with source URLs as evidence.",
        "Collect review-site complaints (with links) and tag recurring gaps.",
      ],
      resources: ["Evidence library", "Spreadsheet or the Competitors tab"],
      estimatedCostUsd: { min: 0, max: 0 }, durationDays: 5,
      successCriteria: "A recurring, sourced complaint pattern (≥5 independent reviews) that no listed competitor addresses well.",
      failureCriteria: "Well-funded competitors already solve the problem well at a price customers accept, with no sourced gap.",
      expectedLearning: "Competitive intensity, price anchors and a defensible angle — all backed by links.",
      nextDecision: "Refine differentiation and pricing, or deprioritise.",
      requiresApproval: [],
    };
  },
  landing_page: (o) => {
    const b = brief(o);
    return {
      type: "landing_page", title: "Landing page with a clear call to action",
      hypothesis: `A clear promise to solve "${short(b.problem, 90)}" converts visitors from ${b.customer} into sign-ups at a meaningful rate.`,
      targetAudience: b.customer,
      method: [
        "Publish a one-page site describing the outcome, not features, with one call to action.",
        "Drive traffic only through approved, free or budgeted channels.",
        "Measure unique visitors and sign-ups; collect one qualifying question.",
      ],
      resources: ["Landing page builder (free tier)", "Analytics", "Domain (optional)"],
      estimatedCostUsd: { min: 0, max: 150 }, durationDays: 14,
      successCriteria: "Sign-up rate ≥ 10% from at least 200 targeted visitors.",
      failureCriteria: "Sign-up rate below 3% after 200 targeted visitors, or traffic cannot be obtained.",
      expectedLearning: "Whether the message resonates and which channel reaches the customer.",
      nextDecision: "Run outreach/pricing tests with sign-ups, rework the message, or stop.",
      requiresApproval: ["external_communication", "spending"],
    };
  },
  waitlist: (o) => {
    const b = brief(o);
    return {
      type: "waitlist", title: "Waitlist campaign in existing communities",
      hypothesis: `${b.customer} will join a waitlist for ${b.solution} when offered where they already gather.`,
      targetAudience: b.customer,
      method: [
        "Identify 3–5 communities where the customer is active and posting is permitted by their rules.",
        "Share a helpful post about the problem with an optional waitlist link (no spam, no purchased lists).",
        "Track joins per community and replies describing the problem.",
      ],
      resources: ["Waitlist form", "Community accounts"],
      estimatedCostUsd: { min: 0, max: 0 }, durationDays: 14,
      successCriteria: "≥ 50 qualified sign-ups, with ≥ 20% answering the qualifying question.",
      failureCriteria: "< 15 sign-ups across all communities.",
      expectedLearning: "Organic pull and which communities are viable distribution channels.",
      nextDecision: "Invite sign-ups to interviews or a pilot, or rethink the channel.",
      requiresApproval: ["external_communication"],
    };
  },
  outreach: (o) => {
    const b = brief(o);
    return {
      type: "outreach", title: "Direct outreach to 50 qualified prospects",
      hypothesis: `${b.customer} respond to a direct, specific offer to solve "${short(b.problem, 90)}".`,
      targetAudience: b.customer,
      method: [
        "Build a list of 50 prospects from public, permitted sources; respect anti-spam law (CAN-SPAM/GDPR) and opt-outs.",
        "Send a short personalised message offering a call about the problem.",
        "Track replies, calls booked and objections.",
      ],
      resources: ["Prospect list", "Email or LinkedIn account", "Message templates (approved)"],
      estimatedCostUsd: { min: 0, max: 50 }, durationDays: 10,
      successCriteria: "Reply rate ≥ 15% and ≥ 5 calls booked.",
      failureCriteria: "Reply rate < 5% after 50 messages.",
      expectedLearning: "Reachability and cost of acquiring this customer through direct sales.",
      nextDecision: "Convert interested prospects to a paid pilot, change segment, or stop.",
      requiresApproval: ["external_communication", "spending"],
    };
  },
  pricing_test: (o) => {
    const b = brief(o);
    return {
      type: "pricing_test", title: "Pricing test (price shown before sign-up)",
      hypothesis: `${b.customer} accept a price consistent with ${o.monetizationModel?.trim() || "the intended model"} for ${b.solution}.`,
      targetAudience: b.customer,
      method: [
        "Show two or three price points to comparable audiences (landing variants or interviews using the Van Westendorp questions).",
        "Ask for a refundable pre-order or a signed letter of intent where appropriate.",
        "Record conversion by price point.",
      ],
      resources: ["Landing variants or interview guide", "Payment link (test mode unless approved)"],
      estimatedCostUsd: { min: 0, max: 100 }, durationDays: 14,
      successCriteria: "Conversion at the target price within 30% of the lowest price tested; at least 3 pre-orders or LOIs.",
      failureCriteria: "No conversions above the lowest price, or customers only accept a price below unit cost.",
      expectedLearning: "Willingness to pay and the price ceiling.",
      nextDecision: "Set launch pricing, change packaging, or stop.",
      requiresApproval: ["external_communication", "spending"],
    };
  },
  concierge_mvp: (o) => {
    const b = brief(o);
    return {
      type: "concierge_mvp", title: "Concierge MVP for 3–5 customers",
      hypothesis: `Delivering the outcome of ${b.solution} manually produces measurable value for ${b.customer} before any software is built.`,
      targetAudience: b.customer,
      method: [
        "Recruit 3–5 customers from interviews or the waitlist.",
        "Deliver the outcome by hand (spreadsheets, existing tools), documenting each step and time spent.",
        "Measure the customer's before/after and whether they would pay to continue.",
      ],
      resources: ["Founder time", "Existing no-code tools"],
      estimatedCostUsd: { min: 0, max: 200 }, durationDays: 21,
      successCriteria: "≥ 3 customers report a measurable improvement and ≥ 2 agree to pay to continue.",
      failureCriteria: "Customers do not use the outcome, or delivery cost exceeds what they would pay.",
      expectedLearning: "The real workflow to automate, delivery cost and retention signals.",
      nextDecision: "Productise the repeated steps, convert to paid pilot, or stop.",
      requiresApproval: ["external_communication", "spending"],
    };
  },
  paid_pilot: (o) => {
    const b = brief(o);
    return {
      type: "paid_pilot", title: "Paid pilot proposal",
      hypothesis: `At least one ${b.customer.replace(/^\[|\]$/g, "")} organisation will pay for a time-boxed pilot of ${b.solution}.`,
      targetAudience: b.customer,
      method: [
        "Offer a 4–8 week pilot with a defined outcome and a modest fee.",
        "Agree success metrics with the customer in writing before starting.",
        "Any contract or invoice requires an approved contract/commitment approval in VentureOS.",
      ],
      resources: ["Pilot proposal document", "Pricing", "Delivery plan"],
      estimatedCostUsd: { min: 0, max: 500 }, durationDays: 45,
      successCriteria: "One signed paid pilot within 30 days of offering it to 5 qualified prospects.",
      failureCriteria: "No pilot signed after 5 qualified offers.",
      expectedLearning: "Real willingness to pay, buying process and decision makers.",
      nextDecision: "Request venture approval, iterate the offer, or stop.",
      requiresApproval: ["external_communication", "spending"],
    };
  },
  // Stage E types: built by the candidate experiment builder, adapted to an opportunity.
  problem_survey: (o) => fromBuilder("problem_survey", o),
  manual_service_pilot: (o) => fromBuilder("manual_service_pilot", o),
  prototype_usability: (o) => fromBuilder("prototype_usability", o),
  letter_of_intent: (o) => fromBuilder("letter_of_intent", o),
};

function fromBuilder(type: "problem_survey" | "manual_service_pilot" | "prototype_usability" | "letter_of_intent", o: OpportunityBrief): Omit<ExperimentPlan, "targetsCriteria"> {
  const b = brief(o);
  const p = buildExperiment(type, { title: short(b.problem, 120), segment: b.customer, icp: null, hypotheses: [], acvUsd: null, acvSource: null, priceLowUsdPerYear: null, priceHighUsdPerYear: null });
  return {
    type, title: p.title, hypothesis: p.hypothesis, targetAudience: b.customer, method: p.method, resources: p.resources,
    estimatedCostUsd: { min: p.estCostMinUsd, max: p.estCostMaxUsd }, durationDays: p.durationDays, successCriteria: p.successCriteria, failureCriteria: p.failureCriteria,
    expectedLearning: p.expectedLearning, nextDecision: p.nextDecision,
    requiresApproval: [...new Set(p.gates.map((g): ApprovalReason => (g === "spending" ? "spending" : "external_communication")))],
  };
}

/** Which experiments best reduce uncertainty about each criterion, best first. */
const CRITERION_EXPERIMENTS: Record<CriterionKey, ExperimentType[]> = {
  problem_severity: ["customer_discovery", "competitor_analysis"],
  market_opportunity: ["competitor_analysis", "landing_page"],
  willingness_to_pay: ["pricing_test", "paid_pilot", "customer_discovery"],
  competitive_intensity: ["competitor_analysis"],
  differentiation: ["competitor_analysis", "customer_discovery"],
  technical_feasibility: ["concierge_mvp"],
  time_to_mvp: ["concierge_mvp"],
  capital_requirements: ["concierge_mvp"],
  gross_margin: ["concierge_mvp", "pricing_test"],
  acquisition_difficulty: ["outreach", "landing_page", "waitlist"],
  distribution_advantage: ["waitlist", "outreach"],
  recurring_revenue: ["paid_pilot", "pricing_test"],
  operational_complexity: ["concierge_mvp"],
  regulatory_risk: ["competitor_analysis"],
};

/** Desk research before contact; free before paid; cheap before expensive. */
const SEQUENCE: ExperimentType[] = [
  "competitor_analysis", "customer_discovery", "waitlist", "landing_page", "outreach", "concierge_mvp", "pricing_test", "paid_pilot",
];

/**
 * Uncertainty of a criterion = weight × how little we know.
 * Unscored: 1. Scored on assumptions only or no evidence: 0.8. Weak evidence: 0.5.
 * Low score (≤ 4) adds 0.3: a likely weakness worth confirming before investing.
 */
export function criterionUncertainty(row: Evaluation["criteria"][number]): number {
  let unknown = 0;
  if (row.score == null) unknown = 1;
  else if (row.evidenceGrade === "none" || row.evidenceGrade === "speculative") unknown = 0.8;
  else if (row.evidenceGrade === "weak") unknown = 0.5;
  else if (row.evidenceGrade === "moderate") unknown = 0.25;
  if (row.score != null && row.score <= 4) unknown += 0.3;
  return Math.round(row.weight * unknown * 1000) / 1000;
}

export function generateValidationPlan(opportunity: OpportunityBrief, evaluation: Evaluation, maxExperiments = 3): ExperimentPlan[] {
  const ranked = [...evaluation.criteria]
    .map((r) => ({ r, u: criterionUncertainty(r) }))
    .filter((x) => x.u > 0)
    .sort((a, b) => b.u - a.u || a.r.criterion.localeCompare(b.r.criterion));
  const chosen = new Map<ExperimentType, Set<CriterionKey>>();
  for (const { r } of ranked) {
    const type = CRITERION_EXPERIMENTS[r.criterion].find((t) => !chosen.has(t)) ?? CRITERION_EXPERIMENTS[r.criterion][0];
    if (!chosen.has(type)) {
      if (chosen.size >= maxExperiments) continue;
      chosen.set(type, new Set());
    }
    chosen.get(type)!.add(r.criterion);
  }
  return [...chosen.entries()]
    .sort((a, b) => SEQUENCE.indexOf(a[0]) - SEQUENCE.indexOf(b[0]))
    .map(([type, crit]) => ({ ...TEMPLATES[type](opportunity), targetsCriteria: [...crit] }));
}

export function experimentTemplate(type: ExperimentType, opportunity: OpportunityBrief): ExperimentPlan {
  return { ...TEMPLATES[type](opportunity), targetsCriteria: [] };
}

export function experimentTypeLabel(v: string): string {
  return EXPERIMENT_TYPES.find((t) => t.value === v)?.label ?? v;
}
