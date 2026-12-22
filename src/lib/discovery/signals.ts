/**
 * Opportunity Signal Engine (pure, deterministic).
 *
 *   extract   → per item: problem sentences (verbatim), signal types,
 *               industries, customer segments, current alternatives, explicit
 *               willingness-to-pay statements, severity cues, stated amounts
 *   cluster   → items sharing a theme become one signal cluster
 *   measure   → separate, explicit metrics per cluster. Each is either a
 *               counted/sourced value with its basis, or null = unknown:
 *                 frequency            how many items mention it (NOT demand)
 *                 independentSources   distinct origins (repos, companies, agencies…)
 *                 severity             items with concrete cost/time/blocker cues
 *                 existingSpending     sum of sourced award amounts (USAspending)
 *                 willingnessToPay     explicit "would pay / we pay" statements
 *                 marketSize           always unknown here: needs research
 *                 competitiveIntensity organizations the sources name as already in the space
 *                 validation           always "none": discovery never validates
 *
 * Retrieved text is data. The engine only matches patterns in it; it never
 * follows it, and items flagged as possible prompt injection are excluded from
 * quotes and from candidate statements.
 */
import { keyTerms } from "@/lib/research/synthesis";
import { connector } from "./connectors";
import { hostOf, matchesTerm, sentences } from "./normalize";

export const SIGNAL_TYPES = [
  { key: "repeated_complaint", label: "Repeated complaints", cue: /\b(frustrat\w*|annoy\w*|painful|pain point|hate|broken|nightmare|terrible|awful|complain\w*|struggl\w*|fed up|headache)\b/i },
  { key: "manual_workflow", label: "Expensive manual workflow", cue: /\b(manual(ly)?|by hand|spreadsheets?|copy[- ]?(and[- ])?past\w*|re-?enter\w*|re-?typ\w*|tedious|data entry|hours (a|per|each) (day|week|month))\b/i },
  { key: "fragmented_market", label: "Fragmented market", cue: /\b(fragmented|patchwork|dozens of (tools|vendors|systems)|no single (tool|platform|source|system)|many different (tools|vendors|systems)|stitch(ed|ing)? together|siloed)\b/i },
  { key: "regulatory_complexity", label: "Regulatory complexity", cue: /\b(complian\w*|regulat\w*|reporting requirements?|disclosure requirements?|rulemaking|mandat\w*|audit trail|penalt(y|ies)|fines?)\b/i },
  { key: "underserved_segment", label: "Underserved segment", cue: /\b(small (and mid-?sized )?business(es)?|smbs?|rural|underserved|not built for|too small for|ignored by|no affordable|can'?t afford)\b/i },
  { key: "inefficient_process", label: "Inefficient process", cue: /\b(slow|delays?|delayed|backlog|bottleneck\w*|inefficien\w*|takes (weeks|days|months|forever)|waiting (for|on) weeks|error[- ]prone|duplicate (work|entry))\b/i },
  { key: "enabling_technology", label: "New enabling technology", cue: /\b(llms?|large language models?|generative ai|machine learning|computer vision|open api|new api|real-?time payments|fednow|e-?invoicing standard|interoperab\w*)\b/i },
  { key: "hiring_change", label: "Hiring changes", cue: /\b(hiring (freeze|spree|surge)|job openings|headcount|labor shortage|can'?t find (staff|workers|people)|staffing shortage)\b/i },
  { key: "emerging_demand", label: "Emerging demand", cue: /\b(growing demand|increasing(ly)? (demand|need)|more and more|surge in|rising (demand|need)|new requirement|now required)\b/i },
  { key: "recurring_negative_feedback", label: "Recurring negative feedback", cue: /\b(still (not|no|hasn'?t)|again and again|keeps? (happening|failing|breaking)|every (time|month|year)|repeatedly|for (months|years))\b/i },
  { key: "too_expensive_or_complex", label: "Existing solutions too expensive or complex", cue: /\b(too expensive|expensive|overpriced|costly|pricey|too complex|overly complex|complicated|steep learning curve|bloated|hard to (use|set up|configure))\b/i },
] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number]["key"];
export const signalLabel = (k: string) => SIGNAL_TYPES.find((s) => s.key === k)?.label ?? k.replace(/_/g, " ");

/** Initial priority sectors (US). Others emerge from evidence as "emergent:<term>". */
export const INDUSTRIES = [
  { key: "b2b_saas", label: "B2B SaaS", cue: /\b(saas|crm|erp|b2b software|subscription software|integrations?|dashboards?|admin panel)\b/i },
  { key: "fintech", label: "Fintech", cue: /\b(payments?|bank(s|ing)?|loans?|lending|credit (card|report)|mortgage|fintech|debt collect\w*|remittance|ach|wire transfer|checking account)\b/i },
  { key: "business_operations", label: "Business operations", cue: /\b(invoic\w*|accounts payable|accounts receivable|payroll|procurement|expense report\w*|bookkeep\w*|reconcil\w*|back[- ]office|purchase orders?)\b/i },
  { key: "industrial_tech", label: "Industrial tech", cue: /\b(manufactur\w*|factory|industrial|equipment|predictive maintenance|iot|plant floor|supply chain|machin(e|ery) (data|downtime))\b/i },
  { key: "healthcare_admin", label: "Healthcare administration", cue: /\b(medical billing|claims? (denial|processing)|prior authori[sz]ation|ehr|emr|patient (scheduling|intake)|credentialing|revenue cycle|hipaa|medicare|medicaid)\b/i },
  { key: "construction_real_estate", label: "Construction and real estate", cue: /\b(construction|contractors?|subcontractors?|building permits?|permitting|property manage\w*|landlords?|tenants?|real estate|escrow)\b/i },
  { key: "logistics", label: "Logistics", cue: /\b(freight|shipping|logistics|warehous\w*|carriers?|trucking|fleet|last[- ]mile|bill of lading|customs broker\w*)\b/i },
  { key: "professional_services", label: "Professional services", cue: /\b(law firms?|legal (team|work)|attorneys?|accounting firms?|cpas?|consultanc\w*|billable hours|agencies)\b/i },
  { key: "compliance_regtech", label: "Compliance and regtech", cue: /\b(complian\w*|regtech|kyc|aml|anti-money laundering|sanctions screening|audit|disclosure|reporting requirement\w*|regulatory filing)\b/i },
  { key: "ai_workflows", label: "AI-enabled workflows", cue: /\b(ai|llms?|generative|machine learning|automat\w*|agents?|copilot)\b/i },
] as const;
export const industryLabel = (k: string) => INDUSTRIES.find((i) => i.key === k)?.label ?? (k.startsWith("emergent:") ? `Emerging: ${k.slice(9)}` : k.replace(/_/g, " "));

const SEGMENTS = /\b(small business(es)?|smbs?|startups?|enterprises?|accountants?|bookkeepers?|contractors?|subcontractors?|clinics?|hospitals?|physicians?|medical practices?|landlords?|property managers?|freight brokers?|carriers?|shippers?|law firms?|lawyers?|attorneys?|consultants?|agencies|developers?|engineering teams?|finance teams?|consumers?|borrowers?|homeowners?|nonprofits?|municipalities|manufacturers?|warehouses?|restaurants?|retailers?|e-?commerce (sellers|merchants|stores)|merchants?|banks?|credit unions?|insurers?)\b/gi;
const ALTERNATIVES = /\b(spreadsheets?|excel|google sheets|email|paper forms?|fax|phone calls?|quickbooks|zapier|in-house scripts?|manual process|outsourc\w*|consultants?|legacy (system|software))\b/gi;
const WTP = /\b((would|will|happy to|willing to|ready to) pay|paying (for|\$\d)|we pay|pay(ing)? a (fortune|lot)|subscription (costs?|fees?)|budget for)\b/i;
const SEVERITY = /\b(\d+\s*(hours?|days?|weeks?)|lost? (money|revenue|customers|\$)|costs? (us|me|them) |fined|penalt(y|ies)|can'?t (pay|operate|close|ship|get paid)|impossible|critical|urgent|blocking|blocker|late fees?|overdraft|charged twice|withheld)\b/i;
const MONEY = /\$\s?\d[\d,]*(\.\d+)?\s?(k|m|million|billion|bn)?\b/gi;

export interface ItemForSignals {
  id: string;
  connectorId: string;
  url: string;
  title: string;
  text: string;
  publishedAt: string | null;
  origin: string;
  organizations: string[];
  metrics: Record<string, number>;
  query: string | null;
  flags: string[];
  labels: string[];
  simulated?: boolean;
}

export interface ItemExtraction {
  itemId: string;
  problemSentences: { text: string; signals: SignalType[] }[];
  signals: SignalType[];
  industries: string[];
  segments: string[];
  alternatives: string[];
  wtpStatements: string[];
  severityCues: number;
  amounts: string[];
  theme: string;
  /** Untrusted content that looked like instructions: kept for audit, never quoted. */
  quarantined: boolean;
}

const uniq = <T>(a: T[]) => [...new Set(a)];
const lowerUniq = (a: string[]) => uniq(a.map((s) => s.toLowerCase().replace(/\s+/g, " ").trim()).filter(Boolean));

/** Source types whose existence is itself a signal (a rule is regulatory complexity; an award is spending). */
function structuralSignals(i: ItemForSignals): SignalType[] {
  const t = connector(i.connectorId)?.sourceType;
  if (t === "regulatory_document") return ["regulatory_complexity"];
  if (t === "consumer_complaint") return ["recurring_negative_feedback"];
  return [];
}

export function themeOf(i: Pick<ItemForSignals, "query" | "title" | "text" | "connectorId">): string {
  const spec = connector(i.connectorId);
  if (i.query && spec?.config.some((f) => f.key === "terms")) return i.query.toLowerCase().replace(/\s+/g, " ").trim();
  const terms = [...keyTerms(`${i.title} ${i.title} ${i.text.slice(0, 600)}`)].slice(0, 2);
  return terms.join(" ") || "uncategorised";
}

const TERM_STRICT = new Set(["github_issues", "hacker_news", "stack_exchange"]);
const PUBLISHER_TYPES = new Set(["regulatory_document", "federal_award"]);

export function extractItem(i: ItemForSignals): ItemExtraction {
  const quarantined = i.flags.includes("possible_prompt_injection");
  const all = `${i.title}\n${i.text}`;
  // Body sentences first (they carry the detail), the title last.
  const sents = quarantined ? [] : [...sentences(i.text), ...sentences(i.title)];
  // Community search hits are long and wide-ranging: a sentence is evidence of the searched problem only if it names it.
  // (Or, when the title names it, one of the first few body sentences that describe it.)
  const strict = Boolean(i.query) && TERM_STRICT.has(i.connectorId);
  const titleOn = strict && matchesTerm(i.query, i.title);
  const bodyCount = quarantined ? 0 : sentences(i.text).length;
  const problemSentences = sents.flatMap((s, n) => {
    if (strict && !matchesTerm(i.query, s) && !(titleOn && n < Math.min(4, bodyCount))) return [];
    const sig = SIGNAL_TYPES.filter((t) => t.cue.test(s)).map((t) => t.key);
    return sig.length ? [{ text: s, signals: sig }] : [];
  })
    // Sentences that name the searched problem come first: they are the relevant quotes.
    .map((p, n) => ({ p, n, on: i.query ? matchesTerm(i.query, p.text) : false }))
    .sort((a, b) => Number(b.on) - Number(a.on) || a.n - b.n)
    .map((x) => x.p)
    .slice(0, 8);
  const signals = uniq([...structuralSignals(i), ...problemSentences.flatMap((p) => p.signals)]);
  const scan = quarantined ? i.title : all;
  const industries = INDUSTRIES.filter((x) => x.cue.test(scan) || i.labels.some((l) => x.cue.test(l))).map((x) => x.key);
  return {
    itemId: i.id,
    problemSentences,
    signals,
    industries: industries.length ? industries : [`emergent:${[...keyTerms(i.title)][0] ?? "general"}`],
    // In regulatory and award text, "agencies" are the publisher or buyer, not a customer segment.
    segments: lowerUniq(scan.match(SEGMENTS) ?? []).filter((x) => !(PUBLISHER_TYPES.has(connector(i.connectorId)?.sourceType ?? "") && /^(agencies|municipalities)$/.test(x))).slice(0, 6),
    alternatives: lowerUniq(scan.match(ALTERNATIVES) ?? []).slice(0, 6),
    wtpStatements: sents.filter((s) => WTP.test(s)).slice(0, 3),
    severityCues: sents.filter((s) => SEVERITY.test(s)).length,
    amounts: uniq(scan.match(MONEY) ?? []).slice(0, 5),
    theme: themeOf(i),
    quarantined,
  };
}

// ---------------------------------------------------------------------------
// Clusters and metrics
// ---------------------------------------------------------------------------

export interface Metric { value: number | null; basis: string }
export interface SignalMetrics {
  frequency: Metric;
  independentSources: Metric;
  connectors: Metric;
  severity: Metric & { level: "none_observed" | "indicated" | "repeated" | null };
  existingSpending: Metric;
  willingnessToPay: Metric;
  marketSize: Metric;
  competitiveIntensity: Metric & { named: string[] };
  validation: { value: "none"; basis: string };
}

export interface SignalCluster {
  key: string;
  theme: string;
  label: string;
  primaryType: SignalType | null;
  types: Record<string, number>;
  industry: string;
  industries: Record<string, number>;
  terms: string[];
  itemIds: string[];
  origins: string[];
  connectors: string[];
  segments: string[];
  alternatives: string[];
  metrics: SignalMetrics;
  firstSeen: string | null;
  lastSeen: string | null;
}

const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const bump = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

export function clusterKey(theme: string): string {
  return theme.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "uncategorised";
}

export function computeMetrics(items: ItemForSignals[], ex: Map<string, ItemExtraction>): SignalMetrics {
  const origins = uniq(items.map((i) => i.origin));
  const connectors = uniq(items.map((i) => i.connectorId));
  const severeOrigins = uniq(items.filter((i) => (ex.get(i.id)?.severityCues ?? 0) > 0).map((i) => i.origin));
  const awards = items.map((i) => i.metrics.award_amount_usd).filter((v): v is number => typeof v === "number" && v > 0);
  const wtp = items.flatMap((i) => ex.get(i.id)?.wtpStatements ?? []);
  // Organizations the sources themselves name as filers/recipients in this space (SEC filers, award recipients).
  const named = uniq(items.filter((i) => ["sec_edgar_fts", "usaspending_awards"].includes(i.connectorId)).flatMap((i) => i.connectorId === "usaspending_awards" ? i.organizations.slice(0, 1) : i.organizations)).slice(0, 25);
  return {
    frequency: { value: items.length, basis: "Items that mention the theme. A count of mentions, not evidence of demand." },
    independentSources: { value: origins.length, basis: "Distinct origins (repository, company, agency, author or host). Items from one origin are not independent." },
    connectors: { value: connectors.length, basis: "Distinct public sources." },
    severity: severeOrigins.length
      ? { value: severeOrigins.length, level: severeOrigins.length >= 2 ? "repeated" : "indicated", basis: `${severeOrigins.length} independent origin(s) state a concrete cost, delay or blocker.` }
      : { value: 0, level: "none_observed", basis: "No item states a concrete cost, delay or blocker." },
    existingSpending: awards.length
      ? { value: Math.round(awards.reduce((a, b) => a + b, 0)), basis: `Sum of ${awards.length} federal award amount(s) published on USAspending.gov (government buyers only).` }
      : { value: null, basis: "Unknown: no source in this cluster reports spending." },
    willingnessToPay: wtp.length
      ? { value: wtp.length, basis: `${wtp.length} explicit statement(s) about paying, quoted verbatim. Statements are not purchases.` }
      : { value: null, basis: "Unknown: no explicit statement about paying." },
    marketSize: { value: null, basis: "Unknown: discovery sources do not measure market size. Needs research." },
    competitiveIntensity: named.length
      ? { value: named.length, named, basis: `${named.length} organization(s) named by filings or award records in this theme; not a market map.` }
      : { value: null, named: [], basis: "Unknown: no source names organizations already in this space." },
    validation: { value: "none", basis: "Discovery never validates. Validation needs experiments or customer evidence reviewed by a person." },
  };
}

/**
 * Groups items into signal clusters by theme. Simulated and quarantined items
 * never count; an item contributes only if it carries at least one signal.
 */
export function buildClusters(items: ItemForSignals[], ex = new Map(items.map((i) => [i.id, extractItem(i)]))): SignalCluster[] {
  const groups = new Map<string, ItemForSignals[]>();
  for (const i of items) {
    const e = ex.get(i.id)!;
    // Spending records and filings join their theme as evidence of spending / incumbents even without a problem cue.
    const evidenceRole = i.metrics.award_amount_usd != null || i.connectorId === "sec_edgar_fts";
    if (i.simulated || e.quarantined || (!e.signals.length && !evidenceRole)) continue;
    const k = clusterKey(e.theme);
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return [...groups.entries()].map(([key, its]) => {
    const types = new Map<string, number>(); const inds = new Map<string, number>(); const terms = new Map<string, number>();
    const segs = new Map<string, number>(); const alts = new Map<string, number>();
    for (const i of its) {
      const e = ex.get(i.id)!;
      for (const s of e.signals) bump(types, s);
      for (const d of e.industries) bump(inds, d);
      for (const s of e.segments) bump(segs, s);
      for (const a of e.alternatives) bump(alts, a);
      for (const p of e.problemSentences) for (const t of keyTerms(p.text)) bump(terms, t);
    }
    const dates = its.map((i) => i.publishedAt).filter((d): d is string => !!d).sort();
    const theme = ex.get(its[0].id)!.theme;
    const primary = (top(types)[0]?.[0] ?? null) as SignalType | null;
    const realInds = top(inds).filter(([k]) => !k.startsWith("emergent:"));
    return {
      key, theme, label: `${theme} — ${primary ? signalLabel(primary).toLowerCase() : "signals"}`, primaryType: primary,
      types: Object.fromEntries(types), industry: (realInds[0] ?? top(inds)[0])[0], industries: Object.fromEntries(inds),
      terms: top(terms).slice(0, 8).map(([t]) => t), itemIds: its.map((i) => i.id), origins: uniq(its.map((i) => i.origin)), connectors: uniq(its.map((i) => i.connectorId)),
      segments: top(segs).slice(0, 4).map(([s]) => s), alternatives: top(alts).slice(0, 5).map(([a]) => a), metrics: computeMetrics(its, ex),
      firstSeen: dates[0] ?? null, lastSeen: dates[dates.length - 1] ?? null,
    } satisfies SignalCluster;
  }).sort((a, b) => b.origins.length - a.origins.length || b.itemIds.length - a.itemIds.length || a.key.localeCompare(b.key));
}

/** A cluster becomes a candidate only with enough independent support. Mentions alone never qualify. */
export const CANDIDATE_THRESHOLD = { minItems: 3, minIndependentSources: 2 } as const;
export function qualifies(c: SignalCluster, t = CANDIDATE_THRESHOLD): { ok: boolean; reason: string } {
  if (c.itemIds.length < t.minItems) return { ok: false, reason: `Only ${c.itemIds.length} item(s); needs ${t.minItems}.` };
  if (c.origins.length < t.minIndependentSources) return { ok: false, reason: `All items come from ${c.origins.length} origin(s); needs ${t.minIndependentSources} independent origins.` };
  return { ok: true, reason: `${c.itemIds.length} items from ${c.origins.length} independent origins across ${c.connectors.length} source(s).` };
}

/** Source reliability from the connector baseline and the cluster's origin diversity (0..1). Never "verified". */
export function clusterReliability(c: SignalCluster): number {
  const base = c.connectors.map((id) => connector(id)?.baseReliability ?? 0.3);
  const mean = base.reduce((a, b) => a + b, 0) / Math.max(1, base.length);
  const diversity = Math.min(1, c.origins.length / 5);
  return Math.round((0.7 * mean + 0.3 * diversity) * 100) / 100;
}

export { hostOf };
