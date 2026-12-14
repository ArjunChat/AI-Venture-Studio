/**
 * Portfolio growth intelligence (pure, deterministic).
 *
 * Compares ventures on seven transparent dimensions, each 0–100 with the
 * value it came from and the rule that mapped it. Projections are labelled
 * projections; reported revenue is shown separately. The ranking is a basis
 * for a human discussion about resources — it never allocates capital.
 */
import { baseMetric, type RevenueAnalysis } from "./revenue";
import type { ChannelScore } from "./channels";

export const PORTFOLIO_DIMENSIONS = [
  { key: "revenue_potential", label: "Revenue potential", rule: "Projected base ARR at horizon: <$50k→20, <$250k→40, <$1M→60, <$5M→80, else 100" },
  { key: "gross_margin", label: "Gross margin potential", rule: "Base gross margin % (0–100)" },
  { key: "acquisition_efficiency", label: "Customer acquisition efficiency", rule: "Base LTV/CAC ÷ 5 × 100, capped at 100" },
  { key: "distribution_maturity", label: "Distribution maturity", rule: "10 per scored channel (max 30) + 0.4 × best channel score + 15 if a channel is approved/active + 15 if a partner is approved or in discussion" },
  { key: "experiment_results", label: "Growth experiment results", rule: "Share of completed growth experiments whose hypothesis was supported × 100" },
  { key: "capital_requirements", label: "Capital requirements (lower is better)", rule: "Peak cumulative loss: $0→100, <$10k→80, <$50k→60, <$250k→40, <$1M→20, else 10" },
  { key: "commercial_risk", label: "Commercial risk (higher = lower risk)", rule: "100 − 15 per risk flag, minimum 0" },
] as const;
export type PortfolioDimension = (typeof PORTFOLIO_DIMENSIONS)[number]["key"];

export const DEFAULT_PORTFOLIO_WEIGHTS: Record<PortfolioDimension, number> = {
  revenue_potential: 1.5, gross_margin: 1, acquisition_efficiency: 1.5, distribution_maturity: 1, experiment_results: 1, capital_requirements: 1, commercial_risk: 1,
};

export interface VentureGrowthInput {
  ventureId: string;
  name: string;
  status: string;
  revenue: RevenueAnalysis | null;
  channels: (ChannelScore & { status: string })[];
  partnerStatuses: string[];
  growthExperiments: { status: string; outcome: string | null }[];
  customerResearchBackedShare: number | null;
  /** Reported by a person (actual), shown apart from projections. */
  reportedMonthlyRevenueUsd: number | null;
}

export interface DimensionValue {
  key: PortfolioDimension;
  score: number | null;
  /** The underlying value (e.g. ARR in USD) and how it is labelled. */
  value: number | null;
  display: string;
  basis: "projection" | "assessment" | "recorded_results" | "derived";
}

export interface VentureGrowthProfile {
  ventureId: string;
  name: string;
  status: string;
  dimensions: DimensionValue[];
  /** Weighted mean of available dimensions; null when fewer than 4 are available. */
  priorityScore: number | null;
  coverage: number;
  riskFlags: string[];
  reportedMonthlyRevenueUsd: number | null;
}

const usd = (n: number) => (Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : Math.abs(n) >= 1000 ? `$${Math.round(n / 1000)}k` : `$${Math.round(n)}`);

function step(v: number, steps: [number, number][], last: number): number {
  for (const [lt, s] of steps) if (v < lt) return s;
  return last;
}

export function ventureGrowthProfile(v: VentureGrowthInput, weights: Record<PortfolioDimension, number> = DEFAULT_PORTFOLIO_WEIGHTS): VentureGrowthProfile {
  const a = v.revenue;
  const arr = a ? baseMetric(a, "arr") ?? (a.modelType === "one_time" ? (baseMetric(a, "totalRevenue") != null ? (baseMetric(a, "totalRevenue")! / a.horizonMonths) * 12 : null) : null) : null;
  const gm = a ? baseMetric(a, "grossMargin") : null;
  const ratio = a ? baseMetric(a, "ltvToCac") : null;
  const capital = a ? baseMetric(a, "capitalRequired") : null;
  const payback = a ? baseMetric(a, "payback") : null;
  const contribution = a ? baseMetric(a, "contributionPerCustomer") : null;
  const breakEven = a ? baseMetric(a, "breakEvenMonth") : null;

  const scored = v.channels.filter((c) => c.score != null);
  const best = scored.reduce((m, c) => Math.max(m, c.score!), 0);
  const activeChannel = v.channels.some((c) => c.status === "approved" || c.status === "active");
  const partnerEngaged = v.partnerStatuses.some((s) => ["approved_to_contact", "in_discussion", "agreement_signed_externally"].includes(s));
  const distribution = v.channels.length || v.partnerStatuses.length
    ? Math.min(100, Math.min(30, scored.length * 10) + 0.4 * best + (activeChannel ? 15 : 0) + (partnerEngaged ? 15 : 0))
    : null;
  const completed = v.growthExperiments.filter((x) => x.status === "completed");
  const supported = completed.filter((x) => x.outcome === "supported").length;

  const riskFlags: string[] = [];
  if (!a) riskFlags.push("No revenue model");
  else if (a.missingInputs.length) riskFlags.push(`Revenue model missing ${a.missingInputs.length} input(s)`);
  if (ratio != null && ratio < 1) riskFlags.push("LTV/CAC below 1");
  if (payback != null && payback > 24) riskFlags.push("CAC payback over 24 months");
  if (contribution != null && contribution < 0) riskFlags.push("Negative lifetime contribution per customer");
  if (a && !a.missingInputs.length && breakEven == null) riskFlags.push(`No break-even within ${a.horizonMonths} months`);
  if (scored.length <= 1) riskFlags.push("Depends on one or no assessed channel");
  if (!v.customerResearchBackedShare) riskFlags.push("No research-backed customer findings");
  const risk = Math.max(0, 100 - 15 * riskFlags.length);

  const dims: DimensionValue[] = [
    { key: "revenue_potential", value: arr, score: arr == null ? null : step(arr, [[50_000, 20], [250_000, 40], [1_000_000, 60], [5_000_000, 80]], 100), display: arr == null ? "Needs revenue inputs" : `${usd(arr)} ARR (projected)`, basis: "projection" },
    { key: "gross_margin", value: gm, score: gm == null ? null : Math.max(0, Math.min(100, gm)), display: gm == null ? "Needs gross margin" : `${gm}% (assumed)`, basis: "projection" },
    { key: "acquisition_efficiency", value: ratio, score: ratio == null ? null : Math.min(100, Math.round((ratio / 5) * 1000) / 10), display: ratio == null ? "Needs LTV and CAC" : `${ratio.toFixed(1)}× LTV/CAC (projected)`, basis: "projection" },
    { key: "distribution_maturity", value: distribution, score: distribution == null ? null : Math.round(distribution * 10) / 10, display: distribution == null ? "No channels assessed" : `${scored.length} scored channel(s)${activeChannel ? ", one active" : ""}${partnerEngaged ? ", partner engaged" : ""}`, basis: "assessment" },
    { key: "experiment_results", value: completed.length ? supported / completed.length : null, score: completed.length ? Math.round((supported / completed.length) * 100) : null, display: completed.length ? `${supported}/${completed.length} supported` : "No completed experiments", basis: "recorded_results" },
    { key: "capital_requirements", value: capital, score: capital == null ? null : capital <= 0 ? 100 : step(capital, [[10_000, 80], [50_000, 60], [250_000, 40], [1_000_000, 20]], 10), display: capital == null ? "Needs revenue inputs" : `${usd(capital)} peak need (projected)`, basis: "projection" },
    { key: "commercial_risk", value: riskFlags.length, score: risk, display: `${riskFlags.length} risk flag(s)`, basis: "derived" },
  ];
  const avail = dims.filter((d) => d.score != null);
  const wsum = avail.reduce((s, d) => s + weights[d.key], 0);
  const priorityScore = avail.length >= 4 && wsum > 0 ? Math.round((avail.reduce((s, d) => s + weights[d.key] * d.score!, 0) / wsum) * 10) / 10 : null;
  return {
    ventureId: v.ventureId, name: v.name, status: v.status, dimensions: dims, priorityScore, coverage: avail.length / dims.length, riskFlags,
    reportedMonthlyRevenueUsd: v.reportedMonthlyRevenueUsd,
  };
}

export const PORTFOLIO_CAVEAT =
  "A transparent basis for discussion, not a decision. Scores mix projections from entered assumptions with recorded results; nothing here allocates capital or commits money. Allocations go through the approval workflow.";

export function comparePortfolio(items: readonly VentureGrowthInput[], weights?: Record<PortfolioDimension, number>): VentureGrowthProfile[] {
  return items.map((v) => ventureGrowthProfile(v, weights)).sort((a, b) => (b.priorityScore ?? -1) - (a.priorityScore ?? -1) || a.name.localeCompare(b.name));
}
