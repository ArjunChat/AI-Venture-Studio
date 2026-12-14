/**
 * Research run orchestration and opportunity synthesis (pure, deterministic
 * given its providers).
 *
 * runResearch walks the provider chain source by source. A failing source is
 * recorded with its reason and the run continues; the run fails only when
 * every source failed. Synthesis groups findings into customer-problem
 * drafts, competitor mentions and opportunity candidates, flags duplicates
 * of existing opportunities, and lists what is still missing. Simulated
 * findings are reported separately and never feed candidates or decisions.
 */
import { tokens } from "./providers";
import {
  SourceError, dimensionLabel, type ContentExtractor, type EvidenceValidator, type PageRetriever, type ResearchAnalyzer, type ResearchDimension, type ResearchQuery,
  type RetrievedPage, type SearchHit, type SearchProvider, type ValidatedFinding,
} from "./types";

export interface ResearchChain {
  search: SearchProvider[];
  retrievers: PageRetriever[];
  extractor: ContentExtractor;
  analyzer: ResearchAnalyzer;
  validator: EvidenceValidator;
}

export interface SourceRecord {
  url: string; finalUrl: string; title: string; provider: string; kind: string; simulated: boolean; retrievedAt: Date | null;
  httpStatus: number | null; robots: string; bytes: number | null; sha256: string | null; status: "retrieved" | "failed" | "skipped";
  error: string | null; findings: number; evidenceId: string | null;
}

export interface ResearchOutcome {
  sources: SourceRecord[];
  findings: ValidatedFinding[];
  rejected: { statement: string; reason: string; url: string }[];
  providersUsed: { id: string; kind: string; simulated: boolean; available: boolean; reason: string }[];
  limitations: string[];
  /** True when nothing could be retrieved at all. */
  failed: boolean;
  /** True when at least one failure looks transient (worth retrying). */
  retryable: boolean;
}

export async function runResearch(chain: ResearchChain, q: ResearchQuery, signal?: AbortSignal): Promise<ResearchOutcome> {
  const providersUsed = chain.search.map((p) => ({ id: p.id, kind: p.kind, simulated: p.simulated, ...p.availability() }));
  const hits: SearchHit[] = [];
  const seenUrls = new Set<string>();
  for (const p of chain.search) {
    if (!p.availability().available) continue;
    for (const h of await p.search(q, signal)) {
      if (seenUrls.has(h.url)) continue;
      seenUrls.add(h.url);
      hits.push(h);
    }
  }
  const sources: SourceRecord[] = [];
  const findings: ValidatedFinding[] = [];
  const rejected: ResearchOutcome["rejected"] = [];
  let retryable = false;
  const pages: RetrievedPage[] = [];
  for (const h of hits.slice(0, q.maxSources)) {
    if (signal?.aborted) throw new SourceError("Cancelled", h.url, false);
    const retriever = chain.retrievers.find((r) => r.supports(h));
    const base = { url: h.url, title: h.title, provider: h.provider, kind: h.kind, simulated: h.simulated, evidenceId: h.evidenceId ?? null };
    if (!retriever) { sources.push({ ...base, finalUrl: h.url, retrievedAt: null, httpStatus: null, robots: "not_applicable", bytes: null, sha256: null, status: "skipped", error: "No retriever for this source", findings: 0 }); continue; }
    try {
      pages.push(await retriever.retrieve(h, signal));
    } catch (e) {
      const err = e instanceof SourceError ? e : new SourceError((e as Error).message, h.url, true);
      if (err.message === "Cancelled") throw err;
      retryable ||= err.retryable;
      sources.push({ ...base, finalUrl: h.url, retrievedAt: null, httpStatus: null, robots: /robots/.test(err.message) ? "disallowed" : "not_checked", bytes: null, sha256: null, status: "failed", error: err.message.slice(0, 500), findings: 0 });
    }
  }
  const retrieved = new Set(pages.map((p) => p.finalUrl));
  for (const page of pages) {
    const doc = chain.extractor.extract(page);
    const raw = chain.analyzer.analyze(doc, q);
    const v = chain.validator.validate(raw, doc, retrieved);
    findings.push(...v.accepted);
    rejected.push(...v.rejected.map((r) => ({ ...r, url: page.finalUrl })));
    sources.push({ url: page.url, finalUrl: page.finalUrl, title: doc.title, provider: page.provider, kind: page.kind, simulated: page.simulated, retrievedAt: page.retrievedAt,
      httpStatus: page.httpStatus, robots: page.robots, bytes: page.bytes, sha256: page.sha256, status: "retrieved", error: null, findings: v.accepted.length, evidenceId: page.evidenceId ?? null });
  }
  const limitations = researchLimitations(providersUsed, sources, findings);
  return { sources, findings, rejected, providersUsed, limitations, failed: hits.length > 0 && pages.length === 0, retryable };
}

export function researchLimitations(providers: ResearchOutcome["providersUsed"], sources: SourceRecord[], findings: ValidatedFinding[]): string[] {
  const out: string[] = ["Rule-based analysis: sentences are classified by keyword cues; no AI model was called."];
  const active = providers.filter((p) => p.available);
  if (active.length && active.every((p) => p.simulated)) out.push("SIMULATED research only: no real source was consulted. Nothing here is evidence.");
  else if (active.some((p) => p.simulated)) out.push("Includes SIMULATED sources; their findings are excluded from evidence and recommendations.");
  if (!active.some((p) => p.kind === "web")) out.push("No live web research was performed.");
  for (const p of providers.filter((x) => !x.available)) out.push(`${p.id} not used: ${p.reason}`);
  const failed = sources.filter((s) => s.status === "failed");
  if (failed.length) out.push(`${failed.length} source(s) could not be retrieved (see sources).`);
  if (!sources.length) out.push("No sources matched this query.");
  const real = findings.filter((f) => !f.simulated);
  if (real.length && new Set(real.map((f) => f.sourceUrl)).size < 3) out.push("Fewer than three independent real sources: treat any pattern as anecdotal.");
  return out;
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------
const STOP = new Set(["the", "and", "for", "with", "that", "this", "their", "they", "from", "into", "are", "was", "who", "how", "small", "every", "need", "needs"]);
const stem = (t: string) => t.replace(/(ings|ing|ers|er|es|s|ed)$/, "");
export const keyTerms = (s: string) => new Set(tokens(s).filter((t) => !STOP.has(t)).map(stem).filter((t) => t.length > 2));

export function similarity(a: string, b: string): number {
  const x = keyTerms(a), y = keyTerms(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  return inter / (x.size + y.size - inter);
}

export interface ExistingOpportunity { id: string; title: string; problemStatement: string | null; targetCustomer: string | null }
export const DUPLICATE_THRESHOLD = 0.45;

export function findDuplicate(candidate: { title: string; problemStatement: string; segment: string }, existing: ExistingOpportunity[]): { id: string; title: string; similarity: number } | null {
  let best: { id: string; title: string; similarity: number } | null = null;
  const text = `${candidate.title} ${candidate.problemStatement} ${candidate.segment}`;
  for (const o of existing) {
    const s = Math.max(similarity(candidate.title, o.title), similarity(text, `${o.title} ${o.problemStatement ?? ""} ${o.targetCustomer ?? ""}`));
    if (s >= DUPLICATE_THRESHOLD && (!best || s > best.similarity)) best = { id: o.id, title: o.title, similarity: Math.round(s * 100) / 100 };
  }
  return best;
}

// ---------------------------------------------------------------------------
// Synthesis
// ---------------------------------------------------------------------------
export type Frequency = "daily" | "weekly" | "monthly" | "occasional" | "unknown";
export interface ProblemDraft {
  key: string;
  segment: string;
  description: string;
  frequency: Frequency;
  /** Stated in a source ("costs hours", "delays shipments") — never inferred. */
  severitySignals: string[];
  workaround: string | null;
  spendMentions: string[];
  wtpQuotes: string[];
  alternatives: string[];
  supporting: number;
  contradicting: number;
  findingIndexes: number[];
  sources: number;
}
export interface CompetitorMention { name: string; findingIndexes: number[]; complaints: string[]; pricing: string[]; sources: number }
export interface OpportunityCandidate {
  title: string; problemStatement: string; segment: string; problemKey: string; findingIndexes: number[];
  duplicateOf: { id: string; title: string; similarity: number } | null; sources: number;
}
export interface Synthesis {
  problems: ProblemDraft[];
  competitors: CompetitorMention[];
  candidates: OpportunityCandidate[];
  byDimension: { dimension: ResearchDimension; label: string; supporting: number; contradicting: number; neutral: number }[];
  hypotheses: { index: number; statement: string; supporting: number; contradicting: number; verdict: "no_evidence" | "supported" | "contested" | "contradicted" }[];
  missing: string[];
  simulatedExcluded: number;
}

const freqOf = (s: string): Frequency =>
  /\b(every (day|evening|morning)|daily)\b/i.test(s) ? "daily" : /\b(every week|each week|weekly)\b/i.test(s) ? "weekly"
    : /\b(every month|each month|monthly)\b/i.test(s) ? "monthly" : /\b(sometimes|occasionally|now and then)\b/i.test(s) ? "occasional" : "unknown";
const SEVERITY = /\b(hours|days|cost[s]? (us|our|several)|delay\w*|lose|losing|mistakes?|worst|error-prone)\b/i;
const WORKAROUND = /\b(spreadsheet|manual(ly)?|by hand|calls? .{0,20}manually|broker|freelancer|email)\b/i;
const MONEY = /(\$|€|£)\s?\d[\d,.]*(\s?(per|\/)\s?\w+)?/g;

export function synthesize(findings: ValidatedFinding[], q: ResearchQuery, existing: ExistingOpportunity[]): Synthesis {
  const real = findings.map((f, i) => ({ f, i })).filter((x) => !x.f.simulated);
  const problemDims: ResearchDimension[] = ["recurring_problem", "workflow_inefficiency", "inefficient_solution", "underserved_segment", "automation_opportunity", "regulatory_or_tech_change", "pricing_gap"];

  // Problems: group supporting pain findings by hypothesis (or by dominant key terms).
  const groups = new Map<string, { f: ValidatedFinding; i: number }[]>();
  for (const x of real) {
    if (!problemDims.includes(x.f.dimension)) continue;
    if (x.f.stance === "neutral") continue;
    const key = x.f.hypothesisIndex != null ? `h${x.f.hypothesisIndex}` : `d:${x.f.dimension}`;
    groups.set(key, [...(groups.get(key) ?? []), x]);
  }
  const problems: ProblemDraft[] = [];
  for (const [key, xs] of [...groups.entries()].sort()) {
    const supporting = xs.filter((x) => x.f.stance === "supporting");
    if (!supporting.length) continue;
    const lead = supporting[0].f;
    const all = xs.map((x) => x.f.statement).join(" ");
    const hIndex = key.startsWith("h") ? Number(key.slice(1)) : null;
    problems.push({
      key,
      segment: q.segment,
      description: hIndex != null ? q.hypotheses[hIndex] : lead.statement,
      frequency: supporting.map((x) => freqOf(x.f.statement)).find((f) => f !== "unknown") ?? "unknown",
      severitySignals: supporting.filter((x) => SEVERITY.test(x.f.statement)).map((x) => x.f.quote).slice(0, 5),
      workaround: supporting.map((x) => x.f.statement).find((s) => WORKAROUND.test(s)) ?? null,
      spendMentions: [...new Set([...all.matchAll(MONEY)].map((m) => m[0]))].slice(0, 5),
      wtpQuotes: supporting.filter((x) => /\bwould pay\b|\bpay for\b/i.test(x.f.statement)).map((x) => x.f.quote).slice(0, 5),
      alternatives: [...new Set(xs.flatMap((x) => x.f.competitorMentions))].slice(0, 8),
      supporting: supporting.length,
      contradicting: xs.filter((x) => x.f.stance === "contradicting").length,
      findingIndexes: xs.map((x) => x.i),
      sources: new Set(xs.map((x) => x.f.sourceUrl)).size,
    });
  }

  // Competitors mentioned in real sources.
  const comp = new Map<string, CompetitorMention & { urls: Set<string> }>();
  for (const x of real) {
    for (const name of x.f.competitorMentions) {
      const k = name.toLowerCase();
      const c = comp.get(k) ?? { name, findingIndexes: [], complaints: [], pricing: [], sources: 0, urls: new Set<string>() };
      c.findingIndexes.push(x.i);
      c.urls.add(x.f.sourceUrl);
      if (x.f.stance === "supporting" && !/\$|pric|cost/i.test(x.f.statement)) c.complaints.push(x.f.quote);
      if (/\$|pric|cost/i.test(x.f.statement)) c.pricing.push(x.f.quote);
      comp.set(k, c);
    }
  }
  const competitors = [...comp.values()].map(({ urls, ...c }) => ({ ...c, sources: urls.size })).sort((a, b) => b.findingIndexes.length - a.findingIndexes.length || a.name.localeCompare(b.name));

  // Candidates: one per problem with at least one supporting real finding.
  const candidates: OpportunityCandidate[] = problems.map((p) => {
    const title = clip(`${capitalize(q.segment)}: ${clip(p.description.replace(/[.!?]+$/, ""), 90)}`, 150);
    const problemStatement = clip(p.description, 2000);
    return { title, problemStatement, segment: q.segment, problemKey: p.key, findingIndexes: p.findingIndexes, sources: p.sources, duplicateOf: findDuplicate({ title, problemStatement, segment: q.segment }, existing) };
  });

  const byDimension = q.dimensions.map((d) => {
    const fs = real.filter((x) => x.f.dimension === d);
    return { dimension: d, label: dimensionLabel(d), supporting: fs.filter((x) => x.f.stance === "supporting").length, contradicting: fs.filter((x) => x.f.stance === "contradicting").length, neutral: fs.filter((x) => x.f.stance === "neutral").length };
  });
  const hypotheses = q.hypotheses.map((statement, index) => {
    const fs = real.filter((x) => x.f.hypothesisIndex === index);
    const s = fs.filter((x) => x.f.stance === "supporting").length;
    const c = fs.filter((x) => x.f.stance === "contradicting").length;
    return { index, statement, supporting: s, contradicting: c, verdict: (s === 0 && c === 0 ? "no_evidence" : c === 0 ? "supported" : s > c ? "contested" : "contradicted") as Synthesis["hypotheses"][number]["verdict"] };
  });

  const missing: string[] = [];
  for (const d of byDimension) if (d.supporting + d.contradicting + d.neutral === 0) missing.push(`${d.label}: no real evidence found`);
  if (!real.some((x) => /\bwould pay\b|\$\s?\d|per month/i.test(x.f.statement))) missing.push("Willingness to pay: no real evidence of spend or stated willingness to pay");
  if (!competitors.length) missing.push("Competitors: none identified in real sources");
  if (!real.some((x) => x.f.dimension === "scalable_business")) missing.push("Market size: no sourced market data (never estimated without a source)");
  missing.push("Technical feasibility: needs a person's assessment (not inferable from customer sources)");
  for (const h of hypotheses) if (h.verdict === "no_evidence") missing.push(`Hypothesis ${h.index + 1}: no supporting or contradicting evidence yet`);

  return { problems, competitors, candidates, byDimension, hypotheses, missing, simulatedExcluded: findings.length - real.length };
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Problem hypotheses to test for a segment (deterministic templates; always labelled hypotheses). */
export function generateHypotheses(segment: string, dimensions: ResearchDimension[], seeds: string[] = []): string[] {
  const s = segment.trim();
  const t: Partial<Record<ResearchDimension, string>> = {
    recurring_problem: `${s} face a recurring problem that costs them time every week`,
    workflow_inefficiency: `${s} rely on manual work or spreadsheets for a core workflow`,
    inefficient_solution: `Existing tools used by ${s} are slow, limited or poorly suited to them`,
    pricing_gap: `Current solutions for ${s} are priced too high for the smaller customers`,
    competitor_weakness: `Competitors serving ${s} have repeated, specific weaknesses customers complain about`,
    regulatory_or_tech_change: `A new rule or technology change creates a new need for ${s}`,
    emerging_need: `Demand from ${s} for a new kind of service is growing`,
    underserved_segment: `Smaller ${s} are underserved by tools built for larger customers`,
    automation_opportunity: `Part of the work ${s} do by hand could be automated with simple software`,
    scalable_business: `The problem ${s} have is shared by a large market that could support a scalable business`,
  };
  const out = [...seeds.map((x) => x.trim()).filter((x) => x.length >= 10)];
  for (const d of dimensions) if (t[d] && !out.includes(t[d]!)) out.push(t[d]!);
  return out.slice(0, 12);
}
