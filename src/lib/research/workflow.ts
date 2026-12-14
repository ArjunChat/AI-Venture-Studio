/**
 * The 12-step autonomous discovery workflow, as status over recorded facts.
 * Each step is done, partial, todo or blocked — and "blocked" always says
 * what a person must provide. Step 12 (human review) is never completed by
 * the system: it is done only when a person accepted or rejected the
 * recommendation.
 */
export const DISCOVERY_STEPS = [
  { key: "segment", label: "Identify the market or segment", owner: "system" },
  { key: "hypotheses", label: "Generate problem hypotheses", owner: "system" },
  { key: "evidence", label: "Find supporting and contradicting evidence", owner: "system" },
  { key: "competitors", label: "Identify existing solutions and competitors", owner: "system" },
  { key: "market", label: "Estimate market attractiveness (only with sourced data)", owner: "person" },
  { key: "wtp", label: "Find willingness-to-pay evidence", owner: "system" },
  { key: "feasibility", label: "Evaluate technical feasibility", owner: "person" },
  { key: "distribution", label: "Assess distribution", owner: "person" },
  { key: "missing", label: "Identify missing information", owner: "system" },
  { key: "score", label: "Score and rank (14 criteria)", owner: "system" },
  { key: "experiment", label: "Recommend a validation experiment", owner: "system" },
  { key: "review", label: "Human review of the recommendation", owner: "person" },
] as const;
export type DiscoveryStepKey = (typeof DISCOVERY_STEPS)[number]["key"];
export type DiscoveryStepStatus = "done" | "partial" | "todo" | "blocked";

export interface DiscoveryRunFacts {
  segment: string | null;
  hypotheses: number;
  realSupporting: number;
  realContradicting: number;
  simulatedOnly: boolean;
  competitors: number;
  marketEvidence: number;
  wtpEvidence: number;
  criteriaScored: Partial<Record<"technical_feasibility" | "distribution_advantage" | "market_opportunity", boolean>>;
  missingListed: boolean;
  evaluationTotal: boolean;
  experimentProposed: boolean;
  recommendation: "none" | "pending_review" | "reviewed";
}

export function discoveryStatus(f: DiscoveryRunFacts): { key: DiscoveryStepKey; label: string; owner: string; status: DiscoveryStepStatus; note: string }[] {
  const sim = f.simulatedOnly ? " (simulated research does not count)" : "";
  const s = (key: DiscoveryStepKey, status: DiscoveryStepStatus, note: string) => {
    const d = DISCOVERY_STEPS.find((x) => x.key === key)!;
    return { key, label: d.label, owner: d.owner, status, note };
  };
  return [
    s("segment", f.segment ? "done" : "todo", f.segment ?? "Name a segment to research"),
    s("hypotheses", f.hypotheses ? "done" : "todo", `${f.hypotheses} hypothesis(es) — all labelled hypotheses, not facts`),
    s("evidence", f.realSupporting && f.realContradicting ? "done" : f.realSupporting || f.realContradicting ? "partial" : "todo",
      `${f.realSupporting} supporting, ${f.realContradicting} contradicting${sim}`),
    s("competitors", f.competitors ? "done" : "todo", `${f.competitors} competitor(s) recorded`),
    s("market", f.criteriaScored.market_opportunity && f.marketEvidence ? "done" : f.marketEvidence ? "partial" : "blocked",
      f.marketEvidence ? `${f.marketEvidence} sourced market item(s)` : "Needs sourced market data; never estimated without a source"),
    s("wtp", f.wtpEvidence ? "done" : "todo", f.wtpEvidence ? `${f.wtpEvidence} item(s)` : "No willingness-to-pay evidence yet"),
    s("feasibility", f.criteriaScored.technical_feasibility ? "done" : "blocked", f.criteriaScored.technical_feasibility ? "Scored" : "Needs a person's assessment"),
    s("distribution", f.criteriaScored.distribution_advantage ? "done" : "blocked", f.criteriaScored.distribution_advantage ? "Scored" : "Needs a person's assessment"),
    s("missing", f.missingListed ? "done" : "todo", f.missingListed ? "Listed in the report" : "Run research to list gaps"),
    s("score", f.evaluationTotal ? "done" : "todo", f.evaluationTotal ? "Weighted score available" : "At least 3 criteria must be scored"),
    s("experiment", f.experimentProposed ? "done" : "todo", f.experimentProposed ? "Proposed (contact or spend still needs approval)" : "None proposed yet"),
    s("review", f.recommendation === "reviewed" ? "done" : f.recommendation === "pending_review" ? "partial" : "todo",
      f.recommendation === "reviewed" ? "A person reviewed it" : f.recommendation === "pending_review" ? "Waiting for a person" : "No recommendation yet"),
  ];
}
