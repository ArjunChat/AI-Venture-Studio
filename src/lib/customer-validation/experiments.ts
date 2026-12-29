/**
 * Stage E — experiment builder (pure). Prepares validation experiments; it
 * never runs them. Every plan defaults to zero cost and lists the approvals
 * it needs: contacting people, publishing, spending, a commercial commitment
 * or collecting personal data each need an approved approval before the
 * experiment may start (enforced again by the database guard).
 */
import type { IdealCustomerProfile, ProblemHypothesis } from "./programme";

export const VALIDATION_EXPERIMENT_TYPES = [
  { value: "customer_discovery", label: "Customer interviews" },
  { value: "problem_survey", label: "Problem survey" },
  { value: "landing_page", label: "Landing page test" },
  { value: "waitlist", label: "Waitlist" },
  { value: "pricing_test", label: "Pricing experiment" },
  { value: "concierge_mvp", label: "Concierge MVP" },
  { value: "manual_service_pilot", label: "Manual service pilot" },
  { value: "prototype_usability", label: "Prototype usability test" },
  { value: "letter_of_intent", label: "Letter of intent request" },
  { value: "paid_pilot", label: "Paid pilot proposal" },
] as const;
export type ValidationExperimentType = (typeof VALIDATION_EXPERIMENT_TYPES)[number]["value"];

export const APPROVAL_GATES = ["external_communication", "publishing", "spending", "commercial_commitment", "personal_data"] as const;
export type ApprovalGate = (typeof APPROVAL_GATES)[number];
export const APPROVAL_GATE_LABELS: Record<ApprovalGate, string> = {
  external_communication: "Contacts people outside the studio", publishing: "Publishes something publicly", spending: "May spend money",
  commercial_commitment: "Asks for or makes a commercial commitment", personal_data: "Collects personal data",
};

export interface PricingDesign { tiers: { name: string; priceUsdPerMonth: number | null; includes: string }[]; design: string; anchorBasis: string }

export interface ValidationExperimentPlan {
  type: ValidationExperimentType;
  title: string;
  objective: string;
  hypothesis: string;
  segment: string;
  method: string[];
  resources: string[];
  estCostMinUsd: number;
  estCostMaxUsd: number;
  durationDays: number;
  successCriteria: string;
  failureCriteria: string;
  evidenceRequirements: string[];
  risks: string[];
  sampleSize: number | null;
  sampleRationale: string;
  expectedLearning: string;
  nextDecision: string;
  gates: ApprovalGate[];
  pricing: PricingDesign | null;
}

export interface BuilderContext {
  title: string;
  segment: string | null;
  icp: IdealCustomerProfile | null;
  hypotheses: ProblemHypothesis[];
  acvUsd: number | null;
  acvSource: string | null;
  priceLowUsdPerYear: number | null;
  priceHighUsdPerYear: number | null;
}

const seg = (c: BuilderContext) => c.segment ?? c.icp?.endUser.value ?? "the target customer";
const core = (c: BuilderContext) => c.hypotheses.find((h) => h.key === "core_problem")?.statement ?? c.title;
const round = (n: number) => (n >= 100 ? Math.round(n / 10) * 10 : Math.round(n));

export function buildExperiment(type: ValidationExperimentType, c: BuilderContext): ValidationExperimentPlan {
  const s = seg(c), p = core(c).slice(0, 400);
  const base = { segment: s, estCostMinUsd: 0, estCostMaxUsd: 0, pricing: null as PricingDesign | null };
  switch (type) {
    case "customer_discovery": return { ...base, type, title: `Customer interviews: ${c.title}`.slice(0, 200), objective: "Find out whether target customers have the problem, how they handle it today and what it costs them.",
      hypothesis: p, method: ["Use the generated interview guide (no pitching, no hypothetical purchase questions).", "Recruit from the person's own network or public directories by hand; no automated outreach.", "Record each interview in the capture form within 24 hours."],
      resources: ["Interview guide", "Capture form", "30–45 minutes per interview"], durationDays: 21, sampleSize: 12, sampleRationale: "12 interviews across at least 8 accounts in one segment; fewer than 8 accounts is anecdote.",
      successCriteria: "At least 7 of 12 interviewees (≥ 60%) describe the problem unprompted, and at least 4 report spending time or money on it monthly.",
      failureCriteria: "Fewer than 4 of 12 describe the problem, or most describe it as solved or minor.", evidenceRequirements: ["Interview records with verbatim statements", "Distinct account labels", "Date and role per interview"],
      risks: ["Selection bias: friendly or self-selected interviewees", "Leading questions", "Interviewees describing what they think we want to hear"],
      expectedLearning: "Whether the problem is real, frequent and costly for this segment.", nextDecision: "Proceed to willingness-to-pay testing, or reject / re-segment.", gates: ["external_communication", "personal_data"] };
    case "problem_survey": return { ...base, type, title: `Problem survey: ${c.title}`.slice(0, 200), objective: "Measure how common and how severe the problem is across a larger sample than interviews.",
      hypothesis: `Most of ${s} rate this problem as a top-three operational issue.`, method: ["10-question survey on past behaviour (frequency, current tool, spend, priority).", "Distributed only through channels the approval names; no purchased lists.", "No questions about buying our product."],
      resources: ["Free survey tool account already owned by the studio", "Survey draft for review"], durationDays: 14, sampleSize: 50, sampleRationale: "About 50 responses from one segment gives a ±14-point margin at 95% for a proportion near 50%; enough to tell common from rare, not to size a market.",
      successCriteria: "≥ 40% of qualified respondents rank it in their top three issues and ≥ 30% report spending on it.", failureCriteria: "< 20% rank it in their top three issues.",
      evidenceRequirements: ["Export of anonymised responses", "Response count by segment", "Survey text as sent"], risks: ["Non-response bias", "Respondents outside the segment", "Survey interest is not purchase intent"],
      expectedLearning: "Prevalence and relative priority of the problem.", nextDecision: "Narrow the segment, run interviews or stop.", gates: ["external_communication", "personal_data"] };
    case "landing_page": return { ...base, type, title: `Landing page: ${c.title}`.slice(0, 200), objective: "Test whether the problem statement and promise attract qualified sign-ups.",
      hypothesis: `A page describing a solution to "${p.slice(0, 120)}" converts qualified visitors to sign-ups at ≥ 5%.`, method: ["Draft the page copy for approval (problem, promise, no fabricated testimonials or logos).", "Publish only after approval, on free hosting the studio already uses.", "Drive traffic only through approved, unpaid channels."],
      resources: ["Page draft", "Sign-up form with consent text"], durationDays: 21, sampleSize: 200, sampleRationale: "About 200 qualified visitors are needed to tell 5% from 1% conversion with reasonable confidence.",
      successCriteria: "≥ 5% of qualified visitors sign up, with at least 10 sign-ups from the target segment.", failureCriteria: "< 1% sign up after 200 qualified visitors.",
      evidenceRequirements: ["Visitor and sign-up counts", "Traffic source breakdown", "Published page snapshot"], risks: ["Unqualified traffic", "Sign-ups are interest, not purchase intent", "Publishing creates a public claim"],
      expectedLearning: "Whether the positioning attracts the segment.", nextDecision: "Interview sign-ups, or revise the positioning.", gates: ["publishing", "personal_data", "external_communication"] };
    case "waitlist": return { ...base, type, title: `Waitlist: ${c.title}`.slice(0, 200), objective: "Gauge interest strength by asking for a small commitment of effort (a qualifying questionnaire).",
      hypothesis: `At least 30 people from ${s} complete a five-question qualifying form to join a waitlist.`, method: ["Waitlist form with qualifying questions (role, company size, current solution).", "Linked from an approved landing page or post only."],
      resources: ["Form draft with consent text"], durationDays: 30, sampleSize: 30, sampleRationale: "30 qualified entries is a small but non-trivial signal; fewer than 10 means interest is weak.",
      successCriteria: "≥ 30 qualified entries, ≥ 50% of them in the target segment.", failureCriteria: "< 10 qualified entries in 30 days.",
      evidenceRequirements: ["Anonymised waitlist export", "Qualification answers"], risks: ["Waitlist interest is not purchase intent"], expectedLearning: "Strength of interest beyond a click.", nextDecision: "Invite entrants to interviews or a pricing test.",
      gates: ["publishing", "personal_data", "external_communication"] };
    case "pricing_test": {
      const anchor = c.acvUsd ?? c.priceLowUsdPerYear;
      const m = anchor ? anchor / 12 : null;
      const tiers = m ? [
        { name: "Starter", priceUsdPerMonth: round(m * 0.5), includes: "Core workflow for one user" },
        { name: "Standard", priceUsdPerMonth: round(m), includes: "Core workflow, team access" },
        { name: "Plus", priceUsdPerMonth: round(m * 2), includes: "Standard plus integrations and priority support" },
      ] : [{ name: "Tier A", priceUsdPerMonth: null, includes: "To be set by a person" }, { name: "Tier B", priceUsdPerMonth: null, includes: "To be set by a person" }];
      return { ...base, type, title: `Pricing experiment: ${c.title}`.slice(0, 200), objective: "Find the price range qualified buyers accept, from behaviour rather than opinion.",
        hypothesis: m ? `Qualified buyers in ${s} choose the Standard tier at about $${round(m)}/month at least as often as the cheaper tier.` : `Qualified buyers in ${s} accept a price above their current spend.`,
        method: ["Show the tier sheet to qualified interviewees after discovery questions, or on an approved landing page.", "Ask them to pick a tier and to sign a non-binding letter of intent if they would proceed.", "Never take payment; never send an invoice."],
        resources: ["Tier sheet", "LOI template for legal review"], durationDays: 21, sampleSize: 15, sampleRationale: "15 qualified buyers choosing between tiers shows the acceptable range; a sample this small cannot set the final price.",
        successCriteria: "≥ 5 of 15 qualified buyers pick a paid tier and ≥ 2 sign a non-binding LOI.", failureCriteria: "Fewer than 2 of 15 pick any paid tier, or most say the lowest tier is too expensive.",
        evidenceRequirements: ["Tier chosen per buyer", "Signed LOIs (document reference)", "Objections verbatim"], risks: ["Stated choice differs from purchase", "Anchoring on the first tier shown", "An LOI is a commitment: legal review needed"],
        expectedLearning: "Acceptable price range and which features justify a higher tier.", nextDecision: "Set the pilot price, or reject on economics.",
        gates: ["external_communication", "commercial_commitment"],
        pricing: { tiers, design: "Three tiers shown in random order; buyers choose one and state what would change their choice.", anchorBasis: anchor ? `Anchored on ${c.acvSource ? c.acvSource.replace(/_/g, " ") : "a recorded price"} of $${Math.round(anchor)}/yr; an anchor, not a validated price.` : "No price is known; a person must set the tiers before approval." } };
    }
    case "concierge_mvp": return { ...base, type, title: `Concierge MVP: ${c.title}`.slice(0, 200), objective: "Deliver the outcome by hand to a few customers to learn the workflow and the value.",
      hypothesis: `Three customers in ${s} use a manually delivered version weekly for four weeks.`, method: ["A person performs the service by hand; no software is built.", "Customer data handling is agreed in writing first.", "Weekly check-in notes recorded as interview records."],
      resources: ["Person time (about 5 hours a week)", "Data handling agreement"], durationDays: 28, sampleSize: 3, sampleRationale: "Three customers are enough to learn the workflow; not to measure demand.",
      successCriteria: "All 3 use it weekly for four weeks and 2 ask to continue.", failureCriteria: "2 or more stop within two weeks.", evidenceRequirements: ["Weekly usage log", "Exit or continuation statements"],
      risks: ["Founder time", "Handling customer data", "Manual delivery hides product difficulty"], expectedLearning: "The real workflow and what customers value.", nextDecision: "Scope the MVP or stop.",
      gates: ["external_communication", "personal_data", "commercial_commitment"] };
    case "manual_service_pilot": return { ...base, type, title: `Manual service pilot: ${c.title}`.slice(0, 200), objective: "Offer the outcome as a service to test whether customers rely on it.",
      hypothesis: `Two customers in ${s} accept a time-limited manual service pilot with defined success measures.`, method: ["Written pilot scope, duration and data terms, reviewed before sending.", "No fee unless a separate approval allows it.", "Track one outcome metric agreed with the customer."],
      resources: ["Pilot scope document", "Person time"], durationDays: 45, sampleSize: 2, sampleRationale: "Two pilots test delivery; they are not a market signal on their own.",
      successCriteria: "Both pilots reach the agreed metric and one customer asks about paid continuation.", failureCriteria: "Neither reaches the metric.", evidenceRequirements: ["Signed pilot scope", "Metric before and after", "Customer statements"],
      risks: ["Commitment to a customer", "Data handling", "Founder time"], expectedLearning: "Whether the outcome is achievable and valued.", nextDecision: "Offer a paid pilot or stop.",
      gates: ["external_communication", "commercial_commitment", "personal_data"] };
    case "prototype_usability": return { ...base, type, title: `Prototype usability: ${c.title}`.slice(0, 200), objective: "Check that target users can complete the core task with a clickable prototype.",
      hypothesis: "At least 4 of 5 target users complete the core task without help.", method: ["Clickable prototype from free design tools; no production code.", "Five moderated sessions; record task success and confusion points."],
      resources: ["Prototype", "Task script"], durationDays: 14, sampleSize: 5, sampleRationale: "Five usability sessions surface most severe usability problems; they say nothing about demand.",
      successCriteria: "4 of 5 complete the core task unaided.", failureCriteria: "Fewer than 3 of 5 complete it.", evidenceRequirements: ["Task success per session", "Notes on confusion points"],
      risks: ["Usability is not demand", "Recruiting the wrong users"], expectedLearning: "Whether the proposed workflow is usable.", nextDecision: "Revise the design or build the MVP.", gates: ["external_communication"] };
    case "letter_of_intent": return { ...base, type, title: `Letter of intent: ${c.title}`.slice(0, 200), objective: "Ask qualified buyers for a written, non-binding statement that they would buy at a stated price.",
      hypothesis: `At least 3 qualified buyers in ${s} sign a non-binding LOI at the proposed pilot price.`, method: ["LOI template reviewed before use (non-binding, no payment terms).", "Offered only to interviewees who confirmed the problem and have budget.", "Admin records each signed LOI with its document reference."],
      resources: ["LOI template", "List of qualified interviewees (internal)"], durationDays: 30, sampleSize: 8, sampleRationale: "Offering to about 8 qualified buyers; 3 signatures shows intent beyond conversation.",
      successCriteria: "≥ 3 of 8 sign an LOI.", failureCriteria: "0–1 of 8 sign.", evidenceRequirements: ["Signed LOIs (admin-recorded, with reference)", "Reasons for declining"],
      risks: ["An LOI is a written commitment", "Legal review needed", "Non-binding intent is still not revenue"], expectedLearning: "Whether interest converts to written intent.", nextDecision: "Propose a paid pilot or reject.",
      gates: ["external_communication", "commercial_commitment"] };
    case "paid_pilot": return { ...base, type, title: `Paid pilot proposal: ${c.title}`.slice(0, 200), objective: "Test whether a customer pays for a time-limited pilot.",
      hypothesis: "One qualified buyer pays a pilot fee for a 60-day pilot.", method: ["Draft proposal and contract for legal review.", "The system never sends invoices or takes payment; a person does so outside it once approved.", "Admin records the signed agreement and any deposit."],
      resources: ["Pilot proposal", "Contract template (legal review)"], durationDays: 60, sampleSize: 3, sampleRationale: "Proposals to 3 committed LOI signers; one paid pilot is a real commitment signal.",
      successCriteria: "≥ 1 signed paid pilot with a deposit received.", failureCriteria: "No proposal accepted.", evidenceRequirements: ["Signed agreement (admin)", "Deposit record (admin, verified)"],
      risks: ["Contractual obligations", "Delivery before a product exists", "Payments and invoicing need separate approval"], expectedLearning: "Whether customers pay.", nextDecision: "Build the MVP or stop.",
      estCostMinUsd: 0, estCostMaxUsd: 0, gates: ["external_communication", "commercial_commitment", "personal_data"] };
  }
}

/** The recommended sequence for a candidate, from cheapest evidence to strongest. */
export function recommendedSequence(state: { interviews: number; problemConfirmedAccounts: number; hasStatedWtp: boolean; hasLoi: boolean }): ValidationExperimentType[] {
  if (state.interviews < 8 || state.problemConfirmedAccounts < 5) return ["customer_discovery", "problem_survey"];
  if (!state.hasStatedWtp) return ["pricing_test", "landing_page"];
  if (!state.hasLoi) return ["letter_of_intent", "concierge_mvp"];
  return ["paid_pilot", "prototype_usability"];
}

export const gatesNeedApproval = (g: readonly ApprovalGate[]) => g.length > 0;
