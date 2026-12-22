/**
 * Opportunity sizing (pure, deterministic, bottom-up).
 *
 *   customers   published establishment counts (Census CBP) in the mapped
 *               industry: all sizes (TAM count) and the serviceable size range
 *               (SAM count, the range being a stated assumption)
 *   ACV         evidenced only: an observed competitor price, a price a
 *               person entered (labelled as their assumption), or a price
 *               stated in the sources. No evidence → no dollars.
 *   TAM / SAM   customers × ACV
 *   SOM         SAM × obtainable share, a scenario (assumption) never a forecast
 *
 * Dollar figures are rounded to two significant figures and always carry the
 * label "assumption-driven scenario" or "derived from published counts and
 * an evidenced price". Gross margin, acquisition difficulty, time to first
 * revenue, capital and operational complexity are qualitative bands with the
 * reasons behind them, never invented numbers.
 */
import type { Fact } from "./market";
import type { PricePoint } from "./demand";
import { PROFILES, type ProfileKey } from "./profiles";

export const sig2 = (n: number) => {
  if (!Number.isFinite(n) || n === 0) return n;
  const p = Math.pow(10, Math.floor(Math.log10(Math.abs(n))) - 1);
  return Math.round(n / p) * p;
};

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const DEFAULT_SHARES = { conservative: 0.005, base: 0.02, optimistic: 0.05 } as const;

export interface SizingInputs {
  profile: ProfileKey;
  allEstablishments: Fact<number>;
  serviceableCustomers: Fact<number>;
  pricePoints: PricePoint[];
  /** Assumptions a person entered (labelled as theirs). */
  assumptions?: { acvUsd?: number | null; shares?: Partial<Record<keyof typeof DEFAULT_SHARES, number>> | null } | null;
  context: {
    fragmentation: "highly_fragmented" | "fragmented" | "concentrated" | null;
    buyerRoles: string[];
    purchaseProcessKnown: boolean;
    regulatoryDocuments: number | null;
    regulatedIndustry: boolean;
    integrationsMentioned: boolean;
  };
}

export type Band = "low" | "moderate" | "high" | "unknown";
export interface Qualitative { band: Band; reasons: string[]; label: "heuristic" | "unknown" }

export interface Scenario { name: keyof typeof DEFAULT_SHARES; share: number; customers: number; revenueUsd: number; grossProfitUsd: { low: number; high: number } }

export interface Sizing {
  customers: { total: Fact<number>; serviceable: Fact<number> };
  acv: { valueUsd: number | null; source: "competitor_price" | "person_assumption" | "wtp_statement" | null; points: number; basis: string };
  tamUsd: Fact<number>;
  samUsd: Fact<number>;
  somScenarios: { scenarios: Scenario[]; basis: string; label: "assumption" } | null;
  grossMargin: { low: number; high: number; basis: string; label: "heuristic" };
  acquisitionDifficulty: Qualitative;
  timeToFirstRevenue: Qualitative;
  capitalRequirements: Qualitative;
  operationalComplexity: Qualitative;
  method: string;
  caveats: string[];
}

function pickAcv(points: PricePoint[], assumed: number | null | undefined): Sizing["acv"] {
  const account = (k: PricePoint["kind"]) => points.filter((p) => p.kind === k && !p.perSeat).map((p) => p.amountUsdPerYear);
  const comp = account("competitor_price");
  if (comp.length) return { valueUsd: median(comp), source: "competitor_price", points: comp.length, basis: `Median of ${comp.length} observed competitor account price(s), annualised. What competitors charge, not what this product could charge.` };
  if (assumed && assumed > 0) return { valueUsd: assumed, source: "person_assumption", points: 1, basis: "Annual contract value entered by a person as an assumption." };
  const wtp = account("wtp_statement");
  if (wtp.length) return { valueUsd: median(wtp), source: "wtp_statement", points: wtp.length, basis: `Median of ${wtp.length} price(s) stated in public sources (what someone says they pay or would pay), annualised. Untested.` };
  return { valueUsd: null, source: null, points: 0, basis: "Unknown: no competitor price, stated price or person's assumption. Revenue cannot be sized without one." };
}

const q = (band: Band, reasons: string[]): Qualitative => ({ band, reasons, label: band === "unknown" ? "unknown" : "heuristic" });

export function sizeOpportunity(i: SizingInputs): Sizing {
  const profile = PROFILES[i.profile];
  const acv = pickAcv(i.pricePoints, i.assumptions?.acvUsd);
  const caveats: string[] = [];
  const total = i.allEstablishments.value, serv = i.serviceableCustomers.value;
  const fact = (v: number | null, basis: string, label: Fact<number>["label"]): Fact<number> => ({ value: v, basis, label: v == null ? "unknown" : label, sources: v == null ? [] : i.serviceableCustomers.sources });

  const priceLabel = acv.source === "competitor_price" ? "deterministic" : "assumption";
  const tamUsd = total != null && acv.valueUsd != null
    ? fact(sig2(total * acv.valueUsd), `${total.toLocaleString("en-US")} establishments × $${Math.round(acv.valueUsd).toLocaleString("en-US")} ACV. Every establishment counted as a buyer: an upper bound, not a forecast.`, priceLabel)
    : fact(null, total == null ? "Customer count unknown." : acv.basis, "unknown");
  const samUsd = serv != null && acv.valueUsd != null
    ? fact(sig2(serv * acv.valueUsd), `${serv.toLocaleString("en-US")} serviceable establishments × $${Math.round(acv.valueUsd).toLocaleString("en-US")} ACV.`, priceLabel)
    : fact(null, serv == null ? "Serviceable customer count unknown." : acv.basis, "unknown");

  const shares = { ...DEFAULT_SHARES, ...(i.assumptions?.shares ?? {}) };
  const somScenarios = serv != null && acv.valueUsd != null ? {
    scenarios: (Object.keys(DEFAULT_SHARES) as (keyof typeof DEFAULT_SHARES)[]).map((name) => {
      const share = shares[name]; const customers = Math.round(serv * share); const revenueUsd = sig2(customers * acv.valueUsd!);
      return { name, share, customers, revenueUsd, grossProfitUsd: { low: sig2(revenueUsd * profile.grossMarginPlanning.low), high: sig2(revenueUsd * profile.grossMarginPlanning.high) } };
    }),
    basis: `Scenarios, not forecasts: the share of serviceable customers won within about three years is an assumption (${Object.entries(shares).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`).join(", ")}). Gross profit applies the ${profile.label} planning margin (${Math.round(profile.grossMarginPlanning.low * 100)}–${Math.round(profile.grossMarginPlanning.high * 100)}%, a rule of thumb).`,
    label: "assumption" as const,
  } : null;
  if (!somScenarios) caveats.push(acv.valueUsd == null ? "No evidenced price: revenue scenarios are not computed." : "No serviceable customer count: revenue scenarios are not computed.");
  if (acv.source === "wtp_statement") caveats.push("The price comes from public statements, not purchases or competitor prices.");
  if (acv.source === "person_assumption") caveats.push("The price is a person's assumption.");

  // Customer acquisition difficulty.
  const ar: string[] = []; let score = 0, known = 0;
  if (i.context.fragmentation) { known++; if (i.context.fragmentation === "highly_fragmented") { score += 1; ar.push("Customers are many small establishments: each sale is small and reaching them one by one is costly."); } else if (i.context.fragmentation === "concentrated") { score += 0.5; ar.push("Fewer, larger establishments: easier to list, longer sales cycles."); } else ar.push("Fragmented customer base: reachable through industry channels."); }
  if (acv.valueUsd != null) { known++; if (acv.valueUsd < 1000) { score += 1; ar.push(`Low ACV (~$${sig2(acv.valueUsd)}) needs self-serve acquisition: sales calls do not pay back.`); } else if (acv.valueUsd > 20000) { score += 1; ar.push(`High ACV (~$${sig2(acv.valueUsd)}) usually means a sales-led process with several approvers.`); } else ar.push("Mid-range ACV supports inside sales or founder-led selling."); }
  if (i.context.buyerRoles.length) { known++; ar.push(`Buyers named in the sources: ${i.context.buyerRoles.slice(0, 3).join(", ")}.`); } else ar.push("Who buys is unknown.");
  if (i.context.purchaseProcessKnown) ar.push("Sources mention trials, procurement or contracts.");
  if (profile.key === "marketplace") { score += 1; ar.push("A marketplace must acquire both sides."); known++; }
  const acquisitionDifficulty = known === 0 ? q("unknown", ar) : q(score >= 2 ? "high" : score >= 1 ? "moderate" : "low", ar);

  const reg = i.context.regulatedIndustry || (i.context.regulatoryDocuments ?? 0) >= 20;
  const t = profile.heuristics.time_to_first_revenue!;
  const timeToFirstRevenue = q(t.score >= 4 ? "low" : t.score >= 3 ? "moderate" : "high", [`${profile.label}: ${t.reason}`, ...(reg ? ["Regulated buyers add security and compliance review before a purchase."] : [])]);
  const c = profile.heuristics.capital_requirements!;
  const capitalRequirements = q(c.score >= 4 ? "low" : c.score >= 3 ? "moderate" : "high", [`${profile.label}: ${c.reason}`, "No paid infrastructure or purchases are assumed; capital here is mostly people's time."]);
  const d = profile.heuristics.development_complexity!;
  const opReasons = [`${profile.label}: ${d.reason}`];
  let opBand: Band = d.score >= 4 ? "low" : d.score >= 3 ? "moderate" : "high";
  if (reg) { opReasons.push("Regulation adds compliance work (data handling, audit trails)."); if (opBand === "low") opBand = "moderate"; else opBand = "high"; }
  if (i.context.integrationsMentioned) opReasons.push("Sources mention integrations with existing systems.");
  const operationalComplexity = q(opBand, opReasons);

  return {
    customers: { total: i.allEstablishments, serviceable: i.serviceableCustomers },
    acv: acv.valueUsd != null ? { ...acv, valueUsd: sig2(acv.valueUsd) } : acv,
    tamUsd, samUsd, somScenarios,
    grossMargin: { low: profile.grossMarginPlanning.low, high: profile.grossMarginPlanning.high, basis: `${profile.label}: ${profile.grossMarginPlanning.reason}`, label: "heuristic" },
    acquisitionDifficulty, timeToFirstRevenue, capitalRequirements, operationalComplexity,
    method: "Bottom-up: published establishment counts × an evidenced annual price. Top-down market-research figures are not used.",
    caveats: [...caveats, "Establishments are locations, not companies: multi-site businesses are counted once per site.", "Dollar figures are rounded to two significant figures; they are orders of magnitude, not estimates to plan a budget on."],
  };
}
