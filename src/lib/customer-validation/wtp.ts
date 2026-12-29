/**
 * Stage E — willingness-to-pay evaluation (pure).
 *
 * Grades commercial evidence on a ladder whose rungs are never merged:
 * survey interest < interview interest < stated WTP < letter of intent <
 * signed agreement < deposit < actual revenue. Interest and statements show
 * that someone SAID something; only the last four are commitments. The
 * system never creates commitments, invoices or payments; a person records
 * what happened, and an admin records commitments with a document reference.
 */
import type { Assessment } from "@/lib/market/assessment";
import { COMMERCIAL_KINDS, COMMERCIAL_LABELS, COMMITMENT_KINDS, commercialRank, type CommercialKind, type CommercialRecord, type InterviewRecord } from "./types";

export type WtpStrength = "none" | "public_statements_only" | "interest" | "stated" | "committed" | "paid";
export const WTP_STRENGTH_LABELS: Record<WtpStrength, string> = {
  none: "No evidence", public_statements_only: "Public statements only", interest: "Interest (not purchase intent)",
  stated: "Stated willingness to pay (unproven)", committed: "Written commitment", paid: "Money received",
};

export interface WtpFactor { key: string; label: string; value: string | null; basis: string; strength: "none" | "weak" | "moderate" | "strong" }

export interface WtpEvaluation {
  strength: WtpStrength;
  /** amountUsd: the amounts as recorded, summed; medianAnnualUsd: the median recurring amount per record, annualised (one-time amounts excluded). */
  ladder: { kind: CommercialKind; label: string; records: number; accounts: number; amountUsd: number | null; medianAnnualUsd: number | null; commitment: boolean }[];
  factors: WtpFactor[];
  existingSpend: { accounts: number; medianUsdPerYear: number | null };
  problemCost: { accounts: number; medianUsdPerYear: number | null };
  alternativesCost: { lowUsdPerYear: number | null; highUsdPerYear: number | null; basis: string };
  budget: { has: number; none: number; unknown: number };
  authority: { decisionMakers: number; interviewed: number };
  /** Annualised money actually received or contractually committed. */
  committedUsdPerYear: number;
  paidUsd: number;
  summary: string;
  caveats: string[];
}

const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const annual = (r: CommercialRecord) => (r.amountUsd == null ? 0 : r.period === "monthly" ? r.amountUsd * 12 : r.amountUsd);
const accounts = (xs: { accountLabel: string }[]) => new Set(xs.map((x) => x.accountLabel.trim().toLowerCase())).size;

export function evaluateWtp(interviews: InterviewRecord[], commercial: CommercialRecord[], a: Assessment | null): WtpEvaluation {
  const ladder = COMMERCIAL_KINDS.map((k) => {
    const xs = commercial.filter((r) => r.kind === k);
    const sum = xs.reduce((s, r) => s + (r.amountUsd ?? 0), 0);
    const recurring = xs.filter((r) => r.amountUsd != null && r.period !== "one_time").map(annual);
    return { kind: k, label: COMMERCIAL_LABELS[k], records: xs.length, accounts: accounts(xs), amountUsd: xs.some((r) => r.amountUsd != null) ? sum : null, medianAnnualUsd: median(recurring), commitment: COMMITMENT_KINDS.includes(k) };
  });
  const top = [...commercial].sort((x, y) => commercialRank(y.kind) - commercialRank(x.kind))[0]?.kind ?? null;
  const publicWtp = a?.demand.willingnessToPay.statements ?? 0;
  const strength: WtpStrength = !top ? (publicWtp ? "public_statements_only" : "none")
    : top === "deposit" || top === "revenue" ? "paid"
      : top === "letter_of_intent" || top === "signed_agreement" ? "committed"
        : top === "stated_wtp" ? "stated" : "interest";

  const spend = interviews.map((v) => v.existingSpendUsdPerYear).filter((n): n is number => n != null && n > 0);
  const cost = interviews.map((v) => v.problemCostUsdPerYear).filter((n): n is number => n != null && n > 0);
  const budget = { has: interviews.filter((v) => v.budget === "has_budget").length, none: interviews.filter((v) => v.budget === "no_budget").length, unknown: interviews.filter((v) => v.budget === "unknown").length };
  const dm = interviews.filter((v) => v.authority === "decision_maker").length;
  const pricing = a?.landscape.pricing;
  const committedUsdPerYear = commercial.filter((r) => r.kind === "signed_agreement" || r.kind === "revenue").reduce((s, r) => s + annual(r), 0);
  const paidUsd = commercial.filter((r) => (r.kind === "deposit" || r.kind === "revenue") && r.verified).reduce((s, r) => s + (r.amountUsd ?? 0), 0);
  const band = (n: number, strong: number, mod: number): WtpFactor["strength"] => (n >= strong ? "strong" : n >= mod ? "moderate" : n > 0 ? "weak" : "none");
  const usd = (n: number | null) => (n == null ? null : `$${Math.round(n).toLocaleString("en-US")}/yr`);
  const stated = commercial.filter((r) => r.kind === "stated_wtp");

  const factors: WtpFactor[] = [
    { key: "existing_spend", label: "Existing spending", value: usd(median(spend)), basis: spend.length ? `Median reported by ${spend.length} interview(s).` : "No interview reported current spend.", strength: band(spend.length, 5, 2) },
    { key: "problem_cost", label: "Cost of the problem", value: usd(median(cost)), basis: cost.length ? `Median estimate from ${cost.length} interview(s); an estimate, not an accounting figure.` : "Not estimated in any interview.", strength: band(cost.length, 5, 2) },
    { key: "alternatives_cost", label: "Cost of alternatives", value: pricing?.lowUsdPerYear != null ? `${usd(pricing.lowUsdPerYear)}–${usd(pricing.highUsdPerYear)}` : null, basis: pricing?.basis ?? "No competitor price observed.", strength: band(pricing?.comparable ?? 0, 3, 1) },
    { key: "budget", label: "Budget availability", value: interviews.length ? `${budget.has} of ${interviews.length} have budget` : null, basis: "From interviews.", strength: budget.has > budget.none ? band(budget.has, 5, 2) : budget.has ? "weak" : "none" },
    { key: "authority", label: "Purchasing authority", value: interviews.length ? `${dm} decision-maker(s) of ${interviews.length} interviewed` : null, basis: "From interviews.", strength: band(dm, 4, 2) },
    { key: "stated_wtp", label: "Stated willingness to pay", value: stated.length ? `${stated.length} statement(s) from ${accounts(stated)} account(s)` : publicWtp ? `${publicWtp} public statement(s)` : null, basis: "Statements are not purchases.", strength: stated.length ? "weak" : "none" },
    { key: "observed_wtp", label: "Observed willingness to pay", value: spend.length ? "Customers already pay for alternatives" : null, basis: "Current spending is observed behaviour; it is not spend on this product.", strength: band(spend.length, 5, 2) },
    { key: "commitments", label: "Paid commitments", value: ladder.filter((l) => l.commitment && l.records).map((l) => `${l.records} ${l.label.toLowerCase()}`).join(", ") || null, basis: "Recorded by an admin with a document reference.", strength: committedUsdPerYear > 0 || paidUsd > 0 ? "strong" : ladder.some((l) => l.commitment && l.records) ? "moderate" : "none" },
  ];

  const caveats = [
    "Survey and interview interest are not purchase intent; stated willingness to pay is not a purchase.",
    ...(strength === "public_statements_only" ? ["Willingness to pay rests on public statements only: nothing has been tested with a customer."] : []),
    ...(commercial.some((r) => COMMITMENT_KINDS.includes(r.kind) && !r.verified) ? ["Some commitments are recorded but not yet verified against the document."] : []),
  ];
  return {
    strength, ladder, factors,
    existingSpend: { accounts: accounts(interviews.filter((v) => (v.existingSpendUsdPerYear ?? 0) > 0)), medianUsdPerYear: median(spend) },
    problemCost: { accounts: accounts(interviews.filter((v) => (v.problemCostUsdPerYear ?? 0) > 0)), medianUsdPerYear: median(cost) },
    alternativesCost: { lowUsdPerYear: pricing?.lowUsdPerYear ?? null, highUsdPerYear: pricing?.highUsdPerYear ?? null, basis: pricing?.basis ?? "No competitor price observed." },
    budget, authority: { decisionMakers: dm, interviewed: interviews.length },
    committedUsdPerYear, paidUsd,
    summary: `${WTP_STRENGTH_LABELS[strength]}.${top ? ` Strongest record: ${COMMERCIAL_LABELS[top].toLowerCase()}.` : ""}${paidUsd ? ` $${Math.round(paidUsd).toLocaleString("en-US")} received (verified).` : ""}`,
    caveats,
  };
}

/** A 1–5 score for the comparison matrix. Stated interest alone never scores above 2. */
export function wtpScore(e: WtpEvaluation): number | null {
  switch (e.strength) {
    case "paid": return 5;
    case "committed": return 4;
    case "stated": return e.existingSpend.accounts >= 3 ? 3 : 2;
    case "interest": return e.existingSpend.accounts >= 3 ? 2.5 : 2;
    case "public_statements_only": return 1.5;
    default: return e.existingSpend.accounts >= 3 ? 2 : null;
  }
}
