/**
 * Stage E — evidence register and claim classification (pure).
 *
 * Every important claim behind an opportunity is classified as one of:
 *
 *   verified_fact        published by an official statistical publisher, or
 *                        first-hand evidence a person verified (a signed
 *                        agreement, a deposit, revenue)
 *   corroborated_fact    at least two INDEPENDENT sources say the same thing
 *   single_source_claim  one independent source says it
 *   user_provided        a person recorded it (interviews, assumptions they own)
 *   reasonable_assumption a stated assumption or rule of thumb, with its basis
 *   hypothesis           untested; needs validation
 *   unknown              no evidence at all
 *
 * Independence is assessed, not counted: copies of one underlying source
 * (same content hash, same canonical URL, same text) collapse to one, and
 * several items from one author, repository or account count once. Public
 * discussion of a problem is never treated as validation of a business.
 */
import type { Assessment } from "@/lib/market/assessment";
import { DATASETS, type DatasetKey } from "@/lib/market/datasets";
import { connector } from "@/lib/discovery/connectors";
import {
  canonicalUrl, COMMITMENT_KINDS, commercialRank, hostOf, normalizeText,
  type CommercialRecord, type CompetitorEntry, type ExperimentRecord, type InterviewRecord,
} from "./types";

export const CLAIM_CLASSES = ["verified_fact", "corroborated_fact", "single_source_claim", "user_provided", "reasonable_assumption", "hypothesis", "unknown"] as const;
export type ClaimClass = (typeof CLAIM_CLASSES)[number];
export const CLAIM_CLASS_LABELS: Record<ClaimClass, string> = {
  verified_fact: "Verified fact", corroborated_fact: "Independently corroborated fact", single_source_claim: "Single-source claim",
  user_provided: "User-provided information", reasonable_assumption: "Reasonable assumption", hypothesis: "Hypothesis requiring validation", unknown: "Unknown",
};

export type EvidenceKind = "public_post" | "public_record" | "published_statistic" | "competitor_observation" | "interview" | "commercial" | "experiment" | "assumption";
export type Confidence = "none" | "low" | "medium" | "high";

export interface EvidenceItem {
  id: string;
  kind: EvidenceKind;
  source: string;
  publisher: string;
  url: string | null;
  retrievedAt: string | null;
  evidenceDate: string | null;
  reliability: number;
  /** Items with the same key are one underlying source. */
  independenceKey: string;
  /** Other independent sources that support the same claim(s). */
  corroboration: number;
  duplicateOf: string | null;
  claims: string[];
  relatedAssumption: string | null;
  confidence: Confidence;
  verification: "verified" | "unverified" | "user_provided" | "official";
  stale: boolean;
  staleReason: string | null;
  summary: string;
}

export interface Claim {
  key: string;
  statement: string;
  classification: ClaimClass;
  evidenceIds: string[];
  independentSources: number;
  basis: string;
  /** What would move it up a class. */
  toStrengthen: string | null;
}

export interface EvidenceConflict { key: string; topic: string; positions: string[]; evidenceIds: string[]; blocking: boolean }

export interface EvidenceReview {
  generatedAt: string;
  items: EvidenceItem[];
  claims: Claim[];
  duplicates: { id: string; duplicateOf: string; reason: string }[];
  conflicts: EvidenceConflict[];
  stale: { id: string; reason: string }[];
  unsupported: { key: string; statement: string; reason: string }[];
  counts: Record<ClaimClass, number>;
  independentPublicSources: number;
  /** True only with first-hand evidence. Public discussion alone never validates. */
  firstHandEvidence: boolean;
  note: string;
}

export interface PublicEvidenceInput {
  id: string;
  connectorId: string;
  url: string;
  title: string;
  quote: string;
  origin: string;
  publishedAt: string | null;
  retrievedAt: string | null;
  contentHash: string | null;
  verified: boolean;
  signals: string[];
}

export interface RegisterInputs {
  now: string;
  problemStatement: string;
  targetCustomer: string | null;
  keyAssumptions: string[];
  hypotheses: { key: string; text: string }[];
  assessment: Assessment | null;
  publicEvidence: PublicEvidenceInput[];
  competitorEntries: CompetitorEntry[];
  interviews: InterviewRecord[];
  commercial: CommercialRecord[];
  experiments: ExperimentRecord[];
}

/** Evidence older than this is flagged stale (it may no longer describe the market). */
export const STALE_AFTER_DAYS: Record<EvidenceKind, number> = {
  public_post: 730, public_record: 1095, published_statistic: 1825, competitor_observation: 365, interview: 365, commercial: 365, experiment: 540, assumption: 3650,
};

const DAY = 86_400_000;
const ageDays = (now: string, d: string | null) => (d ? (Date.parse(now) - Date.parse(d)) / DAY : null);
const PUBLISHER_TYPES = new Set(["regulatory_document", "federal_award", "company_filing"]);

function staleness(kind: EvidenceKind, now: string, date: string | null, expiresAt?: string | null): { stale: boolean; reason: string | null } {
  if (expiresAt && Date.parse(expiresAt) < Date.parse(now)) return { stale: true, reason: `Cached copy expired on ${expiresAt.slice(0, 10)}; refresh before relying on it.` };
  const age = ageDays(now, date);
  if (age != null && age > STALE_AFTER_DAYS[kind]) return { stale: true, reason: `${Math.round(age / 30)} months old (limit ${Math.round(STALE_AFTER_DAYS[kind] / 30)} for ${kind.replace(/_/g, " ")}).` };
  return { stale: false, reason: null };
}

/** The year-month a statistic's vintage refers to, for staleness ("2022" → end of 2022). */
const vintageDate = (v: string) => (/^\d{4}$/.test(v) ? `${v}-12-31` : /^FY(\d{4})$/.test(v) ? `${v.slice(2)}-09-30` : null);

export function buildEvidenceReview(i: RegisterInputs): EvidenceReview {
  const items: EvidenceItem[] = [];
  const duplicates: EvidenceReview["duplicates"] = [];

  // --- Public posts and records: collapse copies, then group by independent origin ----
  const seenHash = new Map<string, string>(), seenUrl = new Map<string, string>(), seenText = new Map<string, string>();
  for (const e of i.publicEvidence) {
    const c = connector(e.connectorId);
    const isRecord = PUBLISHER_TYPES.has(c?.sourceType ?? "");
    const kind: EvidenceKind = isRecord ? "public_record" : "public_post";
    const cu = canonicalUrl(e.url), tx = normalizeText(e.quote);
    let dup: string | null = null, reason = "";
    if (e.contentHash && seenHash.has(e.contentHash)) { dup = seenHash.get(e.contentHash)!; reason = "Same content hash"; }
    else if (cu && seenUrl.has(cu)) { dup = seenUrl.get(cu)!; reason = "Same page (canonical URL)"; }
    else if (tx.length >= 40 && seenText.has(tx)) { dup = seenText.get(tx)!; reason = "Same text published at another address (copy or syndication)"; }
    if (dup) duplicates.push({ id: e.id, duplicateOf: dup, reason });
    else { if (e.contentHash) seenHash.set(e.contentHash, e.id); if (cu) seenUrl.set(cu, e.id); if (tx.length >= 40) seenText.set(tx, e.id); }
    const st = staleness(kind, i.now, e.publishedAt ?? e.retrievedAt);
    items.push({
      id: e.id, kind, source: c?.label ?? e.connectorId, publisher: c?.publisher ?? hostOf(e.url) ?? "unknown", url: e.url,
      retrievedAt: e.retrievedAt, evidenceDate: e.publishedAt, reliability: c?.baseReliability ?? 0.3,
      // One author, repository or issuing agency is one source, however many items it produced.
      independenceKey: `${isRecord ? "record" : "post"}:${hostOf(e.url) ?? e.connectorId}:${e.origin}`,
      corroboration: 0, duplicateOf: dup, claims: [], relatedAssumption: null,
      confidence: e.verified ? "high" : isRecord ? "medium" : "low", verification: e.verified ? "verified" : "unverified",
      ...st, staleReason: st.reason, summary: e.quote.slice(0, 300),
    });
  }

  // --- Published statistics (one source per dataset and subject) -----------------------
  const a = i.assessment;
  for (const p of a?.sources ?? []) {
    const spec = DATASETS[p.dataset as DatasetKey];
    const expires = spec ? new Date(Date.parse(p.retrievedAt) + spec.refreshDays * DAY).toISOString() : null;
    const st = staleness("published_statistic", i.now, vintageDate(p.vintage) ?? p.retrievedAt, expires);
    items.push({
      id: `stat:${p.dataset}:${p.vintage}:${p.url}`, kind: "published_statistic", source: p.label, publisher: p.publisher, url: p.url,
      retrievedAt: p.retrievedAt, evidenceDate: vintageDate(p.vintage), reliability: 0.95, independenceKey: `stat:${p.publisher}:${p.dataset}`,
      corroboration: 0, duplicateOf: null, claims: [], relatedAssumption: null, confidence: "high", verification: "official",
      ...st, staleReason: st.reason, summary: `${p.label}, vintage ${p.vintage}`,
    });
  }

  // --- Competitor observations (Stage D) and entries a person recorded ------------------
  for (const d of a?.landscape.direct ?? []) {
    for (const [n, pr] of d.pricing.entries()) {
      const st = staleness("competitor_observation", i.now, pr.observedAt);
      items.push({
        id: `comp:${d.name}:price:${n}`, kind: "competitor_observation", source: `${d.name} pricing`, publisher: hostOf(pr.url) ?? d.name, url: pr.url,
        retrievedAt: pr.observedAt, evidenceDate: pr.observedAt, reliability: pr.url ? 0.7 : 0.4, independenceKey: `comp:${d.name.toLowerCase()}:${canonicalUrl(pr.url) ?? n}`,
        corroboration: 0, duplicateOf: null, claims: [], relatedAssumption: null, confidence: pr.url ? "medium" : "low", verification: "unverified",
        ...st, staleReason: st.reason, summary: pr.statement.slice(0, 300),
      });
    }
  }
  for (const c of i.competitorEntries) {
    const st = staleness("competitor_observation", i.now, c.researchedAt);
    items.push({
      id: `entry:${c.id}`, kind: "competitor_observation", source: `${c.name} (${c.category.replace(/_/g, " ")})`, publisher: hostOf(c.sources[0]) ?? "recorded by a person", url: c.sources[0] ?? null,
      retrievedAt: c.researchedAt, evidenceDate: c.researchedAt, reliability: c.sources.length ? 0.7 : 0.4, independenceKey: `entry:${c.name.toLowerCase()}`,
      corroboration: 0, duplicateOf: null, claims: [], relatedAssumption: null, confidence: c.sources.length ? "medium" : "low", verification: "user_provided",
      ...st, staleReason: st.reason, summary: [c.product, c.positioning].filter(Boolean).join(" — ") || c.name,
    });
  }

  // --- First-hand evidence a person recorded ---------------------------------------------
  const seenInterview = new Map<string, string>();
  for (const v of i.interviews) {
    const key = `${v.accountLabel.trim().toLowerCase()}|${v.interviewDate.slice(0, 10)}|${v.intervieweeRole.trim().toLowerCase()}`;
    const dup = seenInterview.get(key) ?? null;
    if (dup) duplicates.push({ id: `interview:${v.id}`, duplicateOf: dup, reason: "Same account, role and date (recorded twice)" });
    else seenInterview.set(key, `interview:${v.id}`);
    const st = staleness("interview", i.now, v.interviewDate);
    items.push({
      id: `interview:${v.id}`, kind: "interview", source: `Interview: ${v.intervieweeRole}`, publisher: "recorded by a person", url: null,
      retrievedAt: v.createdAt, evidenceDate: v.interviewDate, reliability: 0.8, independenceKey: `account:${v.accountLabel.trim().toLowerCase()}`,
      corroboration: 0, duplicateOf: dup, claims: [], relatedAssumption: null, confidence: "medium", verification: "user_provided",
      ...st, staleReason: st.reason, summary: `${v.problemConfirmed.replace(/_/g, " ")}${v.statements[0] ? ` — “${v.statements[0].slice(0, 200)}”` : ""}`,
    });
  }
  for (const r of i.commercial) {
    const st = staleness("commercial", i.now, r.createdAt);
    const committed = COMMITMENT_KINDS.includes(r.kind);
    items.push({
      id: `commercial:${r.id}`, kind: "commercial", source: r.kind.replace(/_/g, " "), publisher: "recorded by a person", url: r.reference && /^https:\/\//.test(r.reference) ? r.reference : null,
      retrievedAt: r.createdAt, evidenceDate: r.createdAt, reliability: committed ? 0.9 : 0.6, independenceKey: `account:${r.accountLabel.trim().toLowerCase()}`,
      corroboration: 0, duplicateOf: null, claims: [], relatedAssumption: null, confidence: r.verified ? "high" : committed ? "medium" : "low",
      verification: r.verified ? "verified" : "user_provided", ...st, staleReason: st.reason, summary: r.description.slice(0, 300),
    });
  }
  for (const x of i.experiments.filter((e) => e.status === "completed" && e.outcome)) {
    const st = staleness("experiment", i.now, x.completedAt);
    items.push({
      id: `experiment:${x.id}`, kind: "experiment", source: `Experiment: ${x.title}`, publisher: "recorded by a person", url: null,
      retrievedAt: x.completedAt, evidenceDate: x.completedAt, reliability: 0.85, independenceKey: `experiment:${x.id}`,
      corroboration: 0, duplicateOf: null, claims: [], relatedAssumption: null, confidence: "medium", verification: "user_provided",
      ...st, staleReason: st.reason, summary: `${x.outcome}: ${(x.results ?? "").slice(0, 240)}`,
    });
  }

  // --- Claims ------------------------------------------------------------------------------
  const live = (xs: EvidenceItem[]) => xs.filter((x) => !x.duplicateOf);
  const independent = (xs: EvidenceItem[]) => new Set(live(xs).map((x) => x.independenceKey)).size;
  const claims: Claim[] = [];
  const link = (key: string, xs: EvidenceItem[]) => { for (const x of xs) if (!x.claims.includes(key)) x.claims.push(key); return xs.map((x) => x.id); };
  const classify = (xs: EvidenceItem[]): ClaimClass => {
    const l = live(xs);
    if (!l.length) return "unknown";
    if (l.some((x) => x.verification === "official" || x.verification === "verified")) return "verified_fact";
    const n = independent(l);
    if (l.every((x) => x.verification === "user_provided")) return "user_provided";
    return n >= 2 ? "corroborated_fact" : "single_source_claim";
  };
  const add = (key: string, statement: string, xs: EvidenceItem[], o: { cls?: ClaimClass; basis?: string; toStrengthen?: string | null } = {}) => {
    const cls = o.cls ?? classify(xs);
    claims.push({ key, statement, classification: cls, evidenceIds: link(key, xs), independentSources: independent(xs), basis: o.basis ?? basisFor(cls, xs), toStrengthen: o.toStrengthen ?? strengthen(cls) });
  };

  const posts = items.filter((x) => x.kind === "public_post" || x.kind === "public_record");
  const problemPosts = posts.filter((x) => i.publicEvidence.find((e) => e.id === x.id)?.signals.some((s) => s !== "regulatory_complexity" && s !== "enabling_technology"));
  add("problem_discussed", `The problem is discussed in public sources: ${i.problemStatement.split(". ")[0]}.`, problemPosts.length ? problemPosts : posts,
    { basis: "Public discussion shows that people raise the problem; it does not show that customers would pay to solve it." });

  const interviews = items.filter((x) => x.kind === "interview");
  const confirmed = i.interviews.filter((v) => v.problemConfirmed === "confirmed" || v.problemConfirmed === "partially");
  const confirmedItems = interviews.filter((x) => confirmed.some((v) => x.id === `interview:${v.id}`));
  add("problem_confirmed", `Target customers confirm the problem first-hand${i.targetCustomer ? ` (${i.targetCustomer})` : ""}.`, confirmedItems,
    { cls: confirmedItems.length ? "user_provided" : "hypothesis", basis: confirmedItems.length ? `${independent(confirmedItems)} account(s) confirmed it in interviews a person recorded; ${i.interviews.length - confirmed.length} did not.` : "No interview has been recorded: the problem is a hypothesis until customers confirm it.", toStrengthen: confirmedItems.length ? "More independent accounts, and evidence beyond words (spend, commitments)." : "Run the interview programme (needs approval to contact people)." });

  const stats = items.filter((x) => x.kind === "published_statistic");
  const pc = a?.market.potentialCustomers;
  add("industry_size", a?.market.industrySize.establishments.value != null ? `${a.market.industrySize.establishments.value.toLocaleString("en-US")} establishments in the mapped industry.` : "The size of the target industry.",
    a?.market.industrySize.establishments.value != null ? stats.filter((x) => x.source.toLowerCase().includes("county business patterns")) : []);
  add("serviceable_customers", pc?.value != null ? `${pc.value.toLocaleString("en-US")} establishments are potential customers.` : "The number of potential customers.",
    pc?.value != null ? stats.filter((x) => x.source.toLowerCase().includes("county business patterns")) : [],
    pc?.value != null ? { cls: "reasonable_assumption", basis: `The count is published (Census), but which industry and size range the customers belong to is an assumption: ${a!.market.targetIndustry.reason}`, toStrengthen: "Confirm the segment and company size in interviews." } : {});
  if (a?.market.growth.establishmentsPct.value != null) add("industry_growth", `Establishments changed ${a.market.growth.establishmentsPct.value}% (${a.market.growth.period ?? "between vintages"}).`, stats.filter((x) => x.source.toLowerCase().includes("county business patterns")));
  if (a?.market.regulations.value) add("regulatory_activity", `${a.market.regulations.value.documents ?? "Some"} Federal Register documents mention the topic since ${a.market.regulations.value.since}.`, stats.filter((x) => x.source.toLowerCase().includes("federal register")));

  const spendInterviews = interviews.filter((x) => i.interviews.some((v) => x.id === `interview:${v.id}` && (v.existingSpendUsdPerYear ?? 0) > 0));
  const priceItems = items.filter((x) => x.kind === "competitor_observation" && /\$\s?\d/.test(x.summary));
  add("current_spend", "Customers already spend money on this problem.", [...spendInterviews, ...priceItems],
    spendInterviews.length ? { cls: "user_provided", basis: `${independent(spendInterviews)} account(s) reported current spend in interviews.${priceItems.length ? ` ${priceItems.length} competitor price observation(s) show what alternatives charge.` : ""}` }
      : priceItems.length ? { cls: priceItems.length > 1 && independent(priceItems) > 1 ? "corroborated_fact" : "single_source_claim", basis: "Competitors publish prices, which shows that someone pays; it does not show what these customers pay." } : {});

  const acv = a?.sizing.acv;
  add("price_point", acv?.valueUsd != null ? `A contract value of about $${Math.round(acv.valueUsd).toLocaleString("en-US")} a year.` : "The price customers would pay.", priceItems,
    acv?.valueUsd == null ? {} : acv.source === "person_assumption" ? { cls: "reasonable_assumption", basis: "Entered by a person as an assumption; no observed price backs it." } : acv.source === "wtp_statement" ? { cls: "single_source_claim", basis: "From a price mentioned in public text, not a sale." } : {});

  const budgetYes = interviews.filter((x) => i.interviews.some((v) => x.id === `interview:${v.id}` && v.budget === "has_budget"));
  add("budget_available", "Buyers have budget for a solution.", budgetYes, { cls: budgetYes.length ? "user_provided" : "unknown" });

  const commercialItems = items.filter((x) => x.kind === "commercial");
  const top = [...i.commercial].sort((p, q) => commercialRank(q.kind) - commercialRank(p.kind))[0];
  const publicWtp = a?.demand.willingnessToPay.statements ?? 0;
  add("willingness_to_pay", top ? `Strongest commercial evidence: ${top.kind.replace(/_/g, " ")}.` : "Customers would pay for a solution.", commercialItems,
    top ? { cls: commercialItems.some((x) => x.verification === "verified") && COMMITMENT_KINDS.includes(top.kind) ? "verified_fact" : "user_provided", basis: `${i.commercial.length} commercial record(s) from ${independent(commercialItems)} account(s); stated interest is never counted as a purchase.` }
      : { cls: "hypothesis", basis: publicWtp ? `${publicWtp} public statement(s) mention paying; statements are not purchases.` : "No evidence of willingness to pay." });

  const compItems = items.filter((x) => x.kind === "competitor_observation");
  const named = (a?.landscape.direct.length ?? 0) + i.competitorEntries.length;
  add("incumbents", named ? `${named} competitor(s) or alternative(s) identified.` : "Who already solves the problem.", compItems,
    named && !compItems.length ? { cls: "single_source_claim", basis: "Named in the sources without a researched profile." } : named ? {} : { cls: "unknown", basis: "No competitor researched yet. Few visible competitors does not mean an open market." });

  const expItems = items.filter((x) => x.kind === "experiment");
  if (expItems.length) add("experiment_results", `${expItems.length} completed experiment(s).`, expItems, { cls: "user_provided" });

  for (const [n, h] of i.keyAssumptions.slice(0, 6).entries()) {
    const ev = posts.filter((x) => normalizeText(x.summary).includes(normalizeText(h).split(" ").slice(0, 3).join(" ")));
    add(`assumption_${n + 1}`, h, ev, { cls: "hypothesis", basis: "Stated by the deterministic analysis as an assumption; untested." });
  }
  for (const h of i.hypotheses) add(h.key, h.text, [], { cls: "hypothesis", basis: "Generated hypothesis; untested." });
  if (a?.sizing.somScenarios) add("revenue_scenarios", "Obtainable revenue scenarios.", [], { cls: "reasonable_assumption", basis: a.sizing.somScenarios.basis });

  // Corroboration count per item: other independent sources backing the same claim(s).
  for (const x of items) {
    const keys = new Set(claims.filter((c) => c.evidenceIds.includes(x.id)).flatMap((c) => c.evidenceIds).map((id) => items.find((y) => y.id === id)).filter((y): y is EvidenceItem => Boolean(y && !y.duplicateOf)).map((y) => y.independenceKey));
    keys.delete(x.independenceKey);
    x.corroboration = keys.size;
    if (x.claims.some((k) => k.startsWith("assumption_"))) x.relatedAssumption = claims.find((c) => x.claims.includes(c.key) && c.key.startsWith("assumption_"))?.statement ?? null;
  }

  const conflicts = detectConflicts(i, items);
  const unsupported = unsupportedClaims(i, claims);
  const counts = Object.fromEntries(CLAIM_CLASSES.map((k) => [k, claims.filter((c) => c.classification === k).length])) as Record<ClaimClass, number>;
  const firstHand = i.interviews.length > 0 || i.commercial.length > 0 || expItems.length > 0;
  return {
    generatedAt: i.now, items, claims, duplicates, conflicts,
    stale: items.filter((x) => x.stale).map((x) => ({ id: x.id, reason: x.staleReason ?? "stale" })),
    unsupported, counts, independentPublicSources: independent(posts), firstHandEvidence: firstHand,
    note: firstHand ? "First-hand evidence exists; each record is labelled as recorded by a person." : "Only public and published sources so far: nothing here validates the business. Validation needs first-hand evidence.",
  };
}

function basisFor(cls: ClaimClass, xs: EvidenceItem[]): string {
  const l = xs.filter((x) => !x.duplicateOf);
  const n = new Set(l.map((x) => x.independenceKey)).size;
  switch (cls) {
    case "verified_fact": return `Official or verified source: ${[...new Set(l.filter((x) => x.verification === "official" || x.verification === "verified").map((x) => x.publisher))].join("; ")}.`;
    case "corroborated_fact": return `${n} independent sources (${l.length} items after removing ${xs.length - l.length} duplicate(s)).`;
    case "single_source_claim": return `One independent source${l.length > 1 ? ` (${l.length} items from it)` : ""}.`;
    case "user_provided": return "Recorded by a person.";
    case "unknown": return "No evidence.";
    default: return "";
  }
}

function strengthen(cls: ClaimClass): string | null {
  return ({
    verified_fact: null, corroborated_fact: "Verification by a person against the original source.", single_source_claim: "A second, independent source.",
    user_provided: "Corroboration by more accounts, or evidence beyond statements.", reasonable_assumption: "Test it (interview, experiment) or replace it with an observation.",
    hypothesis: "An experiment or interviews designed to refute it.", unknown: "Any evidence at all.",
  } as Record<ClaimClass, string | null>)[cls];
}

export function detectConflicts(i: RegisterInputs, items: EvidenceItem[]): EvidenceConflict[] {
  const out: EvidenceConflict[] = [];
  const ids = (pred: (v: InterviewRecord) => boolean) => i.interviews.filter(pred).map((v) => `interview:${v.id}`);
  const yes = i.interviews.filter((v) => v.problemConfirmed === "confirmed" || v.problemConfirmed === "partially");
  const no = i.interviews.filter((v) => v.problemConfirmed === "not_confirmed");
  if (yes.length && no.length) {
    out.push({ key: "problem_confirmation", topic: "Do customers have the problem?", positions: [`${yes.length} interview(s) confirm it`, `${no.length} do not`],
      evidenceIds: [...ids((v) => yes.includes(v)), ...ids((v) => no.includes(v))], blocking: no.length / (yes.length + no.length) >= 1 / 3 });
  }
  const stated = i.commercial.filter((r) => commercialRank(r.kind) >= commercialRank("stated_wtp"));
  const noBudget = i.interviews.filter((v) => v.budget === "no_budget");
  if (stated.length && noBudget.length > stated.length) {
    out.push({ key: "budget_vs_wtp", topic: "Is there money to pay?", positions: [`${stated.length} record(s) of stated or committed willingness to pay`, `${noBudget.length} interview(s) report no budget`],
      evidenceIds: [...stated.map((r) => `commercial:${r.id}`), ...ids((v) => v.budget === "no_budget")], blocking: false });
  }
  const spend = i.interviews.map((v) => v.existingSpendUsdPerYear).filter((n): n is number => n != null && n > 0);
  const acv = i.assessment?.sizing.acv.valueUsd ?? null;
  if (acv != null && spend.length >= 2) {
    const median = [...spend].sort((p, q) => p - q)[Math.floor(spend.length / 2)];
    if (acv > median * 5 || acv < median / 5) out.push({ key: "price_vs_spend", topic: "Does the assumed price match what customers spend?", positions: [`Assessment contract value $${Math.round(acv)}/yr (${i.assessment!.sizing.acv.source?.replace(/_/g, " ")})`, `Median reported current spend $${Math.round(median)}/yr`], evidenceIds: ids((v) => (v.existingSpendUsdPerYear ?? 0) > 0), blocking: false });
  }
  const byType = new Map<string, ExperimentRecord[]>();
  for (const x of i.experiments.filter((e) => e.status === "completed")) byType.set(x.type, [...(byType.get(x.type) ?? []), x]);
  for (const [t, xs] of byType) {
    if (xs.some((x) => x.outcome === "supported") && xs.some((x) => x.outcome === "refuted")) {
      out.push({ key: `experiments_${t}`, topic: `Experiments of type ${t.replace(/_/g, " ")} disagree`, positions: xs.map((x) => `${x.title}: ${x.outcome}`), evidenceIds: xs.map((x) => `experiment:${x.id}`), blocking: true });
    }
  }
  const prices = items.filter((x) => x.kind === "competitor_observation").map((x) => Number(x.summary.match(/\$\s?([\d,]+)/)?.[1]?.replace(/,/g, "") ?? NaN)).filter((n) => Number.isFinite(n) && n > 0);
  if (prices.length >= 2 && Math.max(...prices) / Math.min(...prices) >= 20) {
    out.push({ key: "competitor_prices", topic: "Competitor prices differ by 20× or more", positions: [`low $${Math.min(...prices)}`, `high $${Math.max(...prices)}`], evidenceIds: items.filter((x) => x.kind === "competitor_observation").map((x) => x.id), blocking: false });
  }
  return out;
}

/** Statements made with confidence but backed by nothing, and hypotheses used as if they were facts. */
export function unsupportedClaims(i: RegisterInputs, claims: Claim[]): EvidenceReview["unsupported"] {
  const out: EvidenceReview["unsupported"] = [];
  for (const q of i.assessment?.questions ?? []) {
    if (q.answer && q.sources.length === 0 && (q.confidence === "medium" || q.confidence === "high") && !/assum|heuristic|hypothes|untested|plan|rule of thumb/i.test(`${q.basis} ${q.answer}`)) {
      out.push({ key: `question:${q.key}`, statement: `${q.question} ${q.answer.slice(0, 160)}`, reason: `Answered with ${q.confidence} confidence but cites no source.` });
    }
  }
  for (const c of claims) {
    if ((c.classification === "hypothesis" || c.classification === "unknown") && /^(problem_confirmed|willingness_to_pay|budget_available)$/.test(c.key)) {
      out.push({ key: c.key, statement: c.statement, reason: "Needed for a pilot decision, but there is no first-hand evidence yet." });
    }
  }
  return out;
}
