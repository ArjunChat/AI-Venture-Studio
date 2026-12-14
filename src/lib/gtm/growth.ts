/**
 * Growth Experiment Engine (pure, deterministic).
 *
 * Proposes structured experiments per channel and ranks them by a
 * transparent priority that favours low cost, fast learning and measurable
 * commercial impact. Proposals are plans: executing anything outside the
 * studio (publishing, advertising, contacting people, paying partners)
 * needs an approved approval, enforced in the database.
 */
import { z } from "zod";
import type { BusinessModel } from "@/lib/intelligence/business-models";
import { CHANNELS, channelLabel, channelMeta, isChannel, suggestedChannels, type Channel } from "./channels";

export const GROWTH_STATUSES = ["planned", "approved", "running", "completed", "cancelled"] as const;
export type GrowthStatus = (typeof GROWTH_STATUSES)[number];
export const GROWTH_OUTCOMES = ["supported", "refuted", "inconclusive"] as const;

export const GROWTH_TRANSITIONS: Record<GrowthStatus, GrowthStatus[]> = {
  planned: ["approved", "running", "cancelled"],
  approved: ["running", "cancelled"],
  running: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export interface GrowthExperimentInput {
  title: string;
  hypothesis: string;
  targetSegment: string;
  channel: Channel | null;
  design: string;
  budgetUsdMin: number;
  budgetUsdMax: number;
  expectedOutcome: string;
  successMetrics: string[];
  failureCriteria: string;
  measurementDays: number;
  nextDecision: string;
  /** Expected commercial impact if it works, 1–5 (a judgement, shown as such). */
  impact: number | null;
  needsExternalExecution: boolean;
  needsSpending: boolean;
}

const lines = z.union([z.array(z.string()), z.string()]).transform((v) => (Array.isArray(v) ? v : v.split(/\r?\n/)).map((s) => s.trim()).filter(Boolean));

export const growthExperimentSchema = z.object({
  title: z.string().trim().min(3).max(200),
  hypothesis: z.string().trim().min(10).max(2000),
  targetSegment: z.string().trim().min(2).max(500),
  channel: z.union([z.enum(CHANNELS.map((c) => c.value) as [Channel, ...Channel[]]), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
  design: z.string().trim().min(10).max(5000),
  budgetUsdMin: z.coerce.number().min(0).max(1_000_000),
  budgetUsdMax: z.coerce.number().min(0).max(1_000_000),
  expectedOutcome: z.string().trim().min(3).max(2000),
  successMetrics: lines.pipe(z.array(z.string().max(500)).min(1, "Add at least one success metric").max(10)),
  failureCriteria: z.string().trim().min(3).max(2000),
  measurementDays: z.coerce.number().int().min(1).max(365),
  nextDecision: z.string().trim().min(3).max(2000),
  impact: z.union([z.coerce.number().int().min(1).max(5), z.literal(""), z.null()]).optional().transform((v) => (v === "" || v == null ? null : v)),
  needsExternalExecution: z.coerce.boolean(),
  needsSpending: z.coerce.boolean(),
}).superRefine((d, ctx) => {
  if (d.budgetUsdMin > d.budgetUsdMax) ctx.addIssue({ code: "custom", path: ["budgetUsdMax"], message: "Must be at least the minimum" });
  if (d.budgetUsdMax > 0 && !d.needsSpending) ctx.addIssue({ code: "custom", path: ["needsSpending"], message: "A budget above $0 means this experiment spends money" });
});

export const growthUpdateSchema = z.object({
  status: z.enum(GROWTH_STATUSES),
  approvalId: z.union([z.string().uuid(), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
  outcome: z.union([z.enum(GROWTH_OUTCOMES), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
  results: z.union([z.string().trim().max(10000), z.null()]).optional().transform((v) => (v ? v : null)),
});

// ---------------------------------------------------------------------------
// Priority
// ---------------------------------------------------------------------------
export interface GrowthPriority {
  /** 0–100; null when impact has not been judged. */
  score: number | null;
  costScore: number;
  speedScore: number;
  measurableScore: number;
  impact: number | null;
  formula: string;
}

export function costScore(maxUsd: number): number {
  return maxUsd <= 0 ? 5 : maxUsd <= 50 ? 4 : maxUsd <= 250 ? 3 : maxUsd <= 1000 ? 2 : 1;
}
export function speedScore(days: number): number {
  return days <= 7 ? 5 : days <= 14 ? 4 : days <= 30 ? 3 : days <= 60 ? 2 : 1;
}
/** A success metric is measurable when it states a number to hit. */
export function isMeasurable(metrics: readonly string[]): boolean {
  return metrics.some((m) => /\d/.test(m));
}

export const PRIORITY_WEIGHTS = { impact: 0.4, cost: 0.2, speed: 0.2, measurable: 0.2 } as const;

export function prioritizeExperiment(e: Pick<GrowthExperimentInput, "budgetUsdMax" | "measurementDays" | "successMetrics" | "impact">): GrowthPriority {
  const c = costScore(e.budgetUsdMax);
  const s = speedScore(e.measurementDays);
  const m = isMeasurable(e.successMetrics) ? 5 : 2;
  const formula = "(0.4 × impact + 0.2 × cost + 0.2 × speed + 0.2 × measurability − 1) ÷ 4 × 100, each on 1–5";
  if (e.impact == null) return { score: null, costScore: c, speedScore: s, measurableScore: m, impact: null, formula };
  const w = PRIORITY_WEIGHTS;
  const raw = w.impact * e.impact + w.cost * c + w.speed * s + w.measurable * m;
  return { score: Math.round(((raw - 1) / 4) * 1000) / 10, costScore: c, speedScore: s, measurableScore: m, impact: e.impact, formula };
}

export function rankExperiments<T extends Pick<GrowthExperimentInput, "budgetUsdMax" | "measurementDays" | "successMetrics" | "impact">>(items: readonly T[]): (T & { priority: GrowthPriority })[] {
  return items.map((x) => ({ ...x, priority: prioritizeExperiment(x) })).sort((a, b) => (b.priority.score ?? -1) - (a.priority.score ?? -1));
}

// ---------------------------------------------------------------------------
// Approval requirement
// ---------------------------------------------------------------------------
export const PARTNER_CHANNELS: Channel[] = ["affiliate", "creator_partnerships", "influencer_partnerships", "strategic_partnerships", "agencies_resellers", "sales_reps"];

export interface ApprovalRequirement {
  required: boolean;
  /** Approval types that satisfy it (the database enforces the same set). */
  acceptedTypes: string[];
  reasons: string[];
}

export function growthApprovalRequirement(e: Pick<GrowthExperimentInput, "needsExternalExecution" | "needsSpending" | "budgetUsdMax" | "channel">): ApprovalRequirement {
  const reasons: string[] = [];
  if (e.needsSpending || e.budgetUsdMax > 0) reasons.push(`spends up to $${e.budgetUsdMax.toFixed(2)}`);
  if (e.needsExternalExecution) reasons.push("is executed outside the studio (publishing, advertising or contacting people)");
  if (e.channel && PARTNER_CHANNELS.includes(e.channel)) reasons.push("involves third-party partners");
  const spending = e.needsSpending || e.budgetUsdMax > 0;
  return {
    required: reasons.length > 0,
    acceptedTypes: spending ? ["external_spending", "budget_allocation"] : ["external_spending", "budget_allocation", "contract_commitment", "other"],
    reasons,
  };
}

// ---------------------------------------------------------------------------
// Templates and planning
// ---------------------------------------------------------------------------
type Template = Omit<GrowthExperimentInput, "targetSegment" | "channel">;

const T: Record<Channel, Template> = {
  direct_sales: {
    title: "20 founder-led discovery-to-pitch conversations", hypothesis: "The target segment converts to paid pilots from direct conversations.",
    design: "List 40 target accounts from public sources, write a short outreach message, aim for 20 conversations, offer a paid pilot to qualified ones.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn objections and whether anyone pays for a pilot.",
    successMetrics: ["At least 3 paid pilots from 20 conversations"], failureCriteria: "Fewer than 1 paid pilot after 20 conversations.",
    measurementDays: 30, nextDecision: "Continue founder-led sales and write the sales playbook, or revisit the segment.", impact: 4, needsExternalExecution: true, needsSpending: false,
  },
  sales_reps: {
    title: "One commissioned rep, one territory", hypothesis: "A commission-only or fractional rep can close deals without the founder.",
    design: "Draft a commission proposal for review; after approval, onboard one rep with the founder's playbook for one territory.",
    budgetUsdMin: 0, budgetUsdMax: 500, expectedOutcome: "Learn whether the pitch is transferable.",
    successMetrics: ["2 deals closed by the rep in 60 days"], failureCriteria: "No qualified pipeline after 30 days.",
    measurementDays: 60, nextDecision: "Add reps, or keep founder-led sales until the playbook is clearer.", impact: 3, needsExternalExecution: true, needsSpending: true,
  },
  affiliate: {
    title: "Recruit 5 niche affiliates on commission", hypothesis: "Niche publishers will promote the product for a revenue share.",
    design: "Identify 15 niche publishers; draft a commission proposal for review; after approval, invite them and track referral links.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn whether affiliates drive paying customers at an acceptable payout.",
    successMetrics: ["5 active affiliates", "10 paying customers via affiliate links in 60 days"], failureCriteria: "Fewer than 2 paying customers via affiliates in 60 days.",
    measurementDays: 60, nextDecision: "Scale the affiliate program or drop the channel.", impact: 3, needsExternalExecution: true, needsSpending: false,
  },
  creator_partnerships: {
    title: "One creator collaboration", hypothesis: "A creator trusted by the ICP drives qualified sign-ups.",
    design: "Shortlist 10 creators the ICP follows; draft terms (revenue share or small fee) for review; after approval, run one collaboration with a tracked link.",
    budgetUsdMin: 0, budgetUsdMax: 300, expectedOutcome: "Learn cost per sign-up from creator content.",
    successMetrics: ["100 tracked sign-ups", "Cost per paying customer below target CAC"], failureCriteria: "Cost per paying customer above 2× target CAC.",
    measurementDays: 30, nextDecision: "Repeat with more creators or stop.", impact: 3, needsExternalExecution: true, needsSpending: true,
  },
  influencer_partnerships: {
    title: "Influencer post with tracked offer", hypothesis: "An influencer in the niche drives purchases with a dedicated offer.",
    design: "Shortlist 10 relevant influencers; draft terms for review; after approval, run one post with a unique code.",
    budgetUsdMin: 0, budgetUsdMax: 500, expectedOutcome: "Learn conversion from influencer audiences.",
    successMetrics: ["Code used by at least 20 customers"], failureCriteria: "Fewer than 5 code redemptions.",
    measurementDays: 21, nextDecision: "Repeat with similar influencers or stop.", impact: 2, needsExternalExecution: true, needsSpending: true,
  },
  referral_program: {
    title: "Customer referral offer", hypothesis: "Happy customers will refer peers for a reward.",
    design: "Offer existing customers a reward (credit or discount) per referred paying customer; track with referral links.",
    budgetUsdMin: 0, budgetUsdMax: 100, expectedOutcome: "Learn referral rate and cost per referred customer.",
    successMetrics: ["10% of customers refer at least one person", "5 referred paying customers"], failureCriteria: "No referred paying customers in 45 days.",
    measurementDays: 45, nextDecision: "Make referrals a permanent program or change the incentive.", impact: 3, needsExternalExecution: true, needsSpending: true,
  },
  strategic_partnerships: {
    title: "One co-marketing or integration partner", hypothesis: "A company already serving the ICP will co-market or integrate.",
    design: "List 10 complementary vendors; draft a partnership proposal for review; after approval, approach the top 3.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn whether partners see enough value to promote.",
    successMetrics: ["1 signed co-marketing activity or integration"], failureCriteria: "No partner interest after 3 approaches.",
    measurementDays: 60, nextDecision: "Build the partner program or deprioritise.", impact: 3, needsExternalExecution: true, needsSpending: false,
  },
  agencies_resellers: {
    title: "Pilot with 2 agencies or resellers", hypothesis: "Agencies serving the ICP will resell or implement the product for a margin.",
    design: "Identify 10 agencies; draft a reseller margin proposal for review; after approval, pilot with 2.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn whether resellers bring customers at acceptable margin.",
    successMetrics: ["3 customers through resellers in 90 days"], failureCriteria: "No reseller-sourced customer in 60 days.",
    measurementDays: 90, nextDecision: "Formalise the reseller program or stop.", impact: 3, needsExternalExecution: true, needsSpending: false,
  },
  communities: {
    title: "Helpful participation in 3 communities", hypothesis: "Answering the ICP's questions where they gather drives qualified sign-ups.",
    design: "Pick 3 communities where the problem is discussed; contribute useful answers weekly under the communities' rules; track referral traffic.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn which community converts.",
    successMetrics: ["50 visits and 10 sign-ups from community links"], failureCriteria: "Fewer than 3 sign-ups after 30 days.",
    measurementDays: 30, nextDecision: "Double down on the best community or drop the channel.", impact: 2, needsExternalExecution: true, needsSpending: false,
  },
  seo_content: {
    title: "3 high-intent comparison pages", hypothesis: "People searching for alternatives to existing tools convert well.",
    design: "Publish 3 pages targeting '[alternative] alternative' and '[problem] template' searches; measure impressions, clicks and sign-ups.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn whether search intent exists and converts.",
    successMetrics: ["1,000 impressions and 20 sign-ups in 60 days"], failureCriteria: "Fewer than 100 impressions after 60 days.",
    measurementDays: 60, nextDecision: "Expand the content plan or move effort elsewhere.", impact: 3, needsExternalExecution: true, needsSpending: false,
  },
  email_marketing: {
    title: "5-email nurture to opted-in leads", hypothesis: "A short educational sequence converts opted-in leads.",
    design: "Write a 5-email sequence for people who opted in; send only to opted-in contacts; measure conversion.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn the sequence conversion rate.",
    successMetrics: ["5% of recipients convert to trial or call"], failureCriteria: "Below 1% conversion.",
    measurementDays: 21, nextDecision: "Keep and extend the sequence, or rewrite it.", impact: 2, needsExternalExecution: true, needsSpending: false,
  },
  product_led_growth: {
    title: "Self-serve trial with activation checklist", hypothesis: "Users reach the first moment of value alone and upgrade.",
    design: "Offer a free trial with an in-product checklist to the first value moment; measure activation and upgrade.",
    budgetUsdMin: 0, budgetUsdMax: 0, expectedOutcome: "Learn activation and trial-to-paid rates.",
    successMetrics: ["40% activation", "10% trial-to-paid"], failureCriteria: "Activation below 15%.",
    measurementDays: 30, nextDecision: "Invest in self-serve or add assisted onboarding.", impact: 4, needsExternalExecution: false, needsSpending: false,
  },
  paid_advertising: {
    title: "Capped search-ads test", hypothesis: "High-intent search ads acquire customers below target CAC.",
    design: "Run search ads on 10 high-intent keywords to one landing page with a hard daily cap; stop at the budget.",
    budgetUsdMin: 100, budgetUsdMax: 300, expectedOutcome: "Learn cost per sign-up and per paying customer.",
    successMetrics: ["Cost per paying customer below target CAC", "At least 30 sign-ups"], failureCriteria: "Cost per sign-up above 3× target.",
    measurementDays: 14, nextDecision: "Scale with a budget approval or stop paid ads.", impact: 3, needsExternalExecution: true, needsSpending: true,
  },
};

export function growthTemplate(channel: Channel, segment: string): GrowthExperimentInput {
  return { ...T[channel], channel, targetSegment: segment };
}

export interface GrowthPlanInput {
  businessModel: BusinessModel | null;
  /** Channels ranked by assessment, best first (may be empty). */
  rankedChannels: Channel[];
  segment: string | null;
  /** Channels that already have an open (non-cancelled) growth experiment. */
  activeChannels?: string[];
  limit?: number;
}

/** Proposes one experiment for each of the top channels without an open experiment, highest priority first. */
export function planGrowthExperiments(input: GrowthPlanInput): (GrowthExperimentInput & { priority: GrowthPriority; channelName: string })[] {
  const active = new Set(input.activeChannels ?? []);
  const source = input.rankedChannels.length ? input.rankedChannels : suggestedChannels(input.businessModel, 5);
  const picks = source.filter((c) => isChannel(c) && !active.has(c)).slice(0, input.limit ?? 3);
  const segment = input.segment?.trim() || "Target segment (to be defined)";
  return rankExperiments(picks.map((c) => growthTemplate(c, segment))).map((x) => ({ ...x, channelName: channelLabel(x.channel) }));
}

export function experimentNeedsMoney(channel: Channel): boolean {
  return channelMeta(channel).typicallyPaid;
}
