/**
 * Distribution Intelligence Engine (pure, deterministic).
 *
 * Thirteen channels, eight transparent criteria scored 1–5 by a person
 * (5 is always the favourable end: high reach, LOW cost, FAST results, LOW
 * complexity …), weights that shift by business model, and a fit prior per
 * model shown as guidance — never as a score. Nothing here contacts anyone.
 */
import type { BusinessModel } from "@/lib/intelligence/business-models";

export const CHANNELS = [
  { value: "direct_sales", label: "Direct sales", performanceBased: false, typicallyPaid: false, description: "Founder- or team-led outbound and inbound selling." },
  { value: "sales_reps", label: "Sales representatives", performanceBased: true, typicallyPaid: true, description: "Commissioned or salaried reps, including fractional and independent reps." },
  { value: "affiliate", label: "Affiliate marketing", performanceBased: true, typicallyPaid: false, description: "Publishers paid per sale or signup." },
  { value: "creator_partnerships", label: "Creator partnerships", performanceBased: true, typicallyPaid: true, description: "Creators who make content for or about the product." },
  { value: "influencer_partnerships", label: "Influencer partnerships", performanceBased: true, typicallyPaid: true, description: "Paid or revenue-shared promotion by influential people in the niche." },
  { value: "referral_program", label: "Referral program", performanceBased: true, typicallyPaid: false, description: "Existing customers rewarded for introductions." },
  { value: "strategic_partnerships", label: "Strategic partnerships", performanceBased: true, typicallyPaid: false, description: "Integrations, co-marketing or bundles with companies that already serve the customer." },
  { value: "agencies_resellers", label: "Agencies & resellers", performanceBased: true, typicallyPaid: false, description: "Third parties who resell, implement or recommend the product for a margin." },
  { value: "communities", label: "Communities", performanceBased: false, typicallyPaid: false, description: "Participating in or building the communities where customers gather." },
  { value: "seo_content", label: "SEO & content", performanceBased: false, typicallyPaid: false, description: "Search-driven content, comparison pages, templates and tools." },
  { value: "email_marketing", label: "Email marketing", performanceBased: false, typicallyPaid: false, description: "Newsletter and lifecycle email to people who opted in." },
  { value: "product_led_growth", label: "Product-led growth", performanceBased: false, typicallyPaid: false, description: "Free tier or trial, in-product virality and self-serve upgrade." },
  { value: "paid_advertising", label: "Paid advertising", performanceBased: false, typicallyPaid: true, description: "Search, social or marketplace ads." },
] as const;
export type Channel = (typeof CHANNELS)[number]["value"];

export function isChannel(v: unknown): v is Channel {
  return typeof v === "string" && CHANNELS.some((c) => c.value === v);
}
export function channelLabel(v: string | null | undefined) {
  return CHANNELS.find((c) => c.value === v)?.label ?? (v ?? "—");
}
export function channelMeta(v: Channel) {
  return CHANNELS.find((c) => c.value === v)!;
}

export const CHANNEL_CRITERIA = [
  { key: "reach", label: "Potential reach", hint: "5 = can reach most of the target audience" },
  { key: "relevance", label: "Audience relevance", hint: "5 = audience is almost entirely the ICP" },
  { key: "acquisition_cost", label: "Acquisition cost", hint: "5 = very LOW cost per customer" },
  { key: "conversion", label: "Conversion potential", hint: "5 = high intent, converts well" },
  { key: "time_to_results", label: "Time to results", hint: "5 = results within weeks" },
  { key: "scalability", label: "Scalability", hint: "5 = grows without proportional effort" },
  { key: "complexity", label: "Operational complexity", hint: "5 = very SIMPLE to operate" },
  { key: "contribution_margin", label: "Expected contribution margin", hint: "5 = strongly positive after acquisition costs" },
] as const;
export type ChannelCriterion = (typeof CHANNEL_CRITERIA)[number]["key"];
export const CHANNEL_CRITERION_KEYS = CHANNEL_CRITERIA.map((c) => c.key) as ChannelCriterion[];

export const BASE_CHANNEL_WEIGHTS: Record<ChannelCriterion, number> = {
  reach: 1, relevance: 1.5, acquisition_cost: 1.25, conversion: 1.25, time_to_results: 1, scalability: 1, complexity: 0.75, contribution_margin: 1.25,
};

/** Adjustments per business model (added to the base weight, floor 0.25). */
export const CHANNEL_WEIGHT_ADJUSTMENTS: Partial<Record<BusinessModel, Partial<Record<ChannelCriterion, number>>>> = {
  micro_saas: { acquisition_cost: 0.5, complexity: 0.5, scalability: 0.25 },
  b2b_saas: { conversion: 0.25, contribution_margin: 0.25 },
  workflow_automation: { relevance: 0.25, conversion: 0.25 },
  vertical_software: { relevance: 0.5, reach: -0.25 },
  ai_enabled_service: { time_to_results: 0.25, contribution_margin: 0.25 },
  service_business: { relevance: 0.5, time_to_results: 0.5, scalability: -0.5 },
  marketplace: { reach: 0.5, scalability: 0.5, acquisition_cost: 0.25 },
};

export function channelWeights(model: BusinessModel | null): Record<ChannelCriterion, number> {
  const adj = (model && CHANNEL_WEIGHT_ADJUSTMENTS[model]) || {};
  return Object.fromEntries(CHANNEL_CRITERION_KEYS.map((k) => [k, Math.max(0.25, BASE_CHANNEL_WEIGHTS[k] + (adj[k] ?? 0))])) as Record<ChannelCriterion, number>;
}

// ---------------------------------------------------------------------------
// Fit prior (guidance only)
// ---------------------------------------------------------------------------
export type Fit = "strong" | "possible" | "weak";

const STRONG: Record<Channel, BusinessModel[]> = {
  direct_sales: ["b2b_saas", "vertical_software", "workflow_automation", "service_business", "ai_enabled_service"],
  sales_reps: ["vertical_software", "b2b_saas"],
  affiliate: ["micro_saas", "marketplace"],
  creator_partnerships: ["micro_saas", "marketplace"],
  influencer_partnerships: ["marketplace"],
  referral_program: ["service_business", "ai_enabled_service", "marketplace", "micro_saas"],
  strategic_partnerships: ["vertical_software", "workflow_automation", "b2b_saas"],
  agencies_resellers: ["workflow_automation", "vertical_software", "b2b_saas"],
  communities: ["micro_saas", "vertical_software", "marketplace"],
  seo_content: ["micro_saas", "b2b_saas", "marketplace", "workflow_automation"],
  email_marketing: ["micro_saas", "service_business"],
  product_led_growth: ["micro_saas", "b2b_saas", "workflow_automation"],
  paid_advertising: ["marketplace"],
};
const WEAK: Record<Channel, BusinessModel[]> = {
  direct_sales: ["micro_saas", "marketplace"],
  sales_reps: ["micro_saas", "marketplace", "service_business"],
  affiliate: ["vertical_software", "service_business"],
  creator_partnerships: ["vertical_software"],
  influencer_partnerships: ["vertical_software", "workflow_automation"],
  referral_program: [],
  strategic_partnerships: [],
  agencies_resellers: ["micro_saas"],
  communities: [],
  seo_content: ["service_business"],
  email_marketing: [],
  product_led_growth: ["service_business", "ai_enabled_service", "marketplace"],
  paid_advertising: ["micro_saas", "vertical_software"],
};
const FIT_NOTES: Partial<Record<Channel, string>> = {
  paid_advertising: "Only once conversion and LTV are measured; easy to lose money early.",
  product_led_growth: "Needs a product people can get value from without help.",
  sales_reps: "Needs a repeatable pitch and deal sizes that cover commission.",
  direct_sales: "Founder-led sales is the fastest way to learn, but does not scale alone.",
};

export function channelFit(channel: Channel, model: BusinessModel | null): { fit: Fit; note: string | null } {
  const m = model ?? "other";
  const fit: Fit = STRONG[channel].includes(m) ? "strong" : WEAK[channel].includes(m) ? "weak" : "possible";
  return { fit, note: FIT_NOTES[channel] ?? null };
}

/** Channels to assess first for a business model: strong fits, then possible ones. */
export function suggestedChannels(model: BusinessModel | null, limit = 5): Channel[] {
  const all = CHANNELS.map((c) => c.value);
  return [...all.filter((c) => channelFit(c, model).fit === "strong"), ...all.filter((c) => channelFit(c, model).fit === "possible")].slice(0, limit);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
export interface ChannelAssessmentInput {
  channel: Channel;
  scores: Partial<Record<ChannelCriterion, number | null>>;
  /** Estimated cost to acquire one customer through this channel (USD), if known. */
  estimatedCacUsd?: number | null;
}

export interface ChannelScore {
  channel: Channel;
  /** 0–100; null when fewer than MIN_SCORED_CRITERIA criteria are scored. */
  score: number | null;
  coverage: number;
  missing: ChannelCriterion[];
  weights: Record<ChannelCriterion, number>;
  contributions: { criterion: ChannelCriterion; score: number; weight: number }[];
  fit: Fit;
  fitNote: string | null;
  flags: string[];
}

export const MIN_SCORED_CRITERIA = 4;

const valid = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

/**
 * Weighted mean of the scored criteria, mapped from 1–5 to 0–100:
 *   score = Σ wᵢ·(sᵢ − 1) / Σ wᵢ / 4 × 100   over scored criteria only.
 * Optional unit economics add flags (e.g. CAC above gross profit per customer);
 * they never change the score silently.
 */
export function scoreChannel(
  a: ChannelAssessmentInput,
  model: BusinessModel | null,
  economics?: { grossProfitPerCustomerUsd?: number | null; commissionPerCustomerUsd?: number | null },
): ChannelScore {
  const weights = channelWeights(model);
  const contributions = CHANNEL_CRITERION_KEYS.filter((k) => valid(a.scores[k])).map((k) => ({ criterion: k, score: a.scores[k] as number, weight: weights[k] }));
  const missing = CHANNEL_CRITERION_KEYS.filter((k) => !valid(a.scores[k]));
  const wsum = contributions.reduce((s, c) => s + c.weight, 0);
  const score = contributions.length >= MIN_SCORED_CRITERIA && wsum > 0
    ? Math.round((contributions.reduce((s, c) => s + c.weight * (c.score - 1), 0) / wsum / 4) * 1000) / 10
    : null;
  const { fit, note } = channelFit(a.channel, model);
  const flags: string[] = [];
  if (fit === "weak") flags.push(`Usually a weak fit for this business model.`);
  const gp = economics?.grossProfitPerCustomerUsd;
  const cost = (a.estimatedCacUsd ?? 0) + (economics?.commissionPerCustomerUsd ?? 0);
  if (gp != null && (a.estimatedCacUsd != null || economics?.commissionPerCustomerUsd != null) && cost > gp) {
    flags.push(`Acquisition cost ($${cost.toFixed(0)}) exceeds lifetime gross profit per customer ($${gp.toFixed(0)}): negative contribution.`);
  }
  if (channelMeta(a.channel).typicallyPaid) flags.push("Usually requires spending: activating it needs an approved budget.");
  return { channel: a.channel, score, coverage: contributions.length / CHANNEL_CRITERION_KEYS.length, missing, weights, contributions, fit, fitNote: note, flags };
}

/** Ranks scored channels first (by score), unscored after (by fit). */
export function rankChannels(items: readonly ChannelAssessmentInput[], model: BusinessModel | null): ChannelScore[] {
  const fitRank: Record<Fit, number> = { strong: 0, possible: 1, weak: 2 };
  return items.map((a) => scoreChannel(a, model)).sort((x, y) => {
    if (x.score != null && y.score != null) return y.score - x.score;
    if (x.score != null) return -1;
    if (y.score != null) return 1;
    return fitRank[x.fit] - fitRank[y.fit];
  });
}
