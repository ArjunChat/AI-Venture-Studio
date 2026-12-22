/**
 * Commercial scoring profiles (pure).
 *
 * Each business type is judged by what makes that type work: a service
 * business is not penalised for SaaS-like margins, a marketplace is judged on
 * distribution and defensibility through liquidity, a data product on
 * defensibility and scalability.
 *
 * Profile planning ranges (gross margin, sales cycle) are RULES OF THUMB for
 * planning, labelled "heuristic" wherever they are used. They are never
 * market statistics and never evidence about a specific opportunity.
 */
import type { BusinessModel } from "@/lib/intelligence/business-models";

export const DIMENSIONS = [
  { key: "market_attractiveness", label: "Market attractiveness", question: "How many potential customers exist, and is the industry growing?" },
  { key: "customer_demand", label: "Customer demand", question: "How strong is the evidence that customers need this?" },
  { key: "evidence_quality", label: "Evidence quality", question: "How independent, reliable and verified is the evidence?" },
  { key: "willingness_to_pay", label: "Willingness to pay", question: "Is there evidence that customers pay or would pay?" },
  { key: "competition", label: "Competition", question: "How crowded and entrenched is the market? (5 = room to win)" },
  { key: "distribution_accessibility", label: "Distribution accessibility", question: "Can the customers be reached affordably?" },
  { key: "revenue_potential", label: "Revenue potential", question: "How large is the serviceable revenue pool?" },
  { key: "gross_margin", label: "Gross margin", question: "What gross margin is typical for this business type?" },
  { key: "development_complexity", label: "Development complexity", question: "How hard is the first sellable version to build? (5 = simple)" },
  { key: "capital_requirements", label: "Capital requirements", question: "How much capital to reach first revenue? (5 = little)" },
  { key: "time_to_first_revenue", label: "Time to first revenue", question: "How soon can it earn? (5 = fastest)" },
  { key: "defensibility", label: "Defensibility", question: "What would stop a competitor copying it?" },
  { key: "regulatory_risk", label: "Regulatory risk", question: "How exposed to regulation and liability? (5 = least)" },
  { key: "scalability", label: "Scalability", question: "Can revenue grow without proportional cost?" },
] as const;
export type DimensionKey = (typeof DIMENSIONS)[number]["key"];
export const DIMENSION_KEYS = DIMENSIONS.map((d) => d.key) as DimensionKey[];
export const dimensionLabel = (k: string) => DIMENSIONS.find((d) => d.key === k)?.label ?? k;

export const PROFILE_KEYS = ["b2b_saas", "vertical_saas", "ai_automation", "marketplace", "service_business", "data_product", "consumer_software"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];

export interface ScoringProfile {
  key: ProfileKey;
  label: string;
  description: string;
  /** The 14-criteria evaluation weight profile this maps to. */
  evaluationModel: BusinessModel;
  weights: Record<DimensionKey, number>;
  /** Heuristic planning bands (1–5) for dimensions that depend on the business type, with the reason. */
  heuristics: Partial<Record<DimensionKey, { score: number; reason: string }>>;
  grossMarginPlanning: { low: number; high: number; reason: string };
  recurring: boolean;
}

const W = (o: Partial<Record<DimensionKey, number>>): Record<DimensionKey, number> => {
  const base: Record<DimensionKey, number> = {
    market_attractiveness: 1, customer_demand: 1.5, evidence_quality: 1.25, willingness_to_pay: 1.5, competition: 1, distribution_accessibility: 1.25, revenue_potential: 1,
    gross_margin: 0.75, development_complexity: 0.75, capital_requirements: 0.75, time_to_first_revenue: 0.75, defensibility: 0.75, regulatory_risk: 0.75, scalability: 0.75,
  };
  return { ...base, ...o };
};

export const PROFILES: Record<ProfileKey, ScoringProfile> = {
  b2b_saas: {
    key: "b2b_saas", label: "B2B SaaS", description: "Horizontal subscription software sold to businesses.", evaluationModel: "b2b_saas",
    weights: W({ distribution_accessibility: 1.5, scalability: 1, defensibility: 1 }),
    heuristics: {
      gross_margin: { score: 4, reason: "Subscription software typically runs high gross margins (hosting and support are the main costs)." },
      development_complexity: { score: 3, reason: "A first version is a web application; integrations add work." },
      capital_requirements: { score: 4, reason: "Small team, no inventory; cash goes to engineering and sales." },
      time_to_first_revenue: { score: 3, reason: "Months: build, then sell to businesses with a buying process." },
      defensibility: { score: 2.5, reason: "Horizontal software is copyable; defensibility comes from distribution and switching costs." },
      scalability: { score: 4, reason: "Software scales without proportional cost." },
    },
    grossMarginPlanning: { low: 0.7, high: 0.85, reason: "Rule of thumb for subscription software, not evidence." }, recurring: true,
  },
  vertical_saas: {
    key: "vertical_saas", label: "Vertical SaaS", description: "Software for the operations of one industry.", evaluationModel: "vertical_software",
    weights: W({ market_attractiveness: 0.75, distribution_accessibility: 1.5, defensibility: 1.25, regulatory_risk: 1 }),
    heuristics: {
      gross_margin: { score: 4, reason: "Software margins, lowered by onboarding and industry-specific support." },
      development_complexity: { score: 2.5, reason: "Industry workflows, data formats and integrations with incumbent systems." },
      capital_requirements: { score: 3.5, reason: "Longer build and sales cycle before revenue." },
      time_to_first_revenue: { score: 2.5, reason: "Industry buyers adopt slowly and want references." },
      defensibility: { score: 3.5, reason: "Becoming the system of record creates switching costs." },
      scalability: { score: 3.5, reason: "Scales within the industry; the ceiling is the industry size." },
    },
    grossMarginPlanning: { low: 0.65, high: 0.8, reason: "Rule of thumb for vertical software, not evidence." }, recurring: true,
  },
  ai_automation: {
    key: "ai_automation", label: "AI automation", description: "Automates a manual workflow; may use models in delivery.", evaluationModel: "workflow_automation",
    weights: W({ customer_demand: 1.75, willingness_to_pay: 1.75, defensibility: 1 }),
    heuristics: {
      gross_margin: { score: 3, reason: "Model and review costs scale with usage; margins are lower than plain software." },
      development_complexity: { score: 3, reason: "Workflow plus model reliability, evaluation and human review." },
      capital_requirements: { score: 4, reason: "Small team; usage costs grow with customers." },
      time_to_first_revenue: { score: 3.5, reason: "A narrow automation can be sold early, often as a pilot." },
      defensibility: { score: 2, reason: "Model capabilities are widely available; defensibility comes from workflow data and integration." },
      scalability: { score: 3.5, reason: "Scales with usage cost and quality review." },
    },
    grossMarginPlanning: { low: 0.5, high: 0.75, reason: "Rule of thumb when delivery uses paid models, not evidence." }, recurring: true,
  },
  marketplace: {
    key: "marketplace", label: "Marketplace", description: "Matches buyers and sellers; earns a take rate or fees.", evaluationModel: "marketplace",
    weights: W({ distribution_accessibility: 2, market_attractiveness: 1.25, defensibility: 1.25, capital_requirements: 1 }),
    heuristics: {
      gross_margin: { score: 3.5, reason: "Take-rate revenue has high margins, but the take rate is small relative to volume." },
      development_complexity: { score: 3, reason: "Two-sided product, payments and trust." },
      capital_requirements: { score: 2, reason: "Both sides must be acquired before liquidity: capital-hungry." },
      time_to_first_revenue: { score: 2, reason: "Revenue waits for liquidity on both sides." },
      defensibility: { score: 4, reason: "Network effects once liquid; weak until then." },
      scalability: { score: 4, reason: "Scales once liquidity exists." },
    },
    grossMarginPlanning: { low: 0.6, high: 0.85, reason: "Rule of thumb on net revenue (take rate), not evidence." }, recurring: false,
  },
  service_business: {
    key: "service_business", label: "Service business", description: "Done-for-you service; revenue from delivery capacity.", evaluationModel: "service_business",
    weights: W({ time_to_first_revenue: 1.25, capital_requirements: 1, scalability: 0.5, gross_margin: 0.5, defensibility: 0.5 }),
    heuristics: {
      gross_margin: { score: 2, reason: "Delivery is people's time: margins are lower than software." },
      development_complexity: { score: 4.5, reason: "Little to build before the first customer." },
      capital_requirements: { score: 4.5, reason: "Can start with the founders' time." },
      time_to_first_revenue: { score: 4.5, reason: "Can sell in weeks." },
      defensibility: { score: 1.5, reason: "Services are easy to copy; reputation is the moat." },
      scalability: { score: 2, reason: "Revenue grows with headcount." },
    },
    grossMarginPlanning: { low: 0.3, high: 0.55, reason: "Rule of thumb for professional services, not evidence." }, recurring: false,
  },
  data_product: {
    key: "data_product", label: "Data product", description: "Sells data, benchmarks or intelligence.", evaluationModel: "other",
    weights: W({ evidence_quality: 1.5, defensibility: 1.25, scalability: 1, regulatory_risk: 1 }),
    heuristics: {
      gross_margin: { score: 4, reason: "Once collected, data is cheap to deliver." },
      development_complexity: { score: 2.5, reason: "Collection, cleaning and licensing take most of the work." },
      capital_requirements: { score: 3, reason: "Data acquisition may cost money before revenue." },
      time_to_first_revenue: { score: 2.5, reason: "A dataset must be complete enough to be worth buying." },
      defensibility: { score: 3.5, reason: "Proprietary or hard-to-collect data is defensible; public data is not." },
      scalability: { score: 4, reason: "The same data sells many times." },
    },
    grossMarginPlanning: { low: 0.65, high: 0.85, reason: "Rule of thumb for data businesses, not evidence." }, recurring: true,
  },
  consumer_software: {
    key: "consumer_software", label: "Consumer software", description: "Apps and subscriptions sold to individuals.", evaluationModel: "other",
    weights: W({ distribution_accessibility: 1.75, market_attractiveness: 1.25, willingness_to_pay: 1.75 }),
    heuristics: {
      gross_margin: { score: 3.5, reason: "Software margins minus app-store fees and payment costs." },
      development_complexity: { score: 3, reason: "Polished consumer experience across devices." },
      capital_requirements: { score: 3, reason: "Paid acquisition is usually needed to grow." },
      time_to_first_revenue: { score: 3, reason: "Can charge early, but conversion of free users is slow." },
      defensibility: { score: 2, reason: "Easy to copy unless there are network effects or a brand." },
      scalability: { score: 4, reason: "Scales without proportional cost." },
    },
    grossMarginPlanning: { low: 0.6, high: 0.8, reason: "Rule of thumb after app-store fees, not evidence." }, recurring: true,
  },
};

export const isProfileKey = (k: unknown): k is ProfileKey => typeof k === "string" && (PROFILE_KEYS as readonly string[]).includes(k);
export const profileLabel = (k: string) => (isProfileKey(k) ? PROFILES[k].label : k);

/** Default profile from the candidate's business-model hypothesis and segment. */
export function defaultProfile(model: BusinessModel | string | null, segment: string | null): ProfileKey {
  if (segment && /^(consumers?|borrowers?|homeowners?)$/i.test(segment)) return "consumer_software";
  switch (model) {
    case "vertical_software": return "vertical_saas";
    case "workflow_automation": case "ai_enabled_service": return "ai_automation";
    case "marketplace": return "marketplace";
    case "service_business": return "service_business";
    default: return "b2b_saas";
  }
}
