/**
 * Research provider architecture (Phase 4) — shared types.
 *
 * The research chain is split into six replaceable stages, each behind its
 * own interface so providers can be swapped independently:
 *
 *   SearchProvider        query → candidate sources (hits)
 *   PageRetriever         hit → raw page (honours robots.txt, rate limits)
 *   ContentExtractor      raw page → title, clean text, passages
 *   ResearchAnalyzer      document → raw findings (statement + verbatim quote)
 *   EvidenceValidator     raw findings → accepted findings with an honest status
 *   OpportunitySynthesizer findings → problems, competitors, candidates, gaps
 *
 * Provenance travels with every item: the provider id, whether the source is
 * SIMULATED, the URL, the title and the collection time. Simulated material is
 * never evidence: it is labelled at every stage and the database refuses to
 * promote it.
 */
import type { EvidenceCategory } from "@/lib/domain/constants";

export const RESEARCH_DIMENSIONS = [
  { key: "underserved_segment", label: "Underserved customer segment", category: "community_discussion" },
  { key: "recurring_problem", label: "Recurring customer problem", category: "customer_complaint" },
  { key: "inefficient_solution", label: "Inefficient existing solution", category: "customer_review" },
  { key: "emerging_need", label: "Emerging market need", category: "search_trend" },
  { key: "workflow_inefficiency", label: "Industry workflow inefficiency", category: "customer_complaint" },
  { key: "competitor_weakness", label: "Competitor weakness", category: "competitor_analysis" },
  { key: "pricing_gap", label: "Pricing gap", category: "pricing" },
  { key: "regulatory_or_tech_change", label: "Regulatory or technological change", category: "regulatory" },
  { key: "automation_opportunity", label: "Automation / micro-SaaS opportunity", category: "other" },
  { key: "scalable_business", label: "Larger scalable business", category: "market_research" },
] as const satisfies readonly { key: string; label: string; category: EvidenceCategory }[];
export type ResearchDimension = (typeof RESEARCH_DIMENSIONS)[number]["key"];
export const RESEARCH_DIMENSION_KEYS = RESEARCH_DIMENSIONS.map((d) => d.key) as ResearchDimension[];
export const dimensionLabel = (k: string) => RESEARCH_DIMENSIONS.find((d) => d.key === k)?.label ?? k.replace(/_/g, " ");
export const dimensionCategory = (k: ResearchDimension): EvidenceCategory => RESEARCH_DIMENSIONS.find((d) => d.key === k)!.category;

/** How a source was obtained. Only `simulated` is fake; it is never evidence. */
export type ProviderKind = "simulated" | "internal" | "web";
export type FindingClassification = "claim" | "assumption" | "hypothesis";
export type Stance = "supporting" | "contradicting" | "neutral";
export type Confidence = "low" | "medium" | "high";

export interface ResearchQuery {
  /** Customer segment or market being researched. */
  segment: string;
  /** Problem hypotheses to look for evidence for and against. */
  hypotheses: string[];
  dimensions: ResearchDimension[];
  /** Known competitor names (to recognise mentions). */
  knownCompetitors: string[];
  /** Explicit URLs a person asked to research (web provider only). */
  seedUrls: string[];
  maxSources: number;
}

export interface SearchHit {
  provider: string;
  kind: ProviderKind;
  simulated: boolean;
  url: string;
  title: string;
  snippet: string;
  /** Internal provider only: the recorded evidence row this came from. */
  evidenceId?: string;
  evidenceStatus?: string;
}

export type RobotsDecision = "allowed" | "disallowed" | "not_applicable" | "unavailable";

export interface RetrievedPage {
  provider: string;
  kind: ProviderKind;
  simulated: boolean;
  url: string;
  finalUrl: string;
  httpStatus: number | null;
  contentType: string | null;
  body: string;
  retrievedAt: Date;
  robots: RobotsDecision;
  bytes: number;
  sha256: string;
  evidenceId?: string;
  evidenceStatus?: string;
  /** Hit title, used when the page has none. */
  hintTitle: string;
}

export interface ExtractedDocument {
  page: RetrievedPage;
  title: string;
  text: string;
  /** Sentence-level passages, in document order. */
  passages: string[];
}

export interface RawFinding {
  statement: string;
  quote: string;
  sourceUrl: string;
  sourceTitle: string;
  dimension: ResearchDimension;
  category: EvidenceCategory;
  stance: Stance;
  /** What the analyzer believes this is; the validator decides what it may be stored as. */
  kind: "fact" | "claim" | "assumption" | "hypothesis";
  hypothesisIndex: number | null;
  competitorMentions: string[];
  cues: string[];
}

export interface ValidatedFinding extends Omit<RawFinding, "kind"> {
  classification: FindingClassification;
  confidence: Confidence;
  simulated: boolean;
  provider: string;
  collectedAt: Date;
  limitations: string[];
  evidenceId: string | null;
}

export interface ProviderAvailability { available: boolean; reason: string }

export interface SearchProvider {
  readonly id: string;
  readonly label: string;
  readonly kind: ProviderKind;
  readonly simulated: boolean;
  readonly requiresNetwork: boolean;
  /** True when using it costs money (never enabled without explicit authorization). */
  readonly paid: boolean;
  availability(): ProviderAvailability;
  search(q: ResearchQuery, signal?: AbortSignal): Promise<SearchHit[]>;
}

export interface PageRetriever {
  readonly id: string;
  supports(hit: SearchHit): boolean;
  retrieve(hit: SearchHit, signal?: AbortSignal): Promise<RetrievedPage>;
}

export interface ContentExtractor {
  readonly id: string;
  extract(page: RetrievedPage): ExtractedDocument;
}

export interface ResearchAnalyzer {
  readonly id: string;
  readonly kind: "rule_based" | "model";
  analyze(doc: ExtractedDocument, q: ResearchQuery): RawFinding[];
}

export interface EvidenceValidator {
  readonly id: string;
  validate(raw: RawFinding[], doc: ExtractedDocument, retrievedUrls: ReadonlySet<string>): { accepted: ValidatedFinding[]; rejected: { statement: string; reason: string }[] };
}

/** Thrown for a failure of one source; the run continues with the others. */
export class SourceError extends Error {
  constructor(message: string, readonly url: string, readonly retryable: boolean) { super(message); }
}
