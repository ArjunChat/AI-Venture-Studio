/**
 * Stage E — validation records entered by people, and shared vocabulary (pure).
 *
 * Everything here describes first-hand evidence a PERSON recorded (an
 * interview they held, a letter of intent they received, an experiment they
 * ran) or a plan the system prepared. The system never creates these records
 * from public text and never contacts anyone to obtain them.
 */

export const PROBLEM_CONFIRMATION = ["confirmed", "partially", "not_confirmed", "unclear"] as const;
export type ProblemConfirmation = (typeof PROBLEM_CONFIRMATION)[number];
export const URGENCY = ["high", "medium", "low", "none", "unknown"] as const;
export type Urgency = (typeof URGENCY)[number];
export const BUDGET = ["has_budget", "no_budget", "unknown"] as const;
export type Budget = (typeof BUDGET)[number];
export const AUTHORITY = ["decision_maker", "influencer", "end_user", "none", "unknown"] as const;
export type Authority = (typeof AUTHORITY)[number];
export const FREQUENCY = ["daily", "weekly", "monthly", "rarely", "unknown"] as const;
export type Frequency = (typeof FREQUENCY)[number];

/** One customer interview as recorded by a person. Contact details live elsewhere (admin-only). */
export interface InterviewRecord {
  id: string;
  interviewDate: string;
  segment: string | null;
  intervieweeRole: string;
  /** A pseudonymous account label ("Clinic A"), never a name: interviews at one account count once. */
  accountLabel: string;
  companySize: string | null;
  problemConfirmed: ProblemConfirmation;
  frequency: Frequency;
  currentSolution: string | null;
  existingSpendUsdPerYear: number | null;
  problemCostUsdPerYear: number | null;
  urgency: Urgency;
  budget: Budget;
  authority: Authority;
  objections: string[];
  statements: string[];
  followUp: string | null;
  attachments: { label: string; url: string | null }[];
  createdAt: string;
}

/**
 * The commercial evidence ladder, weakest first. Each rung is kept distinct:
 * interest is never purchase intent, and only money or a signature is a commitment.
 */
export const COMMERCIAL_KINDS = ["survey_interest", "interview_interest", "stated_wtp", "letter_of_intent", "signed_agreement", "deposit", "revenue"] as const;
export type CommercialKind = (typeof COMMERCIAL_KINDS)[number];
export const COMMERCIAL_LABELS: Record<CommercialKind, string> = {
  survey_interest: "Survey interest", interview_interest: "Interview interest", stated_wtp: "Stated willingness to pay",
  letter_of_intent: "Letter of intent", signed_agreement: "Signed agreement", deposit: "Deposit", revenue: "Actual revenue",
};
/** Rungs that need a document reference and an admin to record them. */
export const COMMITMENT_KINDS: readonly CommercialKind[] = ["letter_of_intent", "signed_agreement", "deposit", "revenue"];
export const commercialRank = (k: CommercialKind) => COMMERCIAL_KINDS.indexOf(k) + 1;

export interface CommercialRecord {
  id: string;
  kind: CommercialKind;
  accountLabel: string;
  segment: string | null;
  amountUsd: number | null;
  period: "one_time" | "monthly" | "annual" | null;
  description: string;
  reference: string | null;
  verified: boolean;
  interviewId: string | null;
  createdAt: string;
}

export const COMPETITOR_CATEGORIES = ["direct", "indirect", "manual_workflow", "internal_build", "substitute", "open_source", "emerging"] as const;
export type CompetitorCategory = (typeof COMPETITOR_CATEGORIES)[number];
export const COMPETITOR_CATEGORY_LABELS: Record<CompetitorCategory, string> = {
  direct: "Direct competitor", indirect: "Indirect competitor", manual_workflow: "Existing manual workflow", internal_build: "Internally built alternative",
  substitute: "Substitute", open_source: "Open-source alternative", emerging: "Emerging competitor",
};

/** A competitor or alternative a person recorded for one candidate, with its sources. */
export interface CompetitorEntry {
  id: string;
  name: string;
  category: CompetitorCategory;
  product: string | null;
  targetCustomer: string | null;
  pricing: string | null;
  pricingSourceUrl: string | null;
  positioning: string | null;
  distribution: string | null;
  strengths: string[];
  weaknesses: string[];
  complaints: string[];
  sources: string[];
  researchedAt: string;
}

/** A completed or running experiment as the evidence layer sees it. */
export interface ExperimentRecord {
  id: string;
  type: string;
  title: string;
  hypothesis: string;
  status: "planned" | "approved" | "running" | "completed" | "cancelled";
  outcome: "supported" | "refuted" | "inconclusive" | null;
  results: string | null;
  completedAt: string | null;
}

export const VALIDATION_OUTCOMES = [
  "problem_confirmed", "problem_not_confirmed", "has_budget", "lacks_budget", "willing_to_pay", "unwilling_to_pay",
  "experiment_succeeded", "experiment_failed", "committed_to_pilot", "rejected_solution",
] as const;
export type ValidationOutcome = (typeof VALIDATION_OUTCOMES)[number];
export const VALIDATION_OUTCOME_LABELS: Record<ValidationOutcome, string> = {
  problem_confirmed: "Problem confirmed", problem_not_confirmed: "Problem not confirmed", has_budget: "Customer has existing budget", lacks_budget: "Customer lacks budget",
  willing_to_pay: "Customer willing to pay", unwilling_to_pay: "Customer unwilling to pay", experiment_succeeded: "Experiment succeeded", experiment_failed: "Experiment failed",
  committed_to_pilot: "Customer committed to pilot", rejected_solution: "Customer rejected solution",
};

/** Human-readable label for each data provenance, used everywhere a value is shown. */
export const DATA_KIND_LABELS = {
  live_public: "Live public data",
  user_provided: "User-provided",
  assumption: "Assumption",
  heuristic: "Heuristic",
  fixture: "Simulated fixture (tests only)",
  unknown: "Unknown",
} as const;
export type DataKind = keyof typeof DATA_KIND_LABELS;

export const canonicalUrl = (u: string | null | undefined): string | null => {
  if (!u) return null;
  try {
    const x = new URL(u);
    const host = x.hostname.replace(/^www\./, "").toLowerCase();
    return `${host}${x.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch { return u.trim().toLowerCase(); }
};
export const normalizeText = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 240);
export const hostOf = (u: string | null | undefined) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : null; } catch { return null; } };
