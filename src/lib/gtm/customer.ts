/**
 * Customer Intelligence Engine (pure, deterministic).
 *
 * Defines the ICP, segments, personas, buying stakeholders, pains, purchase
 * triggers, willingness-to-pay hypotheses, objections and alternatives.
 * Requirements differ by business model: a marketplace needs both sides, a
 * B2B product needs its buying committee, a micro-SaaS one buyer.
 *
 * Drafts are built only from what is recorded (opportunity fields, evidence,
 * competitors). Anything not supported by a sourced record is labelled an
 * assumption or a hypothesis.
 */
import type { BusinessModel } from "@/lib/intelligence/business-models";
import { normalizeBasis, summarizeBasis, type Basis, type BasisSummary, type Sourced } from "./basis";

export const STAKEHOLDER_KINDS = [
  { value: "decision_maker", label: "Decision-maker" },
  { value: "economic_buyer", label: "Economic buyer (owns the budget)" },
  { value: "champion", label: "Champion" },
  { value: "end_user", label: "End user" },
  { value: "influencer", label: "Influencer / evaluator" },
  { value: "blocker", label: "Potential blocker (IT, legal, procurement)" },
  { value: "gatekeeper", label: "Gatekeeper" },
] as const;
export type StakeholderKind = (typeof STAKEHOLDER_KINDS)[number]["value"];

export const ALTERNATIVE_KINDS = [
  { value: "direct_competitor", label: "Direct competitor" },
  { value: "indirect_competitor", label: "Indirect competitor" },
  { value: "diy", label: "Do it themselves / spreadsheet" },
  { value: "agency_or_freelancer", label: "Agency or freelancer" },
  { value: "do_nothing", label: "Do nothing / live with it" },
  { value: "other", label: "Other" },
] as const;
export type AlternativeKind = (typeof ALTERNATIVE_KINDS)[number]["value"];

/** Marketplaces have two sides; every other model has one ("customer"). */
export type Side = "customer" | "demand" | "supply";

export interface Finding extends Sourced {
  text: string;
  detail?: string | null;
}
export interface Segment extends Sourced {
  name: string;
  description?: string | null;
  side?: Side;
  /** 1–5 each; null = not assessed. */
  painSeverity?: number | null;
  reachability?: number | null;
  willingnessToPay?: number | null;
}
export interface Persona extends Sourced {
  name: string;
  role: string;
  goals?: string | null;
  pains?: string | null;
  side?: Side;
}
export interface Stakeholder extends Sourced {
  role: string;
  kind: StakeholderKind;
  concerns?: string | null;
}
export interface WtpHypothesis extends Sourced {
  segment: string;
  statement: string;
  priceLowUsd?: number | null;
  priceHighUsd?: number | null;
  /** e.g. "per month", "per project", "per transaction". */
  unit?: string | null;
}
export interface Objection extends Sourced {
  objection: string;
  response?: string | null;
}
export interface Alternative extends Sourced {
  name: string;
  kind: AlternativeKind;
  weakness?: string | null;
}
export interface CustomerProfile {
  icp: (Sourced & { description: string; mustHave: string[]; disqualifiers: string[] }) | null;
  segments: Segment[];
  personas: Persona[];
  stakeholders: Stakeholder[];
  pains: Finding[];
  triggers: Finding[];
  wtp: WtpHypothesis[];
  objections: Objection[];
  alternatives: Alternative[];
}

export const EMPTY_PROFILE: CustomerProfile = {
  icp: null, segments: [], personas: [], stakeholders: [], pains: [], triggers: [], wtp: [], objections: [], alternatives: [],
};

export const CUSTOMER_SECTIONS = [
  { key: "icp", label: "Ideal customer profile" },
  { key: "segments", label: "Customer segments" },
  { key: "personas", label: "Buyer personas" },
  { key: "stakeholders", label: "Decision-makers & purchasing stakeholders" },
  { key: "pains", label: "Pain points" },
  { key: "triggers", label: "Purchasing triggers" },
  { key: "wtp", label: "Willingness-to-pay hypotheses" },
  { key: "objections", label: "Objections" },
  { key: "alternatives", label: "Alternatives & substitutes" },
] as const;
export type CustomerSectionKey = (typeof CUSTOMER_SECTIONS)[number]["key"];

// ---------------------------------------------------------------------------
// Business-model requirements
// ---------------------------------------------------------------------------
export interface ProfileRequirements {
  /** Sides that need at least one segment and persona. */
  sides: Side[];
  /** Stakeholder kinds that must be identified. */
  stakeholders: StakeholderKind[];
  /** Why this shape, shown in the UI. */
  note: string;
}

const B2B: ProfileRequirements = {
  sides: ["customer"], stakeholders: ["decision_maker", "economic_buyer", "end_user"],
  note: "Businesses buy as a committee: name who decides, who pays and who uses it.",
};

export const PROFILE_REQUIREMENTS: Record<BusinessModel, ProfileRequirements> = {
  micro_saas: { sides: ["customer"], stakeholders: ["decision_maker"], note: "Usually one buyer who is also the user: one sharp persona matters more than a committee." },
  b2b_saas: B2B,
  workflow_automation: { ...B2B, note: "The workflow owner, the budget owner and the people doing the work today often differ." },
  vertical_software: { sides: ["customer"], stakeholders: ["decision_maker", "economic_buyer", "end_user", "blocker"], note: "Industry buyers often have compliance or IT gatekeepers; name them early." },
  ai_enabled_service: { sides: ["customer"], stakeholders: ["decision_maker", "economic_buyer"], note: "Outcomes are bought by whoever owns the result and the budget." },
  service_business: { sides: ["customer"], stakeholders: ["decision_maker"], note: "Services are bought on trust: the decision-maker and their triggers matter most." },
  marketplace: { sides: ["demand", "supply"], stakeholders: [], note: "Two customers: define both the demand side (buyers) and the supply side (sellers/providers)." },
  other: { sides: ["customer"], stakeholders: ["decision_maker"], note: "Define at least the buyer and what triggers the purchase." },
};

// ---------------------------------------------------------------------------
// Segment prioritisation
// ---------------------------------------------------------------------------
export interface SegmentScore {
  name: string;
  side: Side;
  /** Mean of the assessed 1–5 factors; null when fewer than two are assessed. */
  score: number | null;
  assessed: number;
  missing: ("painSeverity" | "reachability" | "willingnessToPay")[];
  basis: Basis;
}

const SEGMENT_FACTORS = ["painSeverity", "reachability", "willingnessToPay"] as const;

export function scoreSegment(s: Segment): SegmentScore {
  const values = SEGMENT_FACTORS.map((k) => [k, s[k]] as const);
  const present = values.filter(([, v]) => typeof v === "number" && v >= 1 && v <= 5) as [typeof SEGMENT_FACTORS[number], number][];
  const missing = values.filter(([, v]) => !(typeof v === "number" && v >= 1 && v <= 5)).map(([k]) => k);
  return {
    name: s.name,
    side: s.side ?? "customer",
    score: present.length >= 2 ? Math.round((present.reduce((a, [, v]) => a + v, 0) / present.length) * 10) / 10 : null,
    assessed: present.length,
    missing,
    basis: normalizeBasis(s).basis,
  };
}

/** Segments ranked by score (unscored last, original order kept among ties). */
export function prioritizeSegments(segments: readonly Segment[]): SegmentScore[] {
  return segments
    .map((s, i) => ({ s: scoreSegment(s), i }))
    .sort((a, b) => (b.s.score ?? -1) - (a.s.score ?? -1) || a.i - b.i)
    .map((x) => x.s);
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
export interface ProfileGap {
  section: CustomerSectionKey;
  message: string;
}
export interface ProfileReview {
  gaps: ProfileGap[];
  warnings: string[];
  /** Completed required sections / required sections, 0..1. */
  completeness: number;
  basis: BasisSummary;
  segmentRanking: SegmentScore[];
  requirements: ProfileRequirements;
}

function sideLabel(side: Side) {
  return side === "demand" ? "demand side (buyers)" : side === "supply" ? "supply side (sellers/providers)" : "customer";
}

export function allFindings(p: CustomerProfile): Sourced[] {
  return [
    ...(p.icp ? [p.icp] : []), ...p.segments, ...p.personas, ...p.stakeholders, ...p.pains, ...p.triggers, ...p.wtp, ...p.objections, ...p.alternatives,
  ];
}

export function reviewCustomerProfile(p: CustomerProfile, model: BusinessModel | null): ProfileReview {
  const req = PROFILE_REQUIREMENTS[model ?? "other"];
  const gaps: ProfileGap[] = [];
  const warnings: string[] = [];
  let checks = 0;
  let passed = 0;
  const check = (ok: boolean, gap: ProfileGap) => {
    checks++;
    if (ok) passed++;
    else gaps.push(gap);
  };

  check(!!p.icp && p.icp.description.trim().length >= 10, { section: "icp", message: "Describe the ideal customer profile." });
  for (const side of req.sides) {
    const sideOf = (x: { side?: Side }) => (x.side ?? "customer") === side;
    check(p.segments.some(sideOf), { section: "segments", message: `Define at least one segment for the ${sideLabel(side)}.` });
    check(p.personas.some(sideOf), { section: "personas", message: `Define a buyer persona for the ${sideLabel(side)}.` });
  }
  for (const kind of req.stakeholders) {
    check(p.stakeholders.some((s) => s.kind === kind), { section: "stakeholders", message: `Identify the ${kind.replace(/_/g, " ")}.` });
  }
  check(p.pains.length > 0, { section: "pains", message: "List the customer's pain points." });
  check(p.triggers.length > 0, { section: "triggers", message: "List what triggers a purchase (the moment they start looking)." });
  check(p.wtp.length > 0, { section: "wtp", message: "State at least one willingness-to-pay hypothesis to test." });
  check(p.objections.length > 0, { section: "objections", message: "List the objections you expect." });
  check(p.alternatives.length > 0, { section: "alternatives", message: "List what customers use today, including doing nothing." });

  if (!p.alternatives.some((a) => a.kind === "do_nothing" || a.kind === "diy")) {
    warnings.push("No 'do nothing' or do-it-yourself alternative listed: it is usually the strongest competitor.");
  }
  for (const w of p.wtp) {
    if (w.priceLowUsd != null && w.priceHighUsd != null && w.priceLowUsd > w.priceHighUsd) warnings.push(`Price range for "${w.segment}" is reversed.`);
    if (w.priceLowUsd == null && w.priceHighUsd == null) warnings.push(`"${w.segment}" has no price range to test.`);
  }
  if (model === "marketplace" && p.segments.length && p.segments.every((s) => (s.side ?? "customer") === "customer")) {
    warnings.push("Segments are not assigned to a side: mark each as demand or supply.");
  }
  const downgraded = allFindings(p).filter((f) => normalizeBasis(f).downgraded).length;
  if (downgraded) warnings.push(`${downgraded} item(s) marked research-backed have no source and are treated as assumptions.`);
  const basis = summarizeBasis(allFindings(p));
  if (basis.total && basis.researchBacked === 0) warnings.push("Nothing in this profile is research-backed yet: every item is an assumption or hypothesis.");

  return { gaps, warnings, completeness: checks ? passed / checks : 0, basis, segmentRanking: prioritizeSegments(p.segments), requirements: req };
}

// ---------------------------------------------------------------------------
// Deterministic draft (ICP generation)
// ---------------------------------------------------------------------------
export interface CustomerDraftInput {
  businessModel: BusinessModel | null;
  targetCustomer: string | null;
  customerSegments: string | null;
  problemStatement: string | null;
  evidence: { id: string; category: string; status: string; sourceUrl: string | null; title: string }[];
  competitors: { name: string; type: string; weaknesses: string | null; website: string | null }[];
}

const PAIN_CATEGORIES = new Set(["customer_complaint", "customer_review", "community_discussion", "customer_interview"]);

const TRIGGERS: Record<"b2b" | "smb" | "service" | "marketplace", string[]> = {
  b2b: ["A new budget cycle or headcount freeze forces efficiency", "A costly error or audit finding in the current process", "A new leader who owns the workflow"],
  smb: ["The owner hits a capacity limit (cannot take more work)", "A painful incident with the current tool or workaround", "Seasonal peak approaching"],
  service: ["A deadline or event the customer cannot meet alone", "The person who used to do this leaves", "A failed attempt to do it in-house"],
  marketplace: ["Demand side: an urgent need the usual channel cannot fill", "Supply side: idle capacity or a slow season"],
};

const OBJECTIONS: Record<"b2b" | "smb" | "service" | "marketplace", { objection: string; response: string }[]> = {
  b2b: [
    { objection: "We already have a tool / process for this", response: "Quantify the cost of the current workaround and offer a side-by-side pilot." },
    { objection: "Security, compliance or IT approval", response: "Prepare a security overview and data-handling answers before the first call." },
    { objection: "Not a priority this quarter", response: "Tie the value to a metric the buyer is measured on now." },
  ],
  smb: [
    { objection: "Too expensive for a business our size", response: "Show payback in weeks with the customer's own numbers; offer a monthly plan." },
    { objection: "No time to switch", response: "Offer done-for-you setup or migration." },
  ],
  service: [
    { objection: "How do I know the quality will be good?", response: "Case studies, a small paid first project, or a guarantee." },
    { objection: "We could hire someone instead", response: "Compare the fully loaded cost and time to hire." },
  ],
  marketplace: [
    { objection: "Demand side: not enough choice yet", response: "Seed supply in one narrow niche or location before opening demand." },
    { objection: "Supply side: fees are too high", response: "Show the value of demand delivered; start with low or deferred fees." },
  ],
};

function audienceKind(model: BusinessModel | null): "b2b" | "smb" | "service" | "marketplace" {
  if (model === "marketplace") return "marketplace";
  if (model === "service_business" || model === "ai_enabled_service") return "service";
  if (model === "micro_saas") return "smb";
  return "b2b";
}

const STAKEHOLDER_ROLES: Record<StakeholderKind, string> = {
  decision_maker: "Person who owns the problem and signs off",
  economic_buyer: "Person who controls the budget line",
  end_user: "People who do the work every day",
  champion: "Internal advocate who feels the pain most",
  influencer: "Evaluator who compares options",
  blocker: "IT, security, legal or procurement reviewer",
  gatekeeper: "Assistant or office manager who filters vendors",
};

function splitList(text: string | null): string[] {
  return (text ?? "").split(/\r?\n|;|,(?![^(]*\))/).map((s) => s.replace(/^[-*•\s]+/, "").trim()).filter((s) => s.length >= 3).slice(0, 8);
}

/**
 * Drafts a customer profile from recorded fields. Nothing is invented as fact:
 * pains are research-backed only when sourced customer evidence exists;
 * stakeholders, triggers and objections are generic hypotheses by business
 * model, phrased as things to confirm. Prices are never filled in.
 */
export function draftCustomerProfile(input: CustomerDraftInput): CustomerProfile {
  const kind = audienceKind(input.businessModel);
  const req = PROFILE_REQUIREMENTS[input.businessModel ?? "other"];
  const painSources = input.evidence
    .filter((e) => PAIN_CATEGORIES.has(e.category) && e.sourceUrl && (e.status === "verified_fact" || e.status === "unverified_claim"))
    .map((e) => e.id);

  const target = input.targetCustomer?.trim() || null;
  const segmentNames = splitList(input.customerSegments);
  const segments: Segment[] = (segmentNames.length ? segmentNames : target ? [target] : []).map((name) => ({
    name: name.slice(0, 160), side: req.sides.length === 1 ? req.sides[0] : undefined, basis: "assumption",
    painSeverity: null, reachability: null, willingnessToPay: null,
  }));

  return {
    icp: target ? { description: target, mustHave: [], disqualifiers: [], basis: "assumption", sources: [] } : null,
    segments,
    personas: [],
    stakeholders: req.stakeholders.map((k) => ({ role: STAKEHOLDER_ROLES[k], kind: k, basis: "hypothesis" as const, concerns: null })),
    pains: input.problemStatement?.trim()
      ? [{ text: input.problemStatement.trim().slice(0, 1000), basis: painSources.length ? "research_backed" : "assumption", sources: painSources }]
      : [],
    triggers: TRIGGERS[kind].map((text) => ({ text, basis: "hypothesis" as const })),
    wtp: [],
    objections: OBJECTIONS[kind].map((o) => ({ ...o, basis: "hypothesis" as const })),
    alternatives: [
      ...input.competitors.slice(0, 10).map((c) => ({
        name: c.name, kind: (c.type === "direct" ? "direct_competitor" : c.type === "status_quo" ? "do_nothing" : "indirect_competitor") as AlternativeKind,
        weakness: c.weaknesses, basis: "assumption" as const, sources: c.website ? [c.website] : [],
      })),
      { name: "Keep the current workaround", kind: "do_nothing", weakness: null, basis: "hypothesis" },
    ],
  };
}

/** Fills only empty sections of an existing profile with the draft; human content is never overwritten. */
export function mergeDraft(existing: CustomerProfile, draft: CustomerProfile): { profile: CustomerProfile; filled: CustomerSectionKey[] } {
  const filled: CustomerSectionKey[] = [];
  const out: CustomerProfile = { ...existing };
  if (!existing.icp && draft.icp) {
    out.icp = draft.icp;
    filled.push("icp");
  }
  for (const key of ["segments", "personas", "stakeholders", "pains", "triggers", "wtp", "objections", "alternatives"] as const) {
    if (existing[key].length === 0 && draft[key].length > 0) {
      (out as unknown as Record<string, unknown>)[key] = draft[key];
      filled.push(key);
    }
  }
  return { profile: out, filled };
}
