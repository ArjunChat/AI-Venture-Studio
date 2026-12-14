/**
 * Specialised GTM agents. They reuse the existing agent registry (one
 * `agents` row per organization and key) and run here only in a
 * deterministic, rule-based mode: no model call, no web research, $0.
 * Runs are stored as agent_runs with mode 'dry_run' and
 * output.kind = 'rule_based_gtm'.
 *
 * Distribution Research and Revenue Modeling reuse the registry rows seeded
 * since Phase 1 (gtm_research, financial_analysis); the other three keys are
 * added by migration 20261215000100.
 */
export type CapabilityMode = "rule_based" | "requires_model" | "requires_sources";

export interface GtmAgentSpec {
  key: "customer_intelligence" | "gtm_strategy" | "gtm_research" | "financial_analysis" | "growth_experiments";
  name: string;
  role: string;
  version: string;
  capabilities: { label: string; mode: CapabilityMode }[];
  /** What a rule-based run writes (always into empty slots only, or as planned/draft records). */
  writes: string;
}

export const GTM_AGENT_RULES = [
  "Never present an assumption as a research finding. Research-backed items need a retrieved source.",
  "Never invent financial inputs (prices, volumes, churn, margins, CAC, costs). Report them as missing.",
  "Projections are labelled projections; never describe them as results.",
  "Never contact partners or customers, publish, advertise or commit money. Draft proposals for human review only.",
  "Never overwrite what a person wrote; fill empty sections only.",
] as const;

export const GTM_AGENTS: GtmAgentSpec[] = [
  {
    key: "customer_intelligence", name: "Customer Intelligence Agent", role: "ICP, segments, personas, stakeholders, pains, triggers, willingness to pay, objections, alternatives.", version: "1.0.0",
    capabilities: [
      { label: "Draft ICP and segments from recorded fields", mode: "rule_based" },
      { label: "Buying-stakeholder map by business model (hypotheses)", mode: "rule_based" },
      { label: "Gap review and segment prioritisation", mode: "rule_based" },
      { label: "Mine reviews, communities and interviews for pains and objections", mode: "requires_sources" },
      { label: "Synthesise personas from interview notes", mode: "requires_model" },
    ],
    writes: "Empty customer-profile sections of the GTM plan (labelled assumptions/hypotheses).",
  },
  {
    key: "gtm_strategy", name: "GTM Strategy Agent", role: "Positioning, value proposition, differentiation, messaging, pricing, launch, channels, retention, expansion.", version: "1.0.0",
    capabilities: [
      { label: "Business-model playbook (motion, pricing approaches, extra sections)", mode: "rule_based" },
      { label: "Draft strategy sections from the customer profile", mode: "rule_based" },
      { label: "Strategy validation (missing sections, focus, channel fit)", mode: "rule_based" },
      { label: "Write messaging copy variants", mode: "requires_model" },
    ],
    writes: "Empty strategy sections, pricing approach and primary channels (if unset).",
  },
  {
    key: "gtm_research", name: "Distribution Research Agent", role: "Channel fit, channel assessments, partner and commission proposals.", version: "1.0.0",
    capabilities: [
      { label: "Channel fit by business model", mode: "rule_based" },
      { label: "Create unscored assessments for suggested channels", mode: "rule_based" },
      { label: "Commission and revenue-share calculations", mode: "rule_based" },
      { label: "Find affiliates, creators, resellers and partners", mode: "requires_sources" },
      { label: "Estimate channel CAC from benchmarks", mode: "requires_sources" },
    ],
    writes: "Channel assessments in status 'idea' for suggested channels not yet assessed (no scores).",
  },
  {
    key: "financial_analysis", name: "Revenue Modeling Agent", role: "Revenue models, unit economics, scenarios, missing-input checklist.", version: "1.0.0",
    capabilities: [
      { label: "Unit economics and scenarios from entered inputs", mode: "rule_based" },
      { label: "Missing-input checklist", mode: "rule_based" },
      { label: "Benchmark inputs from cited sources", mode: "requires_sources" },
    ],
    writes: "Nothing: it reports metrics and the inputs still needed. It never fills in numbers.",
  },
  {
    key: "growth_experiments", name: "Growth Experiment Planning Agent", role: "Low-cost, fast, measurable growth experiments per channel.", version: "1.0.0",
    capabilities: [
      { label: "Experiment templates per channel", mode: "rule_based" },
      { label: "Priority by impact, cost, speed and measurability", mode: "rule_based" },
      { label: "Approval requirement per experiment", mode: "rule_based" },
      { label: "Draft campaign copy", mode: "requires_model" },
    ],
    writes: "Planned growth experiments for top channels without an open experiment.",
  },
];

export type GtmAgentKey = GtmAgentSpec["key"];

export function isGtmAgentKey(v: unknown): v is GtmAgentKey {
  return typeof v === "string" && GTM_AGENTS.some((a) => a.key === v);
}
export function gtmAgent(key: GtmAgentKey): GtmAgentSpec {
  return GTM_AGENTS.find((a) => a.key === key)!;
}

export const GTM_RUN_DISCLAIMER =
  "Rule-based GTM analysis. No AI model was called, no web research was performed and nothing was executed outside VentureOS. Drafts are assumptions and hypotheses for human review.";
