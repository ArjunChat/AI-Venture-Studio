/** zod input schemas for the GTM & Revenue Intelligence Engine. */
import { z } from "zod";
import { BASES, type Basis } from "./basis";
import { ALTERNATIVE_KINDS, STAKEHOLDER_KINDS, type AlternativeKind, type StakeholderKind } from "./customer";
import { CHANNEL_CRITERION_KEYS, CHANNELS, type Channel, type ChannelCriterion } from "./channels";
import { compensationSchema } from "./commissions";
import { CORE_SECTIONS, EXTRA_SECTIONS, FUNNEL_TEMPLATES, PRICING_APPROACHES, type FunnelKind, type PricingApproach, type SectionKey } from "./strategy";
import { revenueModelInputSchema } from "./revenue";

const enumOf = <T extends string>(values: readonly { value: T }[]) => z.enum(values.map((v) => v.value) as [T, ...T[]]);
const text = (max: number) => z.string().trim().max(max);
const optText = (max: number) => z.union([z.string().trim().max(max), z.null()]).optional().transform((v) => (v ? v : null));
const rating = z.union([z.coerce.number().int().min(1).max(5), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v));
const money = z.union([z.coerce.number().min(0).max(10_000_000), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v));

const sourced = {
  basis: enumOf<Basis>(BASES).default("assumption"),
  sources: z.array(text(2000)).max(10).default([]),
};
const side = z.enum(["customer", "demand", "supply"]).optional();

export const customerProfileSchema = z.object({
  icp: z.object({ description: text(2000).min(1), mustHave: z.array(text(300)).max(20).default([]), disqualifiers: z.array(text(300)).max(20).default([]), ...sourced }).nullable().default(null),
  segments: z.array(z.object({ name: text(160).min(1), description: optText(1000), side, painSeverity: rating, reachability: rating, willingnessToPay: rating, ...sourced })).max(20).default([]),
  personas: z.array(z.object({ name: text(120).min(1), role: text(200).min(1), goals: optText(1000), pains: optText(1000), side, ...sourced })).max(20).default([]),
  stakeholders: z.array(z.object({ role: text(200).min(1), kind: enumOf<StakeholderKind>(STAKEHOLDER_KINDS), concerns: optText(1000), ...sourced })).max(20).default([]),
  pains: z.array(z.object({ text: text(1000).min(1), detail: optText(1000), ...sourced })).max(30).default([]),
  triggers: z.array(z.object({ text: text(1000).min(1), detail: optText(1000), ...sourced })).max(30).default([]),
  wtp: z.array(z.object({ segment: text(160).min(1), statement: text(1000).min(1), priceLowUsd: money, priceHighUsd: money, unit: optText(60), ...sourced })).max(20).default([]),
  objections: z.array(z.object({ objection: text(1000).min(1), response: optText(1000), ...sourced })).max(30).default([]),
  alternatives: z.array(z.object({ name: text(160).min(1), kind: enumOf<AlternativeKind>(ALTERNATIVE_KINDS), weakness: optText(1000), ...sourced })).max(30).default([]),
});

const sectionKeys = [...CORE_SECTIONS.map((s) => s.key), ...Object.keys(EXTRA_SECTIONS)] as [SectionKey, ...SectionKey[]];
export const strategySchema = z.object({
  sections: z.partialRecord(z.enum(sectionKeys), z.object({ text: text(6000), ...sourced })).default({}),
  pricingApproach: z.union([enumOf<PricingApproach>(PRICING_APPROACHES), z.null(), z.literal("")]).optional().transform((v) => (v ? v : null)),
  primaryChannels: z.array(enumOf<Channel>(CHANNELS)).max(13).default([]),
});

export const funnelSchema = z.object({
  kind: z.enum(Object.keys(FUNNEL_TEMPLATES) as [FunnelKind, ...FunnelKind[]]),
  stages: z.array(z.object({
    key: text(60).min(1), label: text(120).min(1),
    conversionPct: z.union([z.coerce.number().min(0).max(100), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v)),
    basis: enumOf<Basis>(BASES).default("hypothesis"),
  })).min(2).max(10),
  targetPerMonth: z.union([z.coerce.number().min(0).max(10_000_000), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v)),
});

export const kpisSchema = z.array(z.object({
  key: text(60).min(1), label: text(120).min(1), unit: z.enum(["usd", "pct", "count", "months", "ratio"]),
  target: z.union([z.coerce.number().finite(), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v)),
  actual: z.union([z.coerce.number().finite(), z.null(), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v)),
  asOf: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null(), z.literal("")]).optional().transform((v) => (v ? v : null)),
})).max(30).superRefine((rows, ctx) => {
  rows.forEach((r, i) => {
    if (r.actual != null && !r.asOf) ctx.addIssue({ code: "custom", path: [i, "asOf"], message: "Give the date an actual value refers to" });
  });
});

export const CHANNEL_STATUSES = ["idea", "assessing", "shortlisted", "approved", "active", "paused", "rejected"] as const;
export const channelAssessmentSchema = z.object({
  channel: enumOf<Channel>(CHANNELS),
  scores: z.object(Object.fromEntries(CHANNEL_CRITERION_KEYS.map((k) => [k, rating])) as Record<ChannelCriterion, typeof rating>).partial().default({}),
  rationale: optText(4000),
  estimatedCacUsd: money,
  compensation: compensationSchema.nullable().optional().transform((v) => v ?? null),
  status: z.enum(["idea", "assessing", "shortlisted", "paused", "rejected"]).default("assessing"),
});

export const channelStatusSchema = z.object({
  status: z.enum(CHANNEL_STATUSES),
  approvalId: z.union([z.string().uuid(), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
});

export const PARTNER_TYPES = [
  { value: "affiliate", label: "Affiliate" },
  { value: "creator", label: "Creator" },
  { value: "influencer", label: "Influencer" },
  { value: "referral_partner", label: "Referral partner" },
  { value: "strategic_partner", label: "Strategic partner" },
  { value: "agency", label: "Agency" },
  { value: "reseller", label: "Reseller" },
  { value: "sales_rep", label: "Independent sales rep" },
  { value: "community", label: "Community" },
  { value: "other", label: "Other" },
] as const;
export type PartnerType = (typeof PARTNER_TYPES)[number]["value"];

export const PARTNER_STATUSES = [
  { value: "identified", label: "Identified", approval: false },
  { value: "researching", label: "Researching", approval: false },
  { value: "proposal_drafted", label: "Proposal drafted (internal)", approval: false },
  { value: "approved_to_contact", label: "Approved to contact", approval: true },
  { value: "in_discussion", label: "In discussion", approval: true },
  { value: "agreement_signed_externally", label: "Agreement signed (outside VentureOS)", approval: true },
  { value: "declined", label: "Declined", approval: false },
  { value: "inactive", label: "Inactive", approval: false },
] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number]["value"];

export const partnerSchema = z.object({
  name: text(160).min(2),
  partnerType: enumOf<PartnerType>(PARTNER_TYPES),
  channel: z.union([enumOf<Channel>(CHANNELS), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
  website: z.union([z.string().trim().url().max(2000).refine((u) => /^https?:\/\//i.test(u), "Must be an http(s) URL"), z.literal(""), z.null()]).optional().transform((v) => (v ? v : null)),
  audienceNotes: optText(4000),
  compensation: compensationSchema.nullable().optional().transform((v) => v ?? null),
  notes: optText(4000),
});

export const partnerStatusSchema = z.object({
  status: enumOf<PartnerStatus>(PARTNER_STATUSES),
  approvalId: z.union([z.string().uuid(), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
});

export const revenueModelSaveSchema = revenueModelInputSchema.extend({
  name: text(160).min(2),
  notes: optText(4000),
  isPrimary: z.coerce.boolean().default(false),
});
