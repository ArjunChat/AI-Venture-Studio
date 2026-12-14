/**
 * Performance-based compensation (pure, deterministic).
 *
 * Models the commission, bounty, tiered, revenue-share and hybrid structures
 * the studio may PROPOSE to sales reps, affiliates, creators, referrers,
 * resellers and partners. Calculations are illustrations for human review:
 * nothing here is an offer, a contract or a payment.
 */
import { z } from "zod";

export const COMPENSATION_TYPES = [
  { value: "percentage", label: "Percentage of revenue", description: "A % of the revenue each referred customer pays, for a set number of months (or one-off)." },
  { value: "flat_bounty", label: "Flat bounty", description: "A fixed amount per new paying customer." },
  { value: "tiered", label: "Tiered commission", description: "The % rises with the number of customers referred in the period." },
  { value: "revenue_share", label: "Revenue share", description: "A % of net revenue from the partner's customers, optionally capped per customer." },
  { value: "hybrid", label: "Bounty + percentage", description: "A fixed bounty plus a % of revenue." },
] as const;
export type CompensationType = (typeof COMPENSATION_TYPES)[number]["value"];

const pct = z.coerce.number().min(0).max(100);
const usd = z.coerce.number().min(0).max(10_000_000);
const months = z.coerce.number().int().min(1).max(120);

export const compensationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("percentage"), ratePct: pct, durationMonths: months }),
  z.object({ type: z.literal("flat_bounty"), bountyUsd: usd }),
  z.object({
    type: z.literal("tiered"), durationMonths: months,
    tiers: z.array(z.object({ fromCustomers: z.coerce.number().int().min(0).max(1_000_000), ratePct: pct })).min(1).max(10),
  }),
  z.object({ type: z.literal("revenue_share"), sharePct: pct, durationMonths: months, capPerCustomerUsd: usd.nullable().optional() }),
  z.object({ type: z.literal("hybrid"), bountyUsd: usd, ratePct: pct, durationMonths: months }),
]);
export type Compensation = z.infer<typeof compensationSchema>;

export interface CommissionScenario {
  /** Revenue a referred customer pays per month (for one-off sales: the sale value with retentionMonths = 1). */
  revenuePerCustomerPerMonthUsd: number;
  /** Months the customer is expected to stay (cap for payouts). */
  retentionMonths: number;
  /** Customers referred in the period (used for tiers and totals). */
  customers: number;
  /** Gross margin of the product, 0–100, to show what the studio keeps. Optional. */
  grossMarginPct?: number | null;
}

export interface CommissionResult {
  type: CompensationType;
  /** Rate applied (tiered: the tier reached). */
  effectiveRatePct: number | null;
  payoutPerCustomerUsd: number;
  revenuePerCustomerUsd: number;
  /** Payout as a share of the customer's lifetime revenue, 0..1. */
  payoutShareOfRevenue: number | null;
  totalPayoutUsd: number;
  totalRevenueUsd: number;
  /** Gross profit after payout, per customer (null if no margin given). */
  grossProfitAfterPayoutPerCustomerUsd: number | null;
  formula: string;
  warnings: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function tierRate(tiers: { fromCustomers: number; ratePct: number }[], customers: number): number {
  const sorted = [...tiers].sort((a, b) => a.fromCustomers - b.fromCustomers);
  let rate = sorted[0].fromCustomers <= customers ? sorted[0].ratePct : 0;
  for (const t of sorted) if (customers >= t.fromCustomers) rate = t.ratePct;
  return rate;
}

export function calculateCommission(c: Compensation, s: CommissionScenario): CommissionResult {
  const rev = Math.max(0, s.revenuePerCustomerPerMonthUsd);
  const keep = Math.max(1, Math.floor(s.retentionMonths));
  const n = Math.max(0, Math.floor(s.customers));
  const lifetime = rev * keep;
  let payout = 0;
  let rate: number | null = null;
  let formula = "";
  switch (c.type) {
    case "percentage": {
      const m = Math.min(c.durationMonths, keep);
      rate = c.ratePct;
      payout = rev * m * (c.ratePct / 100);
      formula = `payout = revenue/month × min(${c.durationMonths}, retention ${keep}) months × ${c.ratePct}%`;
      break;
    }
    case "flat_bounty":
      payout = c.bountyUsd;
      formula = `payout = $${c.bountyUsd} per new paying customer`;
      break;
    case "tiered": {
      rate = tierRate(c.tiers, n);
      const m = Math.min(c.durationMonths, keep);
      payout = rev * m * (rate / 100);
      formula = `rate = tier reached at ${n} customers (${rate}%); payout = revenue/month × min(${c.durationMonths}, ${keep}) months × rate`;
      break;
    }
    case "revenue_share": {
      rate = c.sharePct;
      const m = Math.min(c.durationMonths, keep);
      const raw = rev * m * (c.sharePct / 100);
      payout = c.capPerCustomerUsd != null ? Math.min(raw, c.capPerCustomerUsd) : raw;
      formula = `payout = min(revenue/month × min(${c.durationMonths}, ${keep}) months × ${c.sharePct}%${c.capPerCustomerUsd != null ? `, cap $${c.capPerCustomerUsd}` : ""})`;
      break;
    }
    case "hybrid": {
      rate = c.ratePct;
      const m = Math.min(c.durationMonths, keep);
      payout = c.bountyUsd + rev * m * (c.ratePct / 100);
      formula = `payout = $${c.bountyUsd} + revenue/month × min(${c.durationMonths}, ${keep}) months × ${c.ratePct}%`;
      break;
    }
  }
  const warnings: string[] = [];
  const share = lifetime > 0 ? payout / lifetime : null;
  const gm = s.grossMarginPct;
  const gpAfter = gm != null ? lifetime * (gm / 100) - payout : null;
  if (gpAfter != null && gpAfter < 0) warnings.push("The payout exceeds the gross profit a customer generates: every referred customer loses money.");
  else if (gm != null && share != null && share > (gm / 100) * 0.5) warnings.push("The payout takes more than half of the gross profit per customer.");
  if (c.type === "flat_bounty" && lifetime > 0 && c.bountyUsd > lifetime) warnings.push("The bounty is larger than the customer's expected lifetime revenue.");
  if (gm == null) warnings.push("No gross margin entered: the studio's profit after payout cannot be shown.");
  return {
    type: c.type, effectiveRatePct: rate, payoutPerCustomerUsd: round2(payout), revenuePerCustomerUsd: round2(lifetime),
    payoutShareOfRevenue: share == null ? null : Math.round(share * 1000) / 1000, totalPayoutUsd: round2(payout * n), totalRevenueUsd: round2(lifetime * n),
    grossProfitAfterPayoutPerCustomerUsd: gpAfter == null ? null : round2(gpAfter), formula, warnings,
  };
}

/** Plain-language summary of a structure, for proposals. */
export function describeCompensation(c: Compensation): string {
  switch (c.type) {
    case "percentage": return `${c.ratePct}% of revenue from each referred customer for up to ${c.durationMonths} month(s)`;
    case "flat_bounty": return `$${c.bountyUsd} per new paying customer`;
    case "tiered": return `Tiered: ${[...c.tiers].sort((a, b) => a.fromCustomers - b.fromCustomers).map((t) => `${t.ratePct}% from ${t.fromCustomers} customers`).join(", ")}; for up to ${c.durationMonths} month(s)`;
    case "revenue_share": return `${c.sharePct}% of net revenue for up to ${c.durationMonths} month(s)${c.capPerCustomerUsd != null ? `, capped at $${c.capPerCustomerUsd} per customer` : ""}`;
    case "hybrid": return `$${c.bountyUsd} per new paying customer plus ${c.ratePct}% of revenue for up to ${c.durationMonths} month(s)`;
  }
}

/**
 * A draft proposal for human review. It is explicitly not an offer: sending
 * it to a partner or agreeing terms needs an approved approval.
 */
export function draftCommissionProposal(input: { partnerName: string; ventureName: string; compensation: Compensation; result?: CommissionResult | null }): string {
  const lines = [
    `DRAFT — FOR INTERNAL REVIEW. NOT AN OFFER. Do not send without an approved approval.`,
    ``,
    `Proposed arrangement between ${input.ventureName} and ${input.partnerName}:`,
    `- Compensation: ${describeCompensation(input.compensation)}.`,
    `- Paid only on customers who pay and remain past any refund period.`,
    `- Terms, tracking, payment schedule and termination to be agreed in a written contract reviewed by a person.`,
  ];
  if (input.result) {
    lines.push(``, `Illustration (projection, not a commitment): about $${input.result.payoutPerCustomerUsd.toFixed(2)} per customer, ${input.result.payoutShareOfRevenue != null ? `${(input.result.payoutShareOfRevenue * 100).toFixed(1)}% of that customer's expected revenue` : "share of revenue unknown"}.`);
  }
  return lines.join("\n");
}
