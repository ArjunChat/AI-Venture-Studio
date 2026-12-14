/**
 * Venture execution agents (Phase 3). They reuse the agent registry (one
 * `agents` row per organization and key, added by migration 20261216000100)
 * and run here only in deterministic, rule-based mode: no model call, no web
 * research, no external action, $0. Runs are stored as agent_runs with mode
 * 'dry_run' and output.kind = 'rule_based_venture'.
 */
import type { CapabilityMode } from "@/lib/gtm/agents";

export interface VentureAgentSpec {
  key: "venture_blueprint" | "product_development" | "mvp_factory" | "business_operations" | "launch_readiness";
  name: string;
  role: string;
  version: string;
  capabilities: { label: string; mode: CapabilityMode }[];
  writes: string;
}

export const VENTURE_AGENT_RULES = [
  "Reuse existing VentureOS records; never invent facts, customers, prices or estimates. Missing stays missing.",
  "Never claim code was compiled, run, tested or deployed unless a person recorded that result.",
  "Never store secrets in artifacts; artifacts with secret findings are refused.",
  "Never deploy, publish, contact customers, purchase services or commit money.",
  "Never mark a launch item complete from documentation alone.",
] as const;

export const VENTURE_AGENTS: VentureAgentSpec[] = [
  {
    key: "venture_blueprint", name: "Venture Blueprint Agent", role: "Assembles the 16-section venture blueprint.", version: "1.0.0",
    capabilities: [
      { label: "Assemble sections from opportunity, evidence, evaluation and GTM records", mode: "rule_based" },
      { label: "Mark missing sections and where to fill them", mode: "rule_based" },
      { label: "Research missing market or customer information", mode: "requires_sources" },
    ],
    writes: "A new immutable blueprint version.",
  },
  {
    key: "product_development", name: "Product Development Agent", role: "PRD, requirements, stories, acceptance criteria, journeys, schema, API, architecture, UI, tasks, tests.", version: "1.0.0",
    capabilities: [
      { label: "Derive 11 deliverables from the blueprint", mode: "rule_based" },
      { label: "OpenAPI 3.1 and SQL DDL with row-level security", mode: "rule_based" },
      { label: "Write detailed UX copy and visual designs", mode: "requires_model" },
    ],
    writes: "New draft versions of the 11 product deliverables.",
  },
  {
    key: "mvp_factory", name: "MVP Factory Agent", role: "Implementation package, task plan and static checks.", version: "1.0.0",
    capabilities: [
      { label: "Implementation plan and task dependencies", mode: "rule_based" },
      { label: "Artifacts: migration, OpenAPI, Gherkin tests, task instructions, env template", mode: "rule_based" },
      { label: "Static checks: secrets, OpenAPI, RLS, SQL safety, Gherkin, coverage, task graph", mode: "rule_based" },
      { label: "Generate and compile application code in a sandbox", mode: "requires_model" },
    ],
    writes: "A project workspace, tasks, a new artifact build and its check report.",
  },
  {
    key: "business_operations", name: "Business Operations Agent", role: "SOPs, onboarding, support, checklists, sales, partnerships, knowledge base.", version: "1.0.0",
    capabilities: [
      { label: "Draft 7 operating documents from the blueprint and playbook", mode: "rule_based" },
      { label: "Tailor documents to interview transcripts", mode: "requires_model" },
    ],
    writes: "New draft versions of the 7 operations documents.",
  },
  {
    key: "launch_readiness", name: "Launch Readiness Agent", role: "Launch readiness across 11 areas.", version: "1.0.0",
    capabilities: [
      { label: "Evaluate items from records (tasks, checks, GTM, approvals)", mode: "rule_based" },
      { label: "Combine with human attestations", mode: "rule_based" },
    ],
    writes: "A new launch assessment snapshot.",
  },
];

export type VentureAgentKey = VentureAgentSpec["key"];
export function isVentureAgentKey(v: unknown): v is VentureAgentKey {
  return typeof v === "string" && VENTURE_AGENTS.some((a) => a.key === v);
}
export function ventureAgent(key: VentureAgentKey): VentureAgentSpec {
  return VENTURE_AGENTS.find((a) => a.key === key)!;
}

export const VENTURE_RUN_DISCLAIMER =
  "Rule-based run: no AI model was called, no web research was performed, nothing was deployed or sent outside VentureOS, and the cost was $0.";
