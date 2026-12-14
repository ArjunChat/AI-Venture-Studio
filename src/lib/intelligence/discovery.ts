/**
 * Opportunity Discovery Engine — the repeatable pipeline (pure).
 *
 *   1 problem → 2 evidence → 3 solution → 4 customer → 5 competitors →
 *   6 commercial evaluation → 7 cost estimate → 8 human scorecard →
 *   9 validation plan → 10 human review
 *
 * Progress is DERIVED from what is actually recorded (never self-reported),
 * so it cannot drift from the data. The engine recommends the next action
 * and the pipeline stage it would move to; humans move stages, and the
 * database still requires an approved approval for "approved" and
 * "venture_creation".
 */
import type { OpportunityStage } from "@/lib/domain/constants";
import type { AggregateGrade } from "./evidence-quality";
import type { ExperimentStatus } from "./validation";

export type StepKey =
  | "problem" | "evidence" | "solution" | "customer" | "competitors"
  | "commercial" | "costs" | "scored" | "validation_plan" | "review";

export type Phase = "discovery" | "research" | "evaluation" | "validation" | "decision";

export const WORKFLOW_STEPS: { key: StepKey; label: string; phase: Phase; action: string; helper: string }[] = [
  { key: "problem", label: "Discover the problem", phase: "discovery", action: "Write the problem statement in the customer's terms.", helper: "Edit opportunity" },
  { key: "evidence", label: "Capture evidence", phase: "discovery", action: "Add at least two sourced evidence items (complaints, reviews, reports).", helper: "Evidence library" },
  { key: "solution", label: "Generate a solution", phase: "research", action: "Describe the proposed solution and how it removes the pain.", helper: "Edit opportunity" },
  { key: "customer", label: "Identify the customer", phase: "research", action: "Define the target customer and segments specifically enough to find them.", helper: "Edit opportunity" },
  { key: "competitors", label: "Analyse competitors", phase: "research", action: "Record direct competitors, alternatives and the status quo.", helper: "Competitors" },
  { key: "commercial", label: "Evaluate commercial potential", phase: "evaluation", action: "Assess the evaluation criteria with rationale for at least half of the weight.", helper: "Venture evaluation" },
  { key: "costs", label: "Estimate build and operating costs", phase: "evaluation", action: "Enter build and monthly operating cost ranges (as assumptions).", helper: "Venture evaluation" },
  { key: "scored", label: "Score the opportunity", phase: "evaluation", action: "Complete the studio scorecard for every active dimension.", helper: "Scorecard" },
  { key: "validation_plan", label: "Plan validation", phase: "validation", action: "Generate or write at least one validation experiment.", helper: "Validation experiments" },
  { key: "review", label: "Submit for human review", phase: "decision", action: "Request an opportunity approval decision.", helper: "Approvals" },
];

export interface DiscoveryFacts {
  stage: OpportunityStage | string;
  problemStatement: string | null;
  proposedSolution: string | null;
  targetCustomer: string | null;
  evidenceCount: number;
  sourcedEvidenceCount: number;
  competitorCount: number;
  /** From the latest venture evaluation; null when none exists. */
  evaluationCoverage: number | null;
  hasCostEstimate: boolean;
  scorecardReadiness: "not_scored" | "incomplete" | "complete";
  experimentStatuses: (ExperimentStatus | string)[];
  hasPendingOrApprovedOpportunityApproval: boolean;
  evidenceGrade?: AggregateGrade;
}

export type StepStatus = "done" | "todo";

export interface WorkflowProgress {
  steps: { key: StepKey; label: string; phase: Phase; status: StepStatus; action: string; helper: string }[];
  completed: number;
  total: number;
  /** Phase of the first incomplete step ("decision" when all are done). */
  phase: Phase;
  nextAction: { step: StepKey; label: string; action: string; helper: string } | null;
  validationStatus: "none" | "planned" | "approved" | "running" | "completed";
  /** Pipeline stage the recorded work supports (never beyond opportunity_scored without a human decision). */
  recommendedStage: OpportunityStage;
}

const MIN_EVIDENCE = 2;

export function computeProgress(f: DiscoveryFacts): WorkflowProgress {
  const has = (s: string | null) => !!s && s.trim().length >= 10;
  const done: Record<StepKey, boolean> = {
    problem: has(f.problemStatement),
    evidence: f.evidenceCount >= MIN_EVIDENCE && f.sourcedEvidenceCount >= 1,
    solution: has(f.proposedSolution),
    customer: has(f.targetCustomer),
    competitors: f.competitorCount >= 1,
    commercial: (f.evaluationCoverage ?? 0) >= 0.5,
    costs: f.hasCostEstimate,
    scored: f.scorecardReadiness === "complete",
    validation_plan: f.experimentStatuses.some((s) => s !== "cancelled"),
    review: f.hasPendingOrApprovedOpportunityApproval || ["awaiting_approval", "approved", "venture_creation"].includes(f.stage),
  };
  const steps = WORKFLOW_STEPS.map((s) => ({ ...s, status: (done[s.key] ? "done" : "todo") as StepStatus }));
  const first = steps.find((s) => s.status === "todo") ?? null;
  const statuses = new Set(f.experimentStatuses);
  const validationStatus: WorkflowProgress["validationStatus"] =
    statuses.has("completed") ? "completed" : statuses.has("running") ? "running" : statuses.has("approved") ? "approved" : statuses.has("planned") ? "planned" : "none";

  let recommendedStage: OpportunityStage = "inbox";
  if (done.problem) recommendedStage = "initial_research";
  if (done.problem && done.evidence && done.customer) recommendedStage = "problem_validation";
  if (recommendedStage === "problem_validation" && done.solution && done.competitors && done.commercial) recommendedStage = "market_validation";
  if (recommendedStage === "market_validation" && done.scored && done.costs) recommendedStage = "opportunity_scored";

  return {
    steps,
    completed: steps.filter((s) => s.status === "done").length,
    total: steps.length,
    phase: first?.phase ?? "decision",
    nextAction: first ? { step: first.key, label: first.label, action: first.action, helper: first.helper } : null,
    validationStatus,
    recommendedStage,
  };
}

export const PHASE_LABELS: Record<Phase, string> = {
  discovery: "Discovery", research: "Research", evaluation: "Evaluation", validation: "Validation planning", decision: "Human decision",
};

/** Steps that must be done before the engine recommends submitting for review. */
export const REVIEW_PREREQUISITES: StepKey[] = ["problem", "evidence", "solution", "customer", "competitors", "commercial", "scored", "validation_plan"];

export function readyForReview(p: WorkflowProgress): { ready: boolean; missing: string[] } {
  const missing = p.steps.filter((s) => REVIEW_PREREQUISITES.includes(s.key) && s.status === "todo").map((s) => s.label);
  return { ready: missing.length === 0, missing };
}
