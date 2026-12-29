/**
 * Domain vocabulary shared by UI, validation and services.
 * These lists MUST stay in sync with the CHECK constraints in
 * the supabase/migrations CHECK constraints (a test enforces this).
 */

export type Tone = "neutral" | "blue" | "violet" | "gold" | "green" | "amber" | "red" | "slate";

function defineOptions<const T extends readonly { value: string; label: string }[]>(opts: T) {
  return opts;
}

export const OPPORTUNITY_STAGES = defineOptions([
  { value: "inbox", label: "Inbox", tone: "slate", description: "Newly captured, not yet researched." },
  { value: "initial_research", label: "Initial Research", tone: "blue", description: "Desk research underway." },
  { value: "problem_validation", label: "Problem Validation", tone: "blue", description: "Confirming the problem is real and painful." },
  { value: "market_validation", label: "Market Validation", tone: "violet", description: "Confirming market size and willingness to pay." },
  { value: "opportunity_scored", label: "Opportunity Scored", tone: "violet", description: "Scored against the framework." },
  { value: "awaiting_approval", label: "Awaiting Approval", tone: "gold", description: "Submitted for a human decision." },
  { value: "approved", label: "Approved", tone: "green", description: "Approved by a human decision-maker." },
  { value: "venture_creation", label: "Venture Creation", tone: "green", description: "A venture is being formed." },
  { value: "rejected", label: "Rejected", tone: "red", description: "Declined after review." },
  { value: "archived", label: "Archived", tone: "neutral", description: "Removed from the active pipeline." },
] as const);
export type OpportunityStage = (typeof OPPORTUNITY_STAGES)[number]["value"];
/** Stages shown as pipeline columns, in order. */
export const PIPELINE_STAGES: OpportunityStage[] = [
  "inbox", "initial_research", "problem_validation", "market_validation",
  "opportunity_scored", "awaiting_approval", "approved", "venture_creation",
];
/** Stages a user can set directly. "approved"/"venture_creation" require an approved approval (DB-enforced). */
export const RESEARCH_STAGES: OpportunityStage[] = [
  "inbox", "initial_research", "problem_validation", "market_validation", "opportunity_scored",
];
export const UNDER_RESEARCH_STAGES: OpportunityStage[] = ["initial_research", "problem_validation", "market_validation"];

export const OPPORTUNITY_SOURCES = defineOptions([
  { value: "manual", label: "Manual entry" },
  { value: "agent", label: "Agent discovery" },
  { value: "import", label: "Import" },
  { value: "referral", label: "Referral" },
] as const);

export const EVIDENCE_CATEGORIES = defineOptions([
  { value: "customer_complaint", label: "Customer complaint" },
  { value: "customer_review", label: "Customer review" },
  { value: "community_discussion", label: "Community discussion" },
  { value: "customer_interview", label: "Customer interview" },
  { value: "industry_report", label: "Industry report" },
  { value: "market_research", label: "Market research" },
  { value: "competitor_analysis", label: "Competitor analysis" },
  { value: "pricing", label: "Pricing information" },
  { value: "search_trend", label: "Search trend" },
  { value: "regulatory", label: "Regulatory development" },
  { value: "other", label: "Other" },
] as const);
export type EvidenceCategory = (typeof EVIDENCE_CATEGORIES)[number]["value"];

export const EVIDENCE_STATUSES = defineOptions([
  { value: "verified_fact", label: "Verified fact", tone: "green", description: "Checked against a cited source by a named reviewer." },
  { value: "unverified_claim", label: "Unverified claim", tone: "amber", description: "Sourced but not yet independently verified." },
  { value: "assumption", label: "Assumption", tone: "slate", description: "Believed true without direct evidence." },
  { value: "hypothesis", label: "Hypothesis", tone: "violet", description: "A testable proposition awaiting validation." },
] as const);
export type EvidenceStatus = (typeof EVIDENCE_STATUSES)[number]["value"];

export const CONFIDENCE_LEVELS = defineOptions([
  { value: "low", label: "Low", tone: "red" },
  { value: "medium", label: "Medium", tone: "amber" },
  { value: "high", label: "High", tone: "green" },
] as const);
export type Confidence = (typeof CONFIDENCE_LEVELS)[number]["value"];

export const ASSUMPTION_KINDS = defineOptions([
  { value: "assumption", label: "Assumption" },
  { value: "hypothesis", label: "Hypothesis" },
] as const);
export const ASSUMPTION_TOPICS = defineOptions([
  { value: "customer", label: "Customer" },
  { value: "problem", label: "Problem" },
  { value: "market_size", label: "Market size" },
  { value: "willingness_to_pay", label: "Willingness to pay" },
  { value: "pricing", label: "Pricing" },
  { value: "competition", label: "Competition" },
  { value: "distribution", label: "Distribution" },
  { value: "feasibility", label: "Feasibility" },
  { value: "regulatory", label: "Regulatory" },
  { value: "other", label: "Other" },
] as const);
export const ASSUMPTION_STATUSES = defineOptions([
  { value: "untested", label: "Untested", tone: "slate" },
  { value: "testing", label: "Testing", tone: "blue" },
  { value: "validated", label: "Validated", tone: "green" },
  { value: "invalidated", label: "Invalidated", tone: "red" },
] as const);

export const COMPETITOR_TYPES = defineOptions([
  { value: "direct", label: "Direct competitor" },
  { value: "indirect", label: "Indirect competitor" },
  { value: "alternative", label: "Alternative solution" },
  { value: "status_quo", label: "Status quo / DIY" },
] as const);

export const RESEARCH_DOC_TYPES = defineOptions([
  { value: "memo", label: "Research memo" },
  { value: "interview_notes", label: "Interview notes" },
  { value: "market_map", label: "Market map" },
  { value: "competitive_landscape", label: "Competitive landscape" },
  { value: "research_plan", label: "Research plan" },
  { value: "other", label: "Other" },
] as const);
export const RESEARCH_DOC_STATUSES = defineOptions([
  { value: "draft", label: "Draft", tone: "slate" },
  { value: "in_review", label: "In review", tone: "amber" },
  { value: "final", label: "Final", tone: "green" },
] as const);

export const VENTURE_STATUSES = defineOptions([
  { value: "proposed", label: "Proposed", tone: "slate" },
  { value: "approved", label: "Approved", tone: "blue" },
  { value: "building", label: "Building", tone: "violet" },
  { value: "testing", label: "Testing", tone: "violet" },
  { value: "launched", label: "Launched", tone: "gold" },
  { value: "growing", label: "Growing", tone: "green" },
  { value: "profitable", label: "Profitable", tone: "green" },
  { value: "paused", label: "Paused", tone: "amber" },
  { value: "closed", label: "Closed", tone: "neutral" },
] as const);
export type VentureStatus = (typeof VENTURE_STATUSES)[number]["value"];
export const VENTURE_DEVELOPMENT_STATUSES: VentureStatus[] = ["approved", "building", "testing"];
export const VENTURE_ACTIVE_STATUSES: VentureStatus[] = ["launched", "growing", "profitable"];

export const PRODUCT_STAGES = defineOptions([
  { value: "idea", label: "Idea" },
  { value: "prototype", label: "Prototype" },
  { value: "mvp", label: "MVP" },
  { value: "beta", label: "Beta" },
  { value: "general_availability", label: "General availability" },
] as const);

export const DOCUMENT_TYPES = defineOptions([
  { value: "business_plan", label: "Business plan" },
  { value: "financial_model", label: "Financial model" },
  { value: "pitch_deck", label: "Pitch deck" },
  { value: "legal", label: "Legal" },
  { value: "product_spec", label: "Product spec" },
  { value: "research", label: "Research" },
  { value: "other", label: "Other" },
] as const);

export const APPROVAL_TYPES = defineOptions([
  { value: "opportunity_approval", label: "Opportunity approval" },
  { value: "venture_creation", label: "Venture creation" },
  { value: "product_launch", label: "Product launch" },
  { value: "budget_allocation", label: "Budget allocation" },
  { value: "external_spending", label: "External spending" },
  { value: "contract_commitment", label: "Contract / partnership commitment" },
  { value: "funding_application", label: "Funding application" },
  { value: "external_communication", label: "External communication" },
  { value: "publishing", label: "Publishing (landing page, marketing)" },
  { value: "data_collection", label: "Customer data collection" },
  { value: "other", label: "Other consequential action" },
] as const);
export type ApprovalType = (typeof APPROVAL_TYPES)[number]["value"];

export const APPROVAL_STATUSES = defineOptions([
  { value: "pending", label: "Pending", tone: "gold" },
  { value: "approved", label: "Approved", tone: "green" },
  { value: "rejected", label: "Rejected", tone: "red" },
  { value: "changes_requested", label: "Changes requested", tone: "amber" },
  { value: "withdrawn", label: "Withdrawn", tone: "neutral" },
] as const);
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number]["value"];

export const RISK_LEVELS = defineOptions([
  { value: "low", label: "Low", tone: "green" },
  { value: "medium", label: "Medium", tone: "amber" },
  { value: "high", label: "High", tone: "red" },
  { value: "critical", label: "Critical", tone: "red" },
] as const);

export const AGENT_CATEGORIES = defineOptions([
  { value: "market_research", label: "Market Research" },
  { value: "problem_detection", label: "Problem Detection" },
  { value: "opportunity_validation", label: "Opportunity Validation" },
  { value: "competitor_intelligence", label: "Competitor Intelligence" },
  { value: "opportunity_scoring", label: "Opportunity Scoring" },
  { value: "product_strategy", label: "Product Strategy" },
  { value: "gtm_research", label: "GTM Research" },
  { value: "financial_analysis", label: "Financial Analysis" },
  { value: "other", label: "Other" },
] as const);

export const AGENT_IMPLEMENTATION_STATUSES = defineOptions([
  { value: "not_implemented", label: "Not implemented", tone: "slate" },
  { value: "in_development", label: "In development", tone: "amber" },
  { value: "implemented", label: "Implemented", tone: "green" },
] as const);

export const MODEL_PROVIDERS = defineOptions([
  { value: "openai", label: "OpenAI" },
  { value: "anthropic", label: "Anthropic" },
  { value: "openai_compatible", label: "OpenAI-compatible endpoint" },
] as const);
export type ModelProviderId = (typeof MODEL_PROVIDERS)[number]["value"];

export const AGENT_RUN_STATUSES = defineOptions([
  { value: "queued", label: "Queued", tone: "slate" },
  { value: "running", label: "Running", tone: "blue" },
  { value: "succeeded", label: "Succeeded", tone: "green" },
  { value: "failed", label: "Failed", tone: "red" },
  { value: "cancelled", label: "Cancelled", tone: "neutral" },
] as const);

export const COST_CATEGORIES = defineOptions([
  { value: "ai_model", label: "AI / model usage" },
  { value: "infrastructure", label: "Infrastructure" },
  { value: "software", label: "Software & subscriptions" },
  { value: "services", label: "Professional services" },
  { value: "marketing", label: "Marketing" },
  { value: "other", label: "Other" },
] as const);
export const USAGE_TYPES = defineOptions([
  { value: "completion", label: "Completion" },
  { value: "embedding", label: "Embedding" },
  { value: "tool_call", label: "Tool call" },
  { value: "subscription", label: "Subscription" },
  { value: "compute", label: "Compute" },
  { value: "storage", label: "Storage" },
  { value: "other", label: "Other" },
] as const);

export const ROLES = defineOptions([
  { value: "owner", label: "Owner", description: "Full control including members and roles." },
  { value: "admin", label: "Admin", description: "Configuration, ventures, budgets and approval decisions." },
  { value: "analyst", label: "Analyst", description: "Research: opportunities, evidence, scoring and approval requests." },
  { value: "viewer", label: "Viewer", description: "Read-only access." },
] as const);
export type Role = (typeof ROLES)[number]["value"];

export function optionLabel(options: readonly { value: string; label: string }[], value: string | null | undefined) {
  if (!value) return "—";
  return options.find((o) => o.value === value)?.label ?? value;
}

export function optionTone(options: readonly { value: string; tone?: string }[], value: string | null | undefined): Tone {
  return ((options.find((o) => o.value === value)?.tone as Tone | undefined) ?? "neutral");
}

export function values<T extends readonly { value: string }[]>(opts: T) {
  return opts.map((o) => o.value) as unknown as [T[number]["value"], ...T[number]["value"][]];
}

// ---------------------------------------------------------------------------
// Legal entities & Funding Intelligence (migration 20261213000300)
// ---------------------------------------------------------------------------
export const LEGAL_ENTITY_TYPES = defineOptions([
  { value: "unincorporated_individual", label: "Unincorporated (individual founder)" },
  { value: "sole_proprietorship", label: "Sole proprietorship" },
  { value: "general_partnership", label: "General partnership" },
  { value: "llc", label: "LLC" },
  { value: "c_corporation", label: "C corporation" },
  { value: "s_corporation", label: "S corporation" },
  { value: "nonprofit", label: "Nonprofit" },
  { value: "university_or_institution", label: "University / research institution" },
  { value: "other", label: "Other" },
] as const);

export const LEGAL_ENTITY_STATUSES = defineOptions([
  { value: "planned", label: "Planned (does not exist yet)", tone: "slate" },
  { value: "unincorporated", label: "Unincorporated", tone: "amber" },
  { value: "forming", label: "Forming", tone: "blue" },
  { value: "registered", label: "Registered", tone: "green" },
  { value: "dissolved", label: "Dissolved", tone: "neutral" },
] as const);

export const FUNDING_PROGRAM_TYPES = defineOptions([
  { value: "federal_grant", label: "Federal grant" },
  { value: "sbir_sttr", label: "SBIR / STTR" },
  { value: "state_grant", label: "State grant" },
  { value: "university_partnership", label: "University partnership" },
  { value: "competition", label: "Competition / prize" },
  { value: "accelerator_non_equity", label: "Non-equity accelerator" },
  { value: "corporate_program", label: "Corporate program" },
  { value: "economic_incentive", label: "Economic development incentive" },
  { value: "paid_pilot", label: "Paid pilot" },
  { value: "sponsored_research", label: "Sponsored research" },
  { value: "cloud_software_credits", label: "Cloud / software credits" },
  { value: "other", label: "Other" },
] as const);

export const FUNDING_SOURCE_STATUSES = defineOptions([
  { value: "unverified", label: "Source not verified", tone: "amber" },
  { value: "verified", label: "Official source verified", tone: "green" },
  { value: "outdated", label: "Needs re-check", tone: "red" },
] as const);

export const ELIGIBILITY_STATUSES = defineOptions([
  { value: "not_assessed", label: "Not assessed", tone: "slate", description: "No eligibility review yet." },
  { value: "potentially_eligible", label: "Potentially eligible", tone: "blue", description: "Appears to fit on paper; not confirmed." },
  { value: "needs_confirmation", label: "Requires professional or sponsor confirmation", tone: "amber", description: "Depends on facts or interpretations a lawyer, accountant or the sponsor must confirm." },
  { value: "verified_eligible", label: "Verified eligible", tone: "green", description: "Confirmed against the official source for a verified applicant entity, with a recorded basis." },
  { value: "ineligible", label: "Ineligible", tone: "red", description: "A stated requirement is not met." },
] as const);
export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number]["value"];

export const FUNDING_APPLICATION_STATUSES = defineOptions([
  { value: "identified", label: "Identified", tone: "slate" },
  { value: "researching", label: "Researching", tone: "blue" },
  { value: "preparing", label: "Preparing", tone: "violet" },
  { value: "submitted_externally", label: "Submitted (by a human, outside VentureOS)", tone: "gold" },
  { value: "awarded", label: "Awarded", tone: "green" },
  { value: "rejected", label: "Rejected", tone: "red" },
  { value: "withdrawn", label: "Withdrawn", tone: "neutral" },
  { value: "not_pursuing", label: "Not pursuing", tone: "neutral" },
] as const);

export const FUNDING_PRIORITIES = defineOptions([
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
] as const);
