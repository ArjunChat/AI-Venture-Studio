/**
 * Revenue and Unit Economics Engine (pure, deterministic).
 *
 * Every number comes from an input a person entered. A missing input is
 * reported as missing — never defaulted, estimated or borrowed from a
 * benchmark — and every metric that depends on it is shown as "needs input".
 * Every metric carries its formula. Outputs are PROJECTIONS, never results.
 */
import { z } from "zod";

export const REVENUE_MODEL_TYPES = [
  { value: "subscription", label: "Subscription", recurring: true, description: "A fixed price per customer per month." },
  { value: "one_time", label: "One-time purchase", recurring: false, description: "Customers pay per purchase; no recurring revenue." },
  { value: "usage_based", label: "Usage-based", recurring: true, description: "Customers pay per unit used each month." },
  { value: "transaction_fee", label: "Transaction fees", recurring: true, description: "A % fee on each transaction a customer processes." },
  { value: "marketplace_commission", label: "Marketplace commission", recurring: true, description: "A take rate on orders between buyers and sellers (customers = active buyers)." },
  { value: "service", label: "Service revenue (retainer)", recurring: true, description: "A monthly fee per client; delivery capacity may limit growth." },
  { value: "hybrid", label: "Hybrid (subscription + usage)", recurring: true, description: "A base subscription plus usage, optionally plus transaction fees." },
] as const;
export type RevenueModelType = (typeof REVENUE_MODEL_TYPES)[number]["value"];

export function isRevenueModelType(v: unknown): v is RevenueModelType {
  return typeof v === "string" && REVENUE_MODEL_TYPES.some((m) => m.value === v);
}
export function revenueModelLabel(v: string | null | undefined) {
  return REVENUE_MODEL_TYPES.find((m) => m.value === v)?.label ?? "—";
}

export const INPUT_DEFS = {
  pricePerMonth: { label: "Price per customer per month", unit: "usd", max: 1_000_000 },
  pricePerPurchase: { label: "Price per purchase", unit: "usd", max: 10_000_000 },
  purchasesPerCustomer: { label: "Purchases per customer (lifetime)", unit: "count", max: 10_000 },
  pricePerUnit: { label: "Price per usage unit", unit: "usd", max: 1_000_000 },
  unitsPerCustomerPerMonth: { label: "Usage units per customer per month", unit: "count", max: 100_000_000 },
  avgTransactionValue: { label: "Average transaction value", unit: "usd", max: 100_000_000 },
  feePct: { label: "Transaction fee", unit: "pct", max: 100 },
  transactionsPerCustomerPerMonth: { label: "Transactions per customer per month", unit: "count", max: 10_000_000 },
  avgOrderValue: { label: "Average order value (GMV per order)", unit: "usd", max: 100_000_000 },
  takeRatePct: { label: "Take rate", unit: "pct", max: 100 },
  ordersPerBuyerPerMonth: { label: "Orders per active buyer per month", unit: "count", max: 100_000 },
  monthlyFeePerClient: { label: "Monthly fee per client", unit: "usd", max: 10_000_000 },
  deliveryCapacityClients: { label: "Delivery capacity (max clients)", unit: "count", max: 1_000_000 },
  startingCustomers: { label: "Customers at start", unit: "count", max: 100_000_000 },
  newCustomersPerMonth: { label: "New customers per month", unit: "count", max: 10_000_000 },
  monthlyChurnPct: { label: "Monthly churn", unit: "pct", max: 100 },
  grossMarginPct: { label: "Gross margin", unit: "pct", max: 100 },
  cacUsd: { label: "Customer acquisition cost (CAC)", unit: "usd", max: 10_000_000 },
  fixedCostsPerMonth: { label: "Fixed operating costs per month", unit: "usd", max: 100_000_000 },
} as const;
export type InputKey = keyof typeof INPUT_DEFS;
export const INPUT_KEYS = Object.keys(INPUT_DEFS) as InputKey[];

const COMMON_RECURRING: InputKey[] = ["startingCustomers", "newCustomersPerMonth", "monthlyChurnPct", "grossMarginPct", "cacUsd", "fixedCostsPerMonth"];

/** Inputs each model needs (required) and may use (optional). */
export const MODEL_INPUTS: Record<RevenueModelType, { required: InputKey[]; optional: InputKey[] }> = {
  subscription: { required: ["pricePerMonth", ...COMMON_RECURRING], optional: [] },
  one_time: { required: ["pricePerPurchase", "purchasesPerCustomer", "newCustomersPerMonth", "grossMarginPct", "cacUsd", "fixedCostsPerMonth"], optional: [] },
  usage_based: { required: ["pricePerUnit", "unitsPerCustomerPerMonth", ...COMMON_RECURRING], optional: [] },
  transaction_fee: { required: ["avgTransactionValue", "feePct", "transactionsPerCustomerPerMonth", ...COMMON_RECURRING], optional: [] },
  marketplace_commission: { required: ["avgOrderValue", "takeRatePct", "ordersPerBuyerPerMonth", ...COMMON_RECURRING], optional: [] },
  service: { required: ["monthlyFeePerClient", ...COMMON_RECURRING], optional: ["deliveryCapacityClients"] },
  hybrid: { required: ["pricePerMonth", "pricePerUnit", "unitsPerCustomerPerMonth", ...COMMON_RECURRING], optional: ["avgTransactionValue", "feePct", "transactionsPerCustomerPerMonth"] },
};

export const SCENARIOS = [
  { value: "conservative", label: "Conservative" },
  { value: "base", label: "Base" },
  { value: "optimistic", label: "Optimistic" },
] as const;
export type ScenarioKey = (typeof SCENARIOS)[number]["value"];

export type InputValues = Partial<Record<InputKey, number | null>>;

export interface RevenueModelInput {
  modelType: RevenueModelType;
  /** Months to project (6–60). A modelling parameter, not a financial input. */
  horizonMonths: number;
  /** Base values. Conservative/optimistic values left blank use the base value, and are reported as inherited. */
  scenarios: { base: InputValues; conservative?: InputValues; optimistic?: InputValues };
}

const num = z.union([z.coerce.number().finite().min(0), z.null()]).optional();
const values = z.object(Object.fromEntries(INPUT_KEYS.map((k) => [k, num])) as Record<InputKey, typeof num>).partial();
export const revenueModelInputSchema = z.object({
  modelType: z.enum(REVENUE_MODEL_TYPES.map((m) => m.value) as [RevenueModelType, ...RevenueModelType[]]),
  horizonMonths: z.coerce.number().int().min(6).max(60),
  scenarios: z.object({ base: values, conservative: values.optional(), optimistic: values.optional() }),
});

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------
export interface Metric {
  key: string;
  label: string;
  value: number | null;
  unit: "usd" | "pct" | "months" | "ratio" | "count";
  formula: string;
  /** Inputs that must be entered before this metric can be computed. */
  missing: InputKey[];
  /** Why the metric does not apply to this model (e.g. ARR for one-time sales). */
  notApplicable?: string;
  note?: string;
}

export interface MonthRow {
  month: number;
  customers: number;
  newCustomers: number;
  revenue: number;
  grossProfit: number;
  acquisitionSpend: number;
  contribution: number;
  fixedCosts: number;
  operatingProfit: number;
  cumulativeCash: number;
}

export interface ScenarioResult {
  scenario: ScenarioKey;
  inputs: InputValues;
  inheritedFromBase: InputKey[];
  missing: InputKey[];
  metrics: Metric[];
  /** Month-by-month projection; empty when inputs are missing. */
  projection: MonthRow[];
  warnings: string[];
}

export interface RevenueAnalysis {
  modelType: RevenueModelType;
  horizonMonths: number;
  scenarios: ScenarioResult[];
  /** Inputs missing in the base scenario. */
  missingInputs: InputKey[];
  label: string;
  assumptions: string[];
}

export const PROJECTION_LABEL = "Projection computed from the inputs shown. These are not actual results.";

const r2 = (n: number) => Math.round(n * 100) / 100;
const present = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function inputWarnings(v: InputValues): string[] {
  const w: string[] = [];
  for (const k of INPUT_KEYS) {
    const x = v[k];
    if (present(x) && x > INPUT_DEFS[k].max) w.push(`${INPUT_DEFS[k].label} is above the allowed maximum.`);
  }
  if (present(v.monthlyChurnPct) && v.monthlyChurnPct > 10) w.push("Monthly churn above 10% means customers stay under a year on average.");
  if (present(v.grossMarginPct) && v.grossMarginPct > 95) w.push("Gross margin above 95% is unusual: check delivery, hosting and payment costs.");
  if (present(v.purchasesPerCustomer) && v.purchasesPerCustomer < 1) w.push("Purchases per customer should be at least 1.");
  return w;
}

/** Revenue per customer per month (recurring models), with its formula. */
function arpa(type: RevenueModelType, v: InputValues): { value: number | null; formula: string; missing: InputKey[] } {
  const need = (keys: InputKey[]) => keys.filter((k) => !present(v[k]));
  switch (type) {
    case "subscription": return { value: present(v.pricePerMonth) ? v.pricePerMonth : null, formula: "price per month", missing: need(["pricePerMonth"]) };
    case "usage_based": {
      const m = need(["pricePerUnit", "unitsPerCustomerPerMonth"]);
      return { value: m.length ? null : v.pricePerUnit! * v.unitsPerCustomerPerMonth!, formula: "price per unit × units per customer per month", missing: m };
    }
    case "transaction_fee": {
      const m = need(["avgTransactionValue", "feePct", "transactionsPerCustomerPerMonth"]);
      return { value: m.length ? null : v.avgTransactionValue! * (v.feePct! / 100) * v.transactionsPerCustomerPerMonth!, formula: "average transaction value × fee % × transactions per customer per month", missing: m };
    }
    case "marketplace_commission": {
      const m = need(["avgOrderValue", "takeRatePct", "ordersPerBuyerPerMonth"]);
      return { value: m.length ? null : v.avgOrderValue! * (v.takeRatePct! / 100) * v.ordersPerBuyerPerMonth!, formula: "average order value × take rate × orders per buyer per month", missing: m };
    }
    case "service": return { value: present(v.monthlyFeePerClient) ? v.monthlyFeePerClient : null, formula: "monthly fee per client", missing: need(["monthlyFeePerClient"]) };
    case "hybrid": {
      const m = need(["pricePerMonth", "pricePerUnit", "unitsPerCustomerPerMonth"]);
      const txKeys: InputKey[] = ["avgTransactionValue", "feePct", "transactionsPerCustomerPerMonth"];
      const txEntered = txKeys.filter((k) => present(v[k]));
      if (txEntered.length > 0 && txEntered.length < 3) m.push(...txKeys.filter((k) => !present(v[k])));
      const tx = txEntered.length === 3 ? v.avgTransactionValue! * (v.feePct! / 100) * v.transactionsPerCustomerPerMonth! : 0;
      return {
        value: m.length ? null : v.pricePerMonth! + v.pricePerUnit! * v.unitsPerCustomerPerMonth! + tx,
        formula: `price per month + price per unit × units per month${txEntered.length === 3 ? " + transaction value × fee % × transactions per month" : ""}`,
        missing: m,
      };
    }
    case "one_time": return { value: null, formula: "not recurring", missing: [] };
  }
}

function metric(key: string, label: string, unit: Metric["unit"], formula: string, deps: InputKey[], v: InputValues, compute: () => number | null, extra: Partial<Metric> = {}): Metric {
  const missing = deps.filter((k) => !present(v[k]));
  const value = missing.length ? null : compute();
  return { key, label, unit, formula, missing, value: value == null || !Number.isFinite(value) ? null : r2(value), ...extra };
}

function analyzeScenario(type: RevenueModelType, horizon: number, scenario: ScenarioKey, v: InputValues, inherited: InputKey[]): ScenarioResult {
  const { required } = MODEL_INPUTS[type];
  const missing = required.filter((k) => !present(v[k]));
  const recurring = REVENUE_MODEL_TYPES.find((m) => m.value === type)!.recurring;
  const warnings = inputWarnings(v);
  const metrics: Metric[] = [];
  const gm = present(v.grossMarginPct) ? v.grossMarginPct / 100 : null;
  const churn = present(v.monthlyChurnPct) ? v.monthlyChurnPct / 100 : null;

  if (recurring) {
    const a = arpa(type, v);
    const arpaDeps = MODEL_INPUTS[type].required.filter((k) => !COMMON_RECURRING.includes(k));
    metrics.push({ key: "arpa", label: "Average revenue per customer (monthly)", unit: "usd", formula: a.formula, missing: a.missing, value: a.value == null ? null : r2(a.value) });
    const A = a.value;
    const lifetimeMonths = churn != null && churn > 0 ? 1 / churn : null;
    metrics.push(metric("churn", "Monthly churn", "pct", "entered", ["monthlyChurnPct"], v, () => v.monthlyChurnPct!));
    metrics.push(metric("retention12", "12-month customer retention", "pct", "(1 − monthly churn)¹² × 100", ["monthlyChurnPct"], v, () => Math.pow(1 - churn!, 12) * 100));
    metrics.push(metric("lifetime", "Average customer lifetime", "months", "1 ÷ monthly churn", ["monthlyChurnPct"], v, () => lifetimeMonths, churn === 0 ? { note: "0% churn: lifetime is unbounded." } : {}));
    metrics.push(metric("grossMargin", "Gross margin", "pct", "entered", ["grossMarginPct"], v, () => v.grossMarginPct!));
    metrics.push(metric("cac", "CAC", "usd", "entered", ["cacUsd"], v, () => v.cacUsd!));
    const ltvDeps = [...arpaDeps, "grossMarginPct", "monthlyChurnPct"] as InputKey[];
    const ltvNote = churn === 0 ? `0% churn: LTV is limited to the ${horizon}-month horizon.` : undefined;
    const ltv = A != null && gm != null && churn != null ? (churn > 0 ? (A * gm) / churn : A * gm * horizon) : null;
    metrics.push(metric("ltv", "Customer lifetime value (gross profit)", "usd", churn === 0 ? "ARPA × gross margin × horizon months" : "ARPA × gross margin ÷ monthly churn", ltvDeps, v, () => ltv, ltvNote ? { note: ltvNote } : {}));
    metrics.push(metric("ltvToCac", "LTV / CAC", "ratio", "LTV ÷ CAC", [...ltvDeps, "cacUsd"], v, () => (v.cacUsd! > 0 && ltv != null ? ltv / v.cacUsd! : null),
      present(v.cacUsd) && v.cacUsd === 0 ? { note: "CAC of $0 entered: ratio undefined." } : {}));
    metrics.push(metric("payback", "CAC payback period", "months", "CAC ÷ (ARPA × gross margin)", [...arpaDeps, "grossMarginPct", "cacUsd"], v, () => (A != null && gm != null && A * gm > 0 ? v.cacUsd! / (A * gm) : null)));
    metrics.push(metric("contributionPerCustomer", "Lifetime contribution per customer", "usd", "LTV − CAC", [...ltvDeps, "cacUsd"], v, () => (ltv != null ? ltv - v.cacUsd! : null)));
    metrics.push(metric("breakEvenRevenue", "Break-even revenue (monthly)", "usd", "fixed costs ÷ gross margin (excludes acquisition spend)", ["fixedCostsPerMonth", "grossMarginPct"], v, () => (gm! > 0 ? v.fixedCostsPerMonth! / gm! : null)));
    metrics.push(metric("breakEvenCustomers", "Break-even customers", "count", "ceil(break-even revenue ÷ ARPA)", [...arpaDeps, "fixedCostsPerMonth", "grossMarginPct"], v, () => (A != null && A > 0 && gm! > 0 ? Math.ceil(v.fixedCostsPerMonth! / gm! / A) : null)));
    if (type === "marketplace_commission") {
      metrics.push(metric("gmvPerBuyer", "GMV per active buyer (monthly)", "usd", "average order value × orders per buyer per month", ["avgOrderValue", "ordersPerBuyerPerMonth"], v, () => v.avgOrderValue! * v.ordersPerBuyerPerMonth!));
    }
  } else {
    // One-time purchases.
    const deps: InputKey[] = ["pricePerPurchase", "purchasesPerCustomer"];
    metrics.push(metric("revenuePerCustomer", "Revenue per customer (lifetime)", "usd", "price per purchase × purchases per customer", deps, v, () => v.pricePerPurchase! * v.purchasesPerCustomer!));
    metrics.push(metric("grossMargin", "Gross margin", "pct", "entered", ["grossMarginPct"], v, () => v.grossMarginPct!));
    metrics.push(metric("cac", "CAC", "usd", "entered", ["cacUsd"], v, () => v.cacUsd!));
    const ltvDeps: InputKey[] = [...deps, "grossMarginPct"];
    metrics.push(metric("ltv", "Customer lifetime value (gross profit)", "usd", "price × purchases per customer × gross margin", ltvDeps, v, () => v.pricePerPurchase! * v.purchasesPerCustomer! * gm!));
    metrics.push(metric("ltvToCac", "LTV / CAC", "ratio", "LTV ÷ CAC", [...ltvDeps, "cacUsd"], v, () => (v.cacUsd! > 0 ? (v.pricePerPurchase! * v.purchasesPerCustomer! * gm!) / v.cacUsd! : null)));
    metrics.push(metric("firstPurchaseContribution", "Contribution on first purchase", "usd", "price × gross margin − CAC", ["pricePerPurchase", "grossMarginPct", "cacUsd"], v, () => v.pricePerPurchase! * gm! - v.cacUsd!));
    metrics.push(metric("contributionPerCustomer", "Lifetime contribution per customer", "usd", "LTV − CAC", [...ltvDeps, "cacUsd"], v, () => v.pricePerPurchase! * v.purchasesPerCustomer! * gm! - v.cacUsd!));
    metrics.push(metric("breakEvenRevenue", "Break-even revenue (monthly)", "usd", "fixed costs ÷ gross margin (excludes acquisition spend)", ["fixedCostsPerMonth", "grossMarginPct"], v, () => (gm! > 0 ? v.fixedCostsPerMonth! / gm! : null)));
    for (const [key, label] of [["mrr", "MRR"], ["arr", "ARR"], ["churn", "Monthly churn"], ["payback", "CAC payback period"]] as const) {
      metrics.push({ key, label, unit: key === "payback" ? "months" : key === "churn" ? "pct" : "usd", value: null, formula: "—", missing: [], notApplicable: "One-time purchases have no recurring revenue." });
    }
  }

  // Month-by-month projection: only when every required input is present.
  const projection: MonthRow[] = [];
  if (missing.length === 0) {
    const A = recurring ? arpa(type, v).value ?? 0 : 0;
    const cap = type === "service" && present(v.deliveryCapacityClients) ? v.deliveryCapacityClients : null;
    let customers = recurring ? v.startingCustomers! : 0;
    let cumulative = 0;
    for (let m = 1; m <= horizon; m++) {
      let added = v.newCustomersPerMonth!;
      let revenue: number;
      if (recurring) {
        const retained = customers * (1 - churn!);
        if (cap != null && retained + added > cap) added = Math.max(0, cap - retained);
        customers = retained + added;
        revenue = customers * A;
      } else {
        customers += added;
        revenue = added * v.pricePerPurchase! * v.purchasesPerCustomer!;
      }
      const grossProfit = revenue * gm!;
      const acquisitionSpend = added * v.cacUsd!;
      const contribution = grossProfit - acquisitionSpend;
      const operatingProfit = contribution - v.fixedCostsPerMonth!;
      cumulative += operatingProfit;
      projection.push({
        month: m, customers: r2(customers), newCustomers: r2(added), revenue: r2(revenue), grossProfit: r2(grossProfit), acquisitionSpend: r2(acquisitionSpend),
        contribution: r2(contribution), fixedCosts: r2(v.fixedCostsPerMonth!), operatingProfit: r2(operatingProfit), cumulativeCash: r2(cumulative),
      });
    }
    if (cap != null && projection.some((p) => p.customers >= cap)) warnings.push("Growth is limited by delivery capacity in this scenario.");
    if (!recurring) warnings.push("One-time model: each customer's lifetime purchases are counted in the month they are acquired (a simplification).");
  }
  const last = projection.at(-1);
  const deps = missing;
  const fromProjection = (key: string, label: string, unit: Metric["unit"], formula: string, value: number | null, extra: Partial<Metric> = {}): Metric =>
    ({ key, label, unit, formula, missing: deps, value: value == null ? null : r2(value), ...extra });
  if (recurring) {
    metrics.unshift(
      fromProjection("mrr", `MRR (month ${horizon})`, "usd", "customers × ARPA in the final month", last ? last.revenue : null),
      fromProjection("arr", `ARR run-rate (month ${horizon})`, "usd", "MRR × 12", last ? last.revenue * 12 : null),
    );
  }
  const firstProfitable = projection.find((p) => p.operatingProfit >= 0);
  const minCash = projection.length ? Math.min(0, ...projection.map((p) => p.cumulativeCash)) : null;
  metrics.push(
    fromProjection("totalRevenue", `Revenue over ${horizon} months`, "usd", "Σ monthly revenue", projection.length ? projection.reduce((s, p) => s + p.revenue, 0) : null),
    fromProjection("contributionMargin", `Contribution margin (month ${horizon})`, "pct", "(gross profit − acquisition spend) ÷ revenue", last && last.revenue > 0 ? (last.contribution / last.revenue) * 100 : null),
    fromProjection("endingCustomers", `Customers (month ${horizon})`, "count", "starting + new − churned, each month", last ? last.customers : null),
    fromProjection("breakEvenMonth", "First month with operating profit ≥ 0", "months", "first month where gross profit − acquisition spend − fixed costs ≥ 0", projection.length ? (firstProfitable?.month ?? null) : null,
      projection.length && !firstProfitable ? { note: `Not reached within ${horizon} months.` } : {}),
    fromProjection("capitalRequired", "Capital required (peak cumulative loss)", "usd", "− min(cumulative operating profit, 0)", minCash == null ? null : -minCash),
  );

  const get = (k: string) => metrics.find((m) => m.key === k)?.value ?? null;
  const ratio = get("ltvToCac");
  if (ratio != null && ratio < 1) warnings.push("LTV/CAC below 1: each customer costs more to acquire than it returns.");
  else if (ratio != null && ratio < 3) warnings.push("LTV/CAC below 3: acquisition efficiency is thin.");
  const payback = get("payback");
  if (payback != null && payback > 24) warnings.push("CAC payback above 24 months ties up a lot of capital.");

  return { scenario, inputs: v, inheritedFromBase: inherited, missing, metrics, projection, warnings };
}

export function analyzeRevenueModel(input: RevenueModelInput): RevenueAnalysis {
  const horizon = Math.min(60, Math.max(6, Math.floor(input.horizonMonths || 24)));
  const keys = [...MODEL_INPUTS[input.modelType].required, ...MODEL_INPUTS[input.modelType].optional];
  const base = Object.fromEntries(keys.map((k) => [k, present(input.scenarios.base[k]) ? input.scenarios.base[k] : null])) as InputValues;
  const scenarios: ScenarioResult[] = SCENARIOS.map(({ value: s }) => {
    if (s === "base") return analyzeScenario(input.modelType, horizon, s, base, []);
    const own = input.scenarios[s] ?? {};
    const inherited: InputKey[] = [];
    const v = Object.fromEntries(keys.map((k) => {
      if (present(own[k])) return [k, own[k]];
      if (present(base[k])) inherited.push(k);
      return [k, base[k] ?? null];
    })) as InputValues;
    return analyzeScenario(input.modelType, horizon, s, v, inherited);
  });
  const baseResult = scenarios.find((s) => s.scenario === "base")!;
  return {
    modelType: input.modelType, horizonMonths: horizon, scenarios, missingInputs: baseResult.missing, label: PROJECTION_LABEL,
    assumptions: [
      "New customers count as paying for the full month they join.",
      "Churn, prices, margin, CAC and fixed costs stay constant across the horizon.",
      "Break-even revenue covers fixed costs only; acquisition spend is shown separately.",
      "No taxes, financing costs, refunds or payment timing are modelled.",
    ],
  };
}

/** Base-scenario metric by key, or null. */
export function baseMetric(a: RevenueAnalysis, key: string): number | null {
  return a.scenarios.find((s) => s.scenario === "base")?.metrics.find((m) => m.key === key)?.value ?? null;
}
