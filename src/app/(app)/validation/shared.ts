import type { ValidationStatus } from "@/lib/customer-validation/load";

export const human = (s: string | null | undefined) => (s ?? "").replace(/_/g, " ");

export const STATUS_LABEL: Record<ValidationStatus, string> = {
  under_validation: "Under validation", paused: "Paused", ready_for_selection: "Ready for selection", rejected: "Rejected", selected_for_pilot: "Selected for pilot",
};
export const STATUS_TONE: Record<ValidationStatus, "blue" | "neutral" | "gold" | "red" | "green"> = {
  under_validation: "blue", paused: "neutral", ready_for_selection: "gold", rejected: "red", selected_for_pilot: "green",
};

export const VALIDATION_TABS = [
  { key: "overview", label: "Dashboard", href: "/validation" },
  { key: "compare", label: "Comparison", href: "/validation/compare" },
  { key: "pilot", label: "Pilot recommendation", href: "/validation/pilot" },
  { key: "history", label: "Decision history", href: "/validation/history" },
];

export const CLASS_LABEL: Record<string, string> = {
  verified_fact: "Verified fact", corroborated_fact: "Independently corroborated", single_source: "Single-source claim", user_provided: "User-provided",
  reasonable_assumption: "Reasonable assumption", hypothesis: "Hypothesis — needs validation", unknown: "Unknown",
};
export const CLASS_TONE: Record<string, "green" | "blue" | "amber" | "violet" | "neutral" | "gold"> = {
  verified_fact: "green", corroborated_fact: "green", single_source: "amber", user_provided: "blue", reasonable_assumption: "violet", hypothesis: "gold", unknown: "neutral",
};
export const READINESS_LABEL: Record<string, string> = {
  ready_for_pilot: "Ready for a pilot", needs_validation: "Needs more validation", insufficient_evidence: "Insufficient first-hand evidence", rejected: "Rejected by the evidence",
};
export const READINESS_TONE: Record<string, "green" | "gold" | "neutral" | "red"> = { ready_for_pilot: "green", needs_validation: "gold", insufficient_evidence: "neutral", rejected: "red" };
export const SOURCE_LABEL: Record<string, string> = {
  first_hand: "First-hand", public_evidence: "Public evidence", published_statistic: "Published statistic", heuristic: "Heuristic", unknown: "Unknown",
};
