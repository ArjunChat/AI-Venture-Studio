/**
 * GTM Strategy Engine (pure, deterministic).
 *
 * One structure — ten core sections — but a different playbook per business
 * model: the motion, required extra sections (a marketplace's liquidity plan,
 * a service's capacity plan, a B2B sales process), pricing approaches, launch
 * shape, retention and expansion levers. Drafts are assembled from recorded
 * fields and are labelled assumptions or hypotheses.
 */
import type { BusinessModel } from "@/lib/intelligence/business-models";
import { normalizeBasis, summarizeBasis, type Basis, type BasisSummary, type Sourced } from "./basis";
import { channelFit, channelLabel, suggestedChannels, type Channel } from "./channels";
import type { CustomerProfile } from "./customer";

export const CORE_SECTIONS = [
  { key: "positioning", label: "Market positioning", prompt: "For [target] who [need], [product] is a [category] that [key benefit]. Unlike [main alternative], it [differentiator]." },
  { key: "value_proposition", label: "Value proposition", prompt: "The outcome the customer gets, in their words, and what it is worth to them." },
  { key: "differentiation", label: "Differentiation", prompt: "Why this beats the alternatives the customer already uses, including doing nothing." },
  { key: "target_audience", label: "Target audience", prompt: "The first segment to win, and why it comes first." },
  { key: "messaging_pillars", label: "Messaging pillars", prompt: "2–5 themes, one per line, each tied to a pain and a proof point." },
  { key: "pricing_strategy", label: "Pricing strategy", prompt: "Price metric, packaging, entry offer and what you will test." },
  { key: "launch_strategy", label: "Launch strategy", prompt: "How the first customers are won, in what order, by when." },
  { key: "acquisition_channels", label: "Acquisition channels", prompt: "The 1–3 channels to test first and why (see channel assessments)." },
  { key: "retention_strategy", label: "Retention strategy", prompt: "What keeps customers: onboarding, habit, outcomes, support." },
  { key: "expansion_opportunities", label: "Expansion opportunities", prompt: "Upsell, cross-sell, new segments or geographies after the first segment is won." },
] as const;
export type CoreSectionKey = (typeof CORE_SECTIONS)[number]["key"];

export const EXTRA_SECTIONS = {
  liquidity_strategy: { label: "Liquidity strategy", prompt: "How both sides reach enough density in one niche or location before expanding." },
  supply_acquisition: { label: "Supply acquisition", prompt: "How the first sellers/providers are recruited and kept active." },
  sales_process: { label: "Sales process", prompt: "Stages from first contact to signed deal, who is involved, typical cycle length." },
  capacity_plan: { label: "Delivery capacity plan", prompt: "How many clients the team can serve and how capacity grows." },
  activation: { label: "Activation", prompt: "The first moment of value in the product and how fast users reach it." },
  partner_program: { label: "Partner program", prompt: "Which partners resell or recommend, and on what terms (draft for review)." },
} as const;
export type ExtraSectionKey = keyof typeof EXTRA_SECTIONS;
export type SectionKey = CoreSectionKey | ExtraSectionKey;

export const PRICING_APPROACHES = [
  { value: "flat_subscription", label: "Flat subscription" },
  { value: "tiered_subscription", label: "Tiered plans" },
  { value: "per_seat", label: "Per seat" },
  { value: "usage_based", label: "Usage-based" },
  { value: "freemium", label: "Freemium + paid upgrade" },
  { value: "one_time", label: "One-time price" },
  { value: "retainer", label: "Monthly retainer" },
  { value: "project_fee", label: "Fixed project fee" },
  { value: "outcome_based", label: "Outcome / performance-based" },
  { value: "take_rate", label: "Take rate on transactions" },
  { value: "listing_fee", label: "Listing / subscription fee for sellers" },
] as const;
export type PricingApproach = (typeof PRICING_APPROACHES)[number]["value"];

export interface Playbook {
  motion: string;
  summary: string;
  extraSections: ExtraSectionKey[];
  pricingApproaches: PricingApproach[];
  launch: string[];
  retention: string[];
  expansion: string[];
  funnel: FunnelKind;
}

export const PLAYBOOKS: Record<BusinessModel, Playbook> = {
  micro_saas: {
    motion: "Product-led, founder-marketed", summary: "Self-serve product, low price, distribution through search, communities and marketplaces.",
    extraSections: ["activation"], pricingApproaches: ["flat_subscription", "tiered_subscription", "freemium"],
    launch: ["Pre-launch waitlist from the communities where the problem is discussed", "Launch to the waitlist with a founding-customer price", "List in relevant app marketplaces and directories"],
    retention: ["Fast time-to-value onboarding", "Usage nudges by email", "Annual plan discount"], expansion: ["Higher tiers by usage or features", "Adjacent niche with the same workflow"], funnel: "product_led",
  },
  b2b_saas: {
    motion: "Sales-assisted or product-led B2B", summary: "Prove value with design partners, then a repeatable sales or self-serve motion.",
    extraSections: ["sales_process"], pricingApproaches: ["tiered_subscription", "per_seat", "usage_based"],
    launch: ["5–10 design partners under a pilot agreement reviewed by a person", "Case studies from the design partners", "Founder-led sales to the first segment"],
    retention: ["Onboarding and success check-ins", "Integrations that embed the product in the workflow", "Business reviews showing value delivered"], expansion: ["Seat expansion within accounts", "Additional modules", "Adjacent departments"], funnel: "sales_led",
  },
  workflow_automation: {
    motion: "Workflow replacement", summary: "Sell the hours or errors removed from a specific workflow; implementation partners help scale.",
    extraSections: ["sales_process", "partner_program"], pricingApproaches: ["usage_based", "tiered_subscription", "outcome_based"],
    launch: ["Automate the workflow by hand for the first customers (concierge)", "Productise the repeated steps", "Recruit implementation partners"],
    retention: ["Measured time saved reported to the buyer", "Expand to adjacent workflows"], expansion: ["More workflows per customer", "Volume-based upgrades"], funnel: "sales_led",
  },
  vertical_software: {
    motion: "Industry-specialist sales", summary: "Win credibility in one industry through associations, events, partners and references.",
    extraSections: ["sales_process", "partner_program"], pricingApproaches: ["tiered_subscription", "per_seat", "flat_subscription"],
    launch: ["Reference customers in one sub-segment", "Industry association, event or publication presence", "Partnerships with complementary vendors"],
    retention: ["Becoming the system of record", "Compliance and reporting features", "Industry community"], expansion: ["Payments or add-on services", "Neighbouring sub-segments"], funnel: "sales_led",
  },
  ai_enabled_service: {
    motion: "Outcome-led service", summary: "Sell an outcome; AI lowers delivery cost. Referrals and case studies drive growth.",
    extraSections: ["capacity_plan"], pricingApproaches: ["retainer", "project_fee", "outcome_based"],
    launch: ["Paid pilot projects with a clear outcome", "Case studies with measured results", "Referral program for happy clients"],
    retention: ["Monthly outcome reporting", "Retainers instead of projects"], expansion: ["Additional service lines", "Productised packages"], funnel: "service",
  },
  service_business: {
    motion: "Relationship and referral-led", summary: "Trust-based selling; growth limited by delivery capacity.",
    extraSections: ["capacity_plan"], pricingApproaches: ["retainer", "project_fee", "outcome_based"],
    launch: ["Warm network and referrals", "One sharp niche offer", "Partnerships with adjacent service providers"],
    retention: ["Quality and responsiveness", "Retainers", "Regular reviews"], expansion: ["Upsell adjacent services", "Raise prices with demand"], funnel: "service",
  },
  marketplace: {
    motion: "Two-sided, liquidity-first", summary: "Seed supply in one niche or location, then bring demand; take rate once value is proven.",
    extraSections: ["liquidity_strategy", "supply_acquisition"], pricingApproaches: ["take_rate", "listing_fee", "freemium"],
    launch: ["Recruit a constrained set of supply by hand", "Bring demand from one channel into that niche", "Expand only after repeat transactions"],
    retention: ["Repeat-transaction incentives", "Reviews and trust", "Tools for suppliers"], expansion: ["New categories or locations", "Services for suppliers (payments, software)"], funnel: "marketplace",
  },
  other: {
    motion: "To be defined", summary: "Choose the motion that matches how customers buy.",
    extraSections: [], pricingApproaches: ["flat_subscription", "one_time", "project_fee", "usage_based"],
    launch: ["Win the first 10 customers by hand", "Document what worked", "Pick one repeatable channel"],
    retention: ["Onboarding", "Regular contact"], expansion: ["Adjacent segments"], funnel: "sales_led",
  },
};

export interface StrategySection extends Sourced {
  text: string;
}
export interface GtmStrategy {
  sections: Partial<Record<SectionKey, StrategySection>>;
  pricingApproach: PricingApproach | null;
  primaryChannels: Channel[];
}

export const EMPTY_STRATEGY: GtmStrategy = { sections: {}, pricingApproach: null, primaryChannels: [] };

export function requiredSections(model: BusinessModel | null): SectionKey[] {
  return [...CORE_SECTIONS.map((s) => s.key), ...PLAYBOOKS[model ?? "other"].extraSections];
}

export function sectionLabel(key: SectionKey): string {
  return CORE_SECTIONS.find((s) => s.key === key)?.label ?? EXTRA_SECTIONS[key as ExtraSectionKey]?.label ?? key;
}
export function sectionPrompt(key: SectionKey): string {
  return CORE_SECTIONS.find((s) => s.key === key)?.prompt ?? EXTRA_SECTIONS[key as ExtraSectionKey]?.prompt ?? "";
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------
export interface StrategyReview {
  errors: { section: SectionKey | "pricing" | "channels"; message: string }[];
  warnings: string[];
  completeness: number;
  basis: BasisSummary;
  playbook: Playbook;
}

const MIN_SECTION = 20;

export function pillarsOf(text: string | undefined): string[] {
  return (text ?? "").split(/\r?\n/).map((s) => s.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean);
}

export function validateGtmStrategy(s: GtmStrategy, model: BusinessModel | null, ctx: { assessedChannels?: Channel[] } = {}): StrategyReview {
  const playbook = PLAYBOOKS[model ?? "other"];
  const required = requiredSections(model);
  const errors: StrategyReview["errors"] = [];
  const warnings: string[] = [];
  let ok = 0;
  for (const key of required) {
    const t = s.sections[key]?.text?.trim() ?? "";
    if (t.length < MIN_SECTION) errors.push({ section: key, message: `${sectionLabel(key)}: ${t ? "too short" : "missing"}.` });
    else ok++;
  }
  const pillars = pillarsOf(s.sections.messaging_pillars?.text);
  if (s.sections.messaging_pillars?.text && (pillars.length < 2 || pillars.length > 5)) {
    errors.push({ section: "messaging_pillars", message: "Use 2–5 messaging pillars, one per line." });
  }
  if (!s.pricingApproach) errors.push({ section: "pricing", message: "Choose a pricing approach." });
  else if (!playbook.pricingApproaches.includes(s.pricingApproach)) {
    warnings.push(`${PRICING_APPROACHES.find((p) => p.value === s.pricingApproach)?.label} is unusual for this business model; typical: ${playbook.pricingApproaches.map((p) => PRICING_APPROACHES.find((x) => x.value === p)!.label).join(", ")}.`);
  }
  if (!s.primaryChannels.length) errors.push({ section: "channels", message: "Select at least one primary acquisition channel." });
  if (s.primaryChannels.length > 3) warnings.push("More than three primary channels: focus usually beats breadth early on.");
  const assessed = new Set(ctx.assessedChannels ?? []);
  for (const c of s.primaryChannels) {
    if (!assessed.has(c)) warnings.push(`${channelLabel(c)} has no channel assessment yet.`);
    if (channelFit(c, model).fit === "weak") warnings.push(`${channelLabel(c)} is usually a weak fit for this business model.`);
  }
  const items = Object.values(s.sections).filter(Boolean) as StrategySection[];
  const downgraded = items.filter((i) => normalizeBasis(i).downgraded).length;
  if (downgraded) warnings.push(`${downgraded} section(s) marked research-backed have no source and are treated as assumptions.`);
  const total = required.length + 2;
  const done = ok + (s.pricingApproach ? 1 : 0) + (s.primaryChannels.length ? 1 : 0);
  return { errors, warnings, completeness: done / total, basis: summarizeBasis(items), playbook };
}

// ---------------------------------------------------------------------------
// Deterministic draft
// ---------------------------------------------------------------------------
export interface StrategyDraftInput {
  businessModel: BusinessModel | null;
  name: string;
  problemStatement: string | null;
  proposedSolution: string | null;
  customer: CustomerProfile;
  /** Channels ranked by assessment, best first (may be empty). */
  rankedChannels: Channel[];
}

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Assembles a draft from recorded fields and the business-model playbook.
 * Every section is an assumption or hypothesis; fields that cannot be
 * drafted from records are left empty for a person to write.
 */
export function draftGtmStrategy(input: StrategyDraftInput): GtmStrategy {
  const pb = PLAYBOOKS[input.businessModel ?? "other"];
  const target = input.customer.icp?.description ?? input.customer.segments[0]?.name ?? null;
  const pain = input.customer.pains[0]?.text ?? input.problemStatement ?? null;
  const alt = input.customer.alternatives.find((a) => a.kind === "direct_competitor") ?? input.customer.alternatives[0];
  const sections: GtmStrategy["sections"] = {};
  const put = (key: SectionKey, text: string | null, basis: Basis = "assumption") => {
    if (text && text.trim().length >= MIN_SECTION) sections[key] = { text: clip(text.trim(), 4000), basis, sources: [] };
  };
  if (target && pain && input.proposedSolution) {
    put("positioning", `For ${clip(target, 160)} who struggle with ${lc(clip(pain, 200))}, ${input.name} ${lc(clip(input.proposedSolution, 240))}.${alt ? ` Unlike ${alt.name}, it [state the differentiator].` : ""}`);
    put("value_proposition", `${input.name} removes ${lc(clip(pain, 200))} for ${clip(target, 160)}. Value to the customer: [quantify time or money saved — not yet measured].`, "hypothesis");
  }
  const weaknesses = input.customer.alternatives.filter((a) => a.weakness).map((a) => `${a.name}: ${clip(a.weakness!, 160)}`);
  if (weaknesses.length) put("differentiation", `Recorded weaknesses of alternatives to build against:\n- ${weaknesses.join("\n- ")}`);
  if (target) put("target_audience", `First segment: ${clip(target, 300)}. Chosen because it is where the problem is recorded; confirm with segment scoring.`);
  const pillarSources = input.customer.pains.slice(0, 3).map((p) => clip(p.text, 120));
  if (pillarSources.length >= 2) put("messaging_pillars", pillarSources.map((p) => `Solves: ${p}`).join("\n"), "hypothesis");
  put("pricing_strategy", `Approach to test: ${PRICING_APPROACHES.find((p) => p.value === pb.pricingApproaches[0])!.label}. Price points: [from willingness-to-pay tests — none recorded as validated].`, "hypothesis");
  put("launch_strategy", pb.launch.map((s, i) => `${i + 1}. ${s}`).join("\n"), "hypothesis");
  const channels = (input.rankedChannels.length ? input.rankedChannels : suggestedChannels(input.businessModel, 3)).slice(0, 3);
  put("acquisition_channels", `Test first: ${channels.map(channelLabel).join(", ")}.${input.rankedChannels.length ? " Ordered by channel assessment." : " Suggested by business-model fit; not yet assessed."}`, input.rankedChannels.length ? "assumption" : "hypothesis");
  put("retention_strategy", pb.retention.map((s) => `- ${s}`).join("\n"), "hypothesis");
  put("expansion_opportunities", pb.expansion.map((s) => `- ${s}`).join("\n"), "hypothesis");
  return { sections, pricingApproach: pb.pricingApproaches[0], primaryChannels: channels };
}

/** Fills only missing sections; human-written sections and choices are kept. */
export function mergeStrategy(existing: GtmStrategy, draft: GtmStrategy): { strategy: GtmStrategy; filled: string[] } {
  const filled: string[] = [];
  const sections = { ...existing.sections };
  for (const [k, v] of Object.entries(draft.sections) as [SectionKey, StrategySection][]) {
    if (!sections[k]?.text?.trim()) {
      sections[k] = v;
      filled.push(k);
    }
  }
  const pricingApproach = existing.pricingApproach ?? draft.pricingApproach;
  if (!existing.pricingApproach && draft.pricingApproach) filled.push("pricing");
  const primaryChannels = existing.primaryChannels.length ? existing.primaryChannels : draft.primaryChannels;
  if (!existing.primaryChannels.length && draft.primaryChannels.length) filled.push("channels");
  return { strategy: { sections, pricingApproach, primaryChannels }, filled };
}

// ---------------------------------------------------------------------------
// Acquisition funnel and commercial KPIs
// ---------------------------------------------------------------------------
export type FunnelKind = "product_led" | "sales_led" | "marketplace" | "service";

export const FUNNEL_TEMPLATES: Record<FunnelKind, { key: string; label: string }[]> = {
  product_led: [{ key: "visitors", label: "Visitors" }, { key: "signups", label: "Sign-ups / trials" }, { key: "activated", label: "Activated users" }, { key: "paying", label: "Paying customers" }],
  sales_led: [{ key: "leads", label: "Leads" }, { key: "qualified", label: "Qualified leads" }, { key: "meetings", label: "Meetings / demos" }, { key: "proposals", label: "Proposals" }, { key: "won", label: "Customers won" }],
  marketplace: [{ key: "buyer_visits", label: "Buyer visits" }, { key: "searches", label: "Searches with a match" }, { key: "first_orders", label: "First orders" }, { key: "repeat_buyers", label: "Repeat buyers" }],
  service: [{ key: "inquiries", label: "Inquiries" }, { key: "calls", label: "Discovery calls" }, { key: "proposals", label: "Proposals" }, { key: "clients", label: "Clients signed" }],
};

export interface FunnelStage {
  key: string;
  label: string;
  /** Conversion from this stage to the next, % (hypothesis or measured). Unused on the last stage. */
  conversionPct: number | null;
  basis: Basis;
}
export interface Funnel {
  kind: FunnelKind;
  stages: FunnelStage[];
  /** Target new customers per month (bottom of the funnel). */
  targetPerMonth: number | null;
}

export function defaultFunnel(model: BusinessModel | null): Funnel {
  const kind = PLAYBOOKS[model ?? "other"].funnel;
  return { kind, stages: FUNNEL_TEMPLATES[kind].map((s) => ({ ...s, conversionPct: null, basis: "hypothesis" })), targetPerMonth: null };
}

export interface FunnelRequirement {
  key: string;
  label: string;
  /** Volume needed at this stage each month to hit the target; null when a conversion below is missing. */
  requiredPerMonth: number | null;
}

/** Works back from the target: volumeₖ = volumeₖ₊₁ ÷ conversionₖ. Missing conversions are listed. */
export function funnelRequirements(f: Funnel): { stages: FunnelRequirement[]; missing: string[]; overallConversionPct: number | null } {
  const n = f.stages.length;
  const missing = f.stages.slice(0, n - 1).filter((s) => !(typeof s.conversionPct === "number" && s.conversionPct > 0 && s.conversionPct <= 100)).map((s) => s.label);
  const req: (number | null)[] = new Array(n).fill(null);
  if (f.targetPerMonth != null && f.targetPerMonth >= 0) {
    req[n - 1] = f.targetPerMonth;
    for (let i = n - 2; i >= 0; i--) {
      const c = f.stages[i].conversionPct;
      req[i] = req[i + 1] != null && typeof c === "number" && c > 0 && c <= 100 ? Math.ceil(req[i + 1]! / (c / 100)) : null;
    }
  }
  const overall = missing.length ? null : Math.round(f.stages.slice(0, n - 1).reduce((p, s) => p * (s.conversionPct! / 100), 1) * 100000) / 1000;
  return { stages: f.stages.map((s, i) => ({ key: s.key, label: s.label, requiredPerMonth: req[i] })), missing: f.targetPerMonth == null ? ["Target customers per month", ...missing] : missing, overallConversionPct: overall };
}

export interface Kpi {
  key: string;
  label: string;
  unit: "usd" | "pct" | "count" | "months" | "ratio";
  target: number | null;
  /** Reported by a person, with the date it refers to. Never computed or estimated. */
  actual: number | null;
  asOf: string | null;
}

const KPI_LIBRARY: Record<string, Omit<Kpi, "target" | "actual" | "asOf">> = {
  mrr: { key: "mrr", label: "MRR", unit: "usd" },
  new_customers: { key: "new_customers", label: "New customers per month", unit: "count" },
  churn: { key: "churn", label: "Monthly churn", unit: "pct" },
  cac: { key: "cac", label: "Blended CAC", unit: "usd" },
  payback: { key: "payback", label: "CAC payback", unit: "months" },
  activation: { key: "activation", label: "Activation rate", unit: "pct" },
  trial_conversion: { key: "trial_conversion", label: "Trial → paid conversion", unit: "pct" },
  win_rate: { key: "win_rate", label: "Win rate", unit: "pct" },
  pipeline: { key: "pipeline", label: "Qualified pipeline value", unit: "usd" },
  gmv: { key: "gmv", label: "GMV per month", unit: "usd" },
  take_rate: { key: "take_rate", label: "Effective take rate", unit: "pct" },
  repeat_rate: { key: "repeat_rate", label: "Repeat purchase rate", unit: "pct" },
  utilization: { key: "utilization", label: "Delivery utilization", unit: "pct" },
  revenue: { key: "revenue", label: "Revenue per month", unit: "usd" },
  gross_margin: { key: "gross_margin", label: "Gross margin", unit: "pct" },
  referrals: { key: "referrals", label: "Referral share of new clients", unit: "pct" },
};

const KPI_SETS: Record<FunnelKind, string[]> = {
  product_led: ["mrr", "new_customers", "activation", "trial_conversion", "churn", "cac", "payback"],
  sales_led: ["mrr", "new_customers", "pipeline", "win_rate", "churn", "cac", "payback"],
  marketplace: ["gmv", "take_rate", "repeat_rate", "new_customers", "cac", "revenue"],
  service: ["revenue", "new_customers", "utilization", "gross_margin", "referrals", "churn"],
};

export function defaultKpis(model: BusinessModel | null): Kpi[] {
  return KPI_SETS[PLAYBOOKS[model ?? "other"].funnel].map((k) => ({ ...KPI_LIBRARY[k], target: null, actual: null, asOf: null }));
}
