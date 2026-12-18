/**
 * Execution labels (pure). Every execution shown in the UI says how its
 * result was produced. Simulated research is never labelled as research.
 */
import type { ExecutionType } from "./types";

export const EXECUTION_LABELS: Record<ExecutionType, { label: string; tone: "slate" | "blue" | "green" | "amber" | "violet"; description: string }> = {
  deterministic: { label: "Deterministic", tone: "slate", description: "Rule-based code over stored records; no model call." },
  model_backed: { label: "Model-backed", tone: "blue", description: "A language model produced it; grounded, quality-checked, awaiting human review." },
  externally_researched: { label: "Externally researched", tone: "violet", description: "Built on findings fetched from real external sources." },
  simulated: { label: "Simulated", tone: "amber", description: "Generated test data. Not research and never evidence." },
  human_reviewed: { label: "Human-reviewed", tone: "green", description: "A person accepted the result." },
};

/** Label for a mission result (agent_missions.result) and its review state. */
export function missionExecutionType(result: Record<string, unknown> | null | undefined, reviewStatus?: string | null): ExecutionType {
  if (reviewStatus === "accepted") return "human_reviewed";
  if (result?.executor === "model_backed") return "model_backed";
  return "deterministic";
}

/** Label for a research run. */
export function researchExecutionType(simulated: boolean): ExecutionType {
  return simulated ? "simulated" : "externally_researched";
}
