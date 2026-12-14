/**
 * Market Research Agent — the first fully developed VentureOS agent.
 *
 * Architecture (each part replaceable, each testable on its own):
 *   instructions  MARKET_RESEARCH_INSTRUCTIONS — the brief a model receives (live mode)
 *   retrieval     ResearchSource — internal evidence today; web/API sources later
 *   extraction    validateResearchOutput / classifyAgentFinding — turns model output into
 *                 evidence with an honest status; rejects invented citations
 *   reasoning     Reasoner — RuleBasedReasoner today (no model); a model reasoner
 *                 runs in the Python runtime behind the pre-flight check
 *   scoring       evaluation.ts (Venture Evaluation Engine)
 *   orchestration discovery.ts + services/intelligence.ts
 *   persistence   services/intelligence.ts (agent_runs, evaluations, experiments)
 *   monitoring    agent_run_events + audit log
 *
 * What the rule-based path does — and does not — do:
 *   It builds a research plan from what is recorded, grades the evidence,
 *   lists the missing information, states testable hypotheses, evaluates
 *   whatever humans have assessed, and plans validation experiments.
 *   It does NOT search the web, read sources, estimate market sizes or
 *   produce any new factual claim. Its output says so explicitly.
 */
import { z } from "zod";
import { aggregateEvidence, classifyAgentFinding, type ClassifiedFinding, type EvidenceAggregate, type EvidenceLike } from "./evidence-quality";
import { evaluate, type CriterionAssessment, type Evaluation } from "./evaluation";
import { generateValidationPlan, type ExperimentPlan } from "./validation";
import type { BusinessModel } from "./business-models";

export const MARKET_RESEARCH_AGENT = {
  key: "market_research",
  version: "2.0.0",
  name: "Market Research Agent",
} as const;

export type CapabilityMode = "rule_based" | "requires_model" | "requires_sources";

export interface Capability {
  key: string;
  section: "A" | "B" | "C" | "D";
  label: string;
  /** What runs today without a model. */
  mode: CapabilityMode;
  note: string;
}

/** Honest capability matrix shown in the Agent Command Center. */
export const MARKET_RESEARCH_CAPABILITIES: Capability[] = [
  { key: "discovery_playbook", section: "A", label: "Problem discovery playbook", mode: "rule_based", note: "Where to look for each problem signal and what counts as evidence." },
  { key: "structure_observations", section: "A", label: "Structure problem observations into opportunities", mode: "rule_based", note: "Turns observations you provide into Inbox opportunities marked as hypotheses." },
  { key: "find_problems_online", section: "A", label: "Find problems in reviews, communities and job posts", mode: "requires_sources", note: "Needs a configured web/API research source." },
  { key: "research_plan", section: "B", label: "Research plan and gap analysis", mode: "rule_based", note: "Open questions per topic, based on what is recorded." },
  { key: "segments_personas", section: "B", label: "Segments, personas, trends, market size", mode: "requires_model", note: "Needs a model and sources; market sizes only with cited data." },
  { key: "competitor_mapping", section: "B", label: "Competitor and pricing mapping", mode: "requires_sources", note: "Recorded competitors are used today; discovery needs sources." },
  { key: "evidence_grading", section: "C", label: "Evidence quality grading", mode: "rule_based", note: "Verified / sourced / unsourced / speculative, per criterion." },
  { key: "commercial_evaluation", section: "C", label: "Commercial evaluation (14 criteria)", mode: "rule_based", note: "Computes from human assessments; drafting scores needs a model." },
  { key: "business_model_fit", section: "C", label: "Business model fit", mode: "rule_based", note: "Evaluates under the chosen model's weight profile; never forces an AI model." },
  { key: "hypotheses", section: "D", label: "Testable hypotheses", mode: "rule_based", note: "States what must be true, from recorded fields only." },
  { key: "validation_plan", section: "D", label: "Validation experiments", mode: "rule_based", note: "Targets the weakest, least-evidenced criteria." },
  { key: "draft_scores", section: "D", label: "Draft scores with rationale", mode: "requires_model", note: "Model drafts; a human must review before they count." },
];

/** System instructions for the live (model) path. Versioned with the agent. */
export const MARKET_RESEARCH_INSTRUCTIONS = `You are the VentureOS Market Research Agent (v${MARKET_RESEARCH_AGENT.version}).
Goal: find underserved, commercially viable customer problems and assess them honestly.
Rules you must follow:
1. Use ONLY the documents provided in this run. Cite each factual statement with the URL of the document it came from and a short verbatim quote.
2. Never invent statistics, market sizes, revenue estimates, customer interviews, competitors, prices or citations. If data is missing, say "unknown" and list it under missing_information.
3. Label every statement: "claim" (sourced), "assumption" (believed, unsourced) or "hypothesis" (testable proposition). Never label anything "verified" — only a human reviewer can verify.
4. Do not assume the answer is an AI product. Consider micro-SaaS, B2B software, workflow automation, vertical software, services and marketplaces on their merits.
5. Score criteria only as DRAFTS with rationale and the findings they rely on; humans decide.
Return JSON matching the schema exactly.`;

// ---------------------------------------------------------------------------
// Retrieval & reasoning interfaces (provider-independent)
// ---------------------------------------------------------------------------
export interface SourceDocument {
  sourceId: string;
  url: string;
  title: string;
  excerpt: string;
  status?: string;
}

export interface ResearchSource {
  id: string;
  label: string;
  kind: "internal" | "web_search" | "api";
  requiresNetwork: boolean;
  isConfigured(): boolean;
  search(query: string, limit?: number): Promise<SourceDocument[]>;
}

/** Evidence already recorded in VentureOS for this opportunity. No network. */
export class InternalEvidenceSource implements ResearchSource {
  readonly id = "internal_evidence";
  readonly label = "VentureOS evidence library";
  readonly kind = "internal" as const;
  readonly requiresNetwork = false;
  constructor(private readonly items: { title: string; sourceUrl: string | null; summary: string | null; status: string }[]) {}
  isConfigured() {
    return true;
  }
  async search(query: string, limit = 20): Promise<SourceDocument[]> {
    const terms = query.toLowerCase().split(/\W+/).filter((t) => t.length > 2);
    const scored = this.items
      .filter((i) => i.sourceUrl)
      .map((i) => {
        const text = `${i.title} ${i.summary ?? ""}`.toLowerCase();
        return { i, hits: terms.length ? terms.filter((t) => text.includes(t)).length : 1 };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits);
    return scored.slice(0, limit).map(({ i }) => ({ sourceId: this.id, url: i.sourceUrl!, title: i.title, excerpt: (i.summary ?? "").slice(0, 500), status: i.status }));
  }
}

export interface ResearchInput {
  opportunity: {
    title: string;
    summary: string | null;
    problemStatement: string | null;
    targetCustomer: string | null;
    customerSegments: string | null;
    proposedSolution: string | null;
    monetizationModel: string | null;
    marketSizeAssumptions: string | null;
  };
  businessModel: BusinessModel | null;
  evidence: (EvidenceLike & { title: string; category: string; summary: string | null })[];
  competitorCount: number;
  assumptions: { topic: string; status: string }[];
  /** Human (or reviewed) criterion assessments, if any. */
  assessments: CriterionAssessment[];
}

export interface ResearchQuestion {
  id: string;
  question: string;
  status: "open" | "has_data";
  whereToLook: string[];
  recordAs: string;
}

export interface ResearchSection {
  key: "A" | "B" | "C" | "D";
  title: string;
  questions: ResearchQuestion[];
}

export interface Hypothesis {
  topic: "customer" | "problem" | "willingness_to_pay" | "distribution" | "competition" | "feasibility";
  statement: string;
}

export interface MarketResearchReport {
  kind: "rule_based_analysis";
  agent: { key: string; version: string };
  disclaimer: string;
  researchPlan: ResearchSection[];
  evidence: EvidenceAggregate;
  hypotheses: Hypothesis[];
  evaluation: Evaluation;
  validationPlan: ExperimentPlan[];
  openQuestionCount: number;
  capabilitiesUsed: string[];
  capabilitiesNotRun: { key: string; reason: string }[];
}

export interface Reasoner {
  id: string;
  kind: "rule_based" | "model";
  analyze(input: ResearchInput): Promise<MarketResearchReport>;
}

export const RULE_BASED_DISCLAIMER =
  "Rule-based analysis. No AI model was called and no web research was performed. " +
  "It organises what is already recorded, identifies gaps and plans validation; it adds no new facts.";

const has = (s: string | null | undefined) => !!s && s.trim().length > 0;

/** Deterministic reasoner: same input, same output. */
export class RuleBasedReasoner implements Reasoner {
  readonly id = "rule_based";
  readonly kind = "rule_based" as const;

  async analyze(input: ResearchInput): Promise<MarketResearchReport> {
    return buildRuleBasedReport(input);
  }
}

export function buildRuleBasedReport(input: ResearchInput): MarketResearchReport {
  const o = input.opportunity;
  const cats = new Set(input.evidence.map((e) => e.category));
  const sourced = (category: string) => input.evidence.some((e) => e.category === category && has(e.sourceUrl ?? null));
  const q = (id: string, question: string, answered: boolean, whereToLook: string[], recordAs: string): ResearchQuestion => ({
    id, question, status: answered ? "has_data" : "open", whereToLook, recordAs,
  });

  const researchPlan: ResearchSection[] = [
    {
      key: "A", title: "Problem discovery",
      questions: [
        q("A1", "What exactly is the problem, in the customer's own words?", has(o.problemStatement), ["Customer interviews", "Support forums", "Reddit/community threads"], "Problem statement + customer_complaint evidence"),
        q("A2", "How is it handled today, and what does that workaround cost?", sourced("customer_complaint") || sourced("customer_interview"), ["Interviews", "Job postings for manual roles", "Template marketplaces"], "Evidence: customer_interview / customer_complaint"),
        q("A3", "Is the existing software outdated, fragmented or inadequate?", sourced("customer_review") || input.competitorCount > 0, ["Review sites (G2, Capterra, app stores)", "Competitor changelogs"], "Evidence: customer_review; Competitors tab"),
      ],
    },
    {
      key: "B", title: "Market research",
      questions: [
        q("B1", "Who exactly is the customer, and which segment is reachable first?", has(o.targetCustomer) && has(o.customerSegments), ["Industry associations", "Directories", "LinkedIn search counts"], "Target customer & segments fields"),
        q("B2", "How big is the reachable market? (only from cited data)", sourced("industry_report") || sourced("market_research"), ["Government statistics", "Industry reports", "Public company filings"], "Evidence: industry_report with source URL"),
        q("B3", "Which trends or structural changes make this timely?", sourced("search_trend") || sourced("regulatory"), ["Search trends", "Regulatory changes", "Technology shifts"], "Evidence: search_trend / regulatory"),
        q("B4", "Who are the competitors and substitutes, and how do they price?", input.competitorCount > 0 && sourced("pricing"), ["Competitor websites & pricing pages", "Review sites"], "Competitors tab + pricing evidence"),
      ],
    },
    {
      key: "C", title: "Commercial validation",
      questions: [
        q("C1", "Do customers already pay to solve this? How much?", sourced("pricing") || cats.has("customer_interview"), ["Competitor pricing", "Interviews about current spend"], "Evidence: pricing / customer_interview"),
        q("C2", "Which acquisition channel can reach them affordably?", input.assumptions.some((a) => a.topic === "distribution" && a.status === "validated"), ["Communities", "Partners", "Marketplaces/integrations"], "Assumption (distribution) → validate"),
        q("C3", "What regulatory or technical barriers exist?", sourced("regulatory") || input.assumptions.some((a) => a.topic === "regulatory"), ["Regulator websites", "Industry bodies"], "Evidence: regulatory"),
        q("C4", "Which business model fits: micro-SaaS, B2B software, service, marketplace…?", input.businessModel != null, ["Competitor models", "Customer buying process"], "Venture evaluation: business model"),
      ],
    },
    {
      key: "D", title: "Opportunity definition",
      questions: [
        q("D1", "What is the proposed solution and why is it better than the status quo?", has(o.proposedSolution), ["Interviews", "Competitor gaps"], "Proposed solution field"),
        q("D2", "How will it make money?", has(o.monetizationModel), ["Competitor pricing", "Pricing tests"], "Monetization field"),
        q("D3", "What is the cheapest experiment that could disprove it?", false, ["Validation experiments below"], "Validation experiment"),
      ],
    },
  ];

  const hypotheses: Hypothesis[] = [];
  const customer = o.targetCustomer?.trim();
  const problem = o.problemStatement?.trim();
  if (customer && problem) hypotheses.push({ topic: "problem", statement: `${customer} experience this problem at least monthly and it costs them measurable time or money: ${clip(problem)}` });
  if (customer) hypotheses.push({ topic: "willingness_to_pay", statement: `${customer} already spend money or significant time on workarounds and would pay for a better solution.` });
  if (customer) hypotheses.push({ topic: "distribution", statement: `${customer} can be reached through at least one channel at an acquisition cost below first-year gross profit.` });
  if (has(o.proposedSolution)) hypotheses.push({ topic: "feasibility", statement: `A sellable first version of the proposed solution can be built within 8 weeks by the studio's current team.` });
  if (input.competitorCount === 0) hypotheses.push({ topic: "competition", statement: "No incumbent already solves this well for this segment (unchecked: no competitors recorded)." });

  const evaluation = evaluate(input.businessModel, input.assessments);
  const validationPlan = generateValidationPlan(
    { title: o.title, problemStatement: o.problemStatement, targetCustomer: o.targetCustomer, proposedSolution: o.proposedSolution, monetizationModel: o.monetizationModel },
    evaluation,
  );
  const openQuestionCount = researchPlan.reduce((n, s) => n + s.questions.filter((x) => x.status === "open").length, 0);
  return {
    kind: "rule_based_analysis",
    agent: { key: MARKET_RESEARCH_AGENT.key, version: MARKET_RESEARCH_AGENT.version },
    disclaimer: RULE_BASED_DISCLAIMER,
    researchPlan,
    evidence: aggregateEvidence(input.evidence),
    hypotheses,
    evaluation,
    validationPlan,
    openQuestionCount,
    capabilitiesUsed: MARKET_RESEARCH_CAPABILITIES.filter((c) => c.mode === "rule_based").map((c) => c.key),
    capabilitiesNotRun: MARKET_RESEARCH_CAPABILITIES.filter((c) => c.mode !== "rule_based").map((c) => ({
      key: c.key, reason: c.mode === "requires_model" ? "Needs an approved model run (paid AI budget is $0)." : "Needs a configured research source.",
    })),
  };
}

const clip = (s: string, n = 160) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------------------
// Problem discovery (section A)
// ---------------------------------------------------------------------------
export const DISCOVERY_SIGNALS = [
  { key: "underserved_problem", label: "Underserved customer problem", whereToLook: ["Niche subreddits and forums", "App-store and G2 reviews (1–3 stars)", "Support communities"], evidence: "Repeated complaints from different people, with links.", redFlag: "Only one loud voice, or complaints about price alone." },
  { key: "operational_inefficiency", label: "Recurring operational inefficiency", whereToLook: ["Operations job postings", "Industry forums", "Interviews with operators"], evidence: "Described weekly/daily workarounds and time spent.", redFlag: "Inefficiency nobody is measured on." },
  { key: "manual_workflow", label: "Expensive manual workflow", whereToLook: ["Job postings mentioning spreadsheets/data entry", "Upwork/Fiverr task listings", "Template marketplaces"], evidence: "Money already paid for manual labour or freelancers.", redFlag: "Work that is rare or one-off." },
  { key: "fragmented_market", label: "Fragmented or outdated software market", whereToLook: ["Review sites", "Software directories", "Competitor changelogs and age"], evidence: "Many small vendors, old UIs, poor reviews, no clear leader.", redFlag: "A well-funded leader shipping quickly." },
  { key: "inadequate_solutions", label: "Inadequate existing solutions", whereToLook: ["Competitor reviews", "Feature-request boards", "Churn complaints"], evidence: "Specific, repeated gaps in named products.", redFlag: "Gaps only enterprise buyers care about." },
  { key: "overlooked_niche", label: "Niche overlooked by large companies", whereToLook: ["Trade associations", "Vertical publications", "Local business groups"], evidence: "A defined segment with budget and no tailored product.", redFlag: "Segment too small to reach profitably." },
] as const;
export type DiscoverySignal = (typeof DISCOVERY_SIGNALS)[number]["key"];

export const problemBriefSchema = z.object({
  segment: z.string().trim().min(3, "Describe the customer segment").max(300),
  signal: z.enum(DISCOVERY_SIGNALS.map((s) => s.key) as [DiscoverySignal, ...DiscoverySignal[]]).optional(),
  /** One observed problem per line, written by a person. */
  observations: z.string().trim().min(10, "Add at least one observation").max(10_000),
});
export type ProblemBrief = z.infer<typeof problemBriefSchema>;

export interface CandidateOpportunity {
  title: string;
  problemStatement: string;
  targetCustomer: string;
  summary: string;
  signal: DiscoverySignal | null;
}

/**
 * Turns observations a PERSON wrote into Inbox opportunity drafts. It adds
 * no facts: the problem statement is the observation verbatim, and every
 * candidate is labelled as an unvalidated hypothesis.
 */
export function structureObservations(brief: ProblemBrief, max = 10): CandidateOpportunity[] {
  const seen = new Set<string>();
  const out: CandidateOpportunity[] = [];
  for (const raw of brief.observations.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim();
    if (line.length < 10) continue;
    const norm = line.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(norm)) continue;
    seen.add(norm);
    const firstSentence = line.split(/(?<=[.!?])\s/)[0];
    out.push({
      title: clip(firstSentence.replace(/[.!?]$/, ""), 120).padEnd(3, "."),
      problemStatement: clip(line, 5000),
      targetCustomer: brief.segment,
      summary: clip(`Hypothesis from a recorded observation (not yet validated). Segment: ${brief.segment}.`, 2000),
      signal: brief.signal ?? null,
    });
    if (out.length >= max) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Extraction: validating a model's structured output (live path)
// ---------------------------------------------------------------------------
export const researchOutputSchema = z.object({
  findings: z.array(z.object({
    statement: z.string().trim().min(3).max(2000),
    kind: z.string(),
    topic: z.string().max(60).optional(),
    source_url: z.string().max(2000).nullish(),
    quote: z.string().max(1000).nullish(),
  })).max(200),
  missing_information: z.array(z.string().max(500)).max(100).default([]),
});

export interface ValidatedResearchOutput {
  accepted: (ClassifiedFinding & { topic: string | null })[];
  rejected: { statement: string; reason: string }[];
  missingInformation: string[];
  warnings: string[];
}

/**
 * Validates model output before anything is stored. Citations must point at
 * documents retrieved in the same run; numbers stated without a usable
 * source are rejected outright (no unsourced market sizes or revenue figures).
 */
export function validateResearchOutput(raw: unknown, retrieved: SourceDocument[]): ValidatedResearchOutput {
  const parsed = researchOutputSchema.safeParse(raw);
  if (!parsed.success) {
    return { accepted: [], rejected: [], missingInformation: [], warnings: ["Model output did not match the required schema; nothing was accepted."] };
  }
  const urls = new Set(retrieved.map((d) => d.url));
  const accepted: ValidatedResearchOutput["accepted"] = [];
  const rejected: ValidatedResearchOutput["rejected"] = [];
  const warnings: string[] = [];
  for (const f of parsed.data.findings) {
    const c = classifyAgentFinding({ statement: f.statement, kind: f.kind, sourceUrl: f.source_url ?? null, quote: f.quote ?? null }, urls);
    const hasFigure = /\$\s?\d|\d[\d,.]*\s?(%|percent|million|billion|bn|m\b|k\b)/i.test(f.statement);
    if (hasFigure && c.status !== "hypothesis" && !c.sourceUrl) {
      rejected.push({ statement: f.statement, reason: "Contains a figure without a source retrieved in this run." });
      continue;
    }
    if (c.warnings.length) warnings.push(...c.warnings.map((w) => `"${clip(f.statement, 60)}": ${w}`));
    accepted.push({ ...c, topic: f.topic ?? null });
  }
  return { accepted, rejected, missingInformation: parsed.data.missing_information, warnings };
}
