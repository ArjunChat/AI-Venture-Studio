import { describe, expect, it } from "vitest";
import { normalizeBasis, summarizeBasis } from "@/lib/gtm/basis";
import {
  draftCustomerProfile, EMPTY_PROFILE, mergeDraft, prioritizeSegments, PROFILE_REQUIREMENTS, reviewCustomerProfile, scoreSegment, type CustomerProfile,
} from "@/lib/gtm/customer";
import { CHANNELS, CHANNEL_CRITERION_KEYS, channelFit, channelWeights, rankChannels, scoreChannel, suggestedChannels } from "@/lib/gtm/channels";
import { calculateCommission, compensationSchema, describeCompensation, draftCommissionProposal } from "@/lib/gtm/commissions";
import { analyzeRevenueModel, baseMetric, MODEL_INPUTS, PROJECTION_LABEL, REVENUE_MODEL_TYPES, revenueModelInputSchema, type InputValues } from "@/lib/gtm/revenue";
import {
  defaultFunnel, defaultKpis, draftGtmStrategy, EMPTY_STRATEGY, funnelRequirements, mergeStrategy, PLAYBOOKS, requiredSections, validateGtmStrategy, type GtmStrategy,
} from "@/lib/gtm/strategy";
import {
  growthApprovalRequirement, growthExperimentSchema, growthTemplate, planGrowthExperiments, prioritizeExperiment, rankExperiments, GROWTH_TRANSITIONS,
} from "@/lib/gtm/growth";
import { comparePortfolio, ventureGrowthProfile, PORTFOLIO_CAVEAT, type VentureGrowthInput } from "@/lib/gtm/portfolio";
import { GTM_AGENTS, GTM_AGENT_RULES, GTM_RUN_DISCLAIMER } from "@/lib/gtm/agents";
import { customerProfileSchema, kpisSchema, partnerSchema, strategySchema } from "@/lib/gtm/schemas";
import { BUSINESS_MODELS } from "@/lib/intelligence/business-models";

const SRC = "https://example.org/interviews";
const EVID = "6f1c1c1e-1111-4a4a-8b8b-0123456789ab";

// ---------------------------------------------------------------------------
describe("basis", () => {
  it("downgrades research-backed items without a source", () => {
    expect(normalizeBasis({ basis: "research_backed", sources: [] })).toMatchObject({ basis: "assumption", downgraded: true });
    expect(normalizeBasis({ basis: "research_backed", sources: ["not a url"] }).basis).toBe("assumption");
    expect(normalizeBasis({ basis: "research_backed", sources: [SRC] }).basis).toBe("research_backed");
    expect(normalizeBasis({ basis: "research_backed", sources: [EVID] }).basis).toBe("research_backed");
  });
  it("summarises shares", () => {
    const s = summarizeBasis([{ basis: "research_backed", sources: [SRC] }, { basis: "assumption" }, { basis: "hypothesis" }, { basis: "research_backed" }]);
    expect(s).toMatchObject({ total: 4, researchBacked: 1, assumptions: 2, hypotheses: 1 });
    expect(s.researchBackedShare).toBe(0.25);
    expect(summarizeBasis([]).researchBackedShare).toBeNull();
  });
});

// ---------------------------------------------------------------------------
describe("customer segmentation", () => {
  it("scores a segment only with at least two factors", () => {
    expect(scoreSegment({ name: "A", basis: "assumption", painSeverity: 5, reachability: 3, willingnessToPay: 4 }).score).toBe(4);
    const one = scoreSegment({ name: "B", basis: "assumption", painSeverity: 5 });
    expect(one.score).toBeNull();
    expect(one.missing).toEqual(["reachability", "willingnessToPay"]);
  });
  it("ranks scored segments first, keeping order for unscored", () => {
    const r = prioritizeSegments([
      { name: "unscored", basis: "assumption" },
      { name: "low", basis: "assumption", painSeverity: 2, reachability: 2 },
      { name: "high", basis: "assumption", painSeverity: 5, reachability: 4, willingnessToPay: 5 },
    ]);
    expect(r.map((s) => s.name)).toEqual(["high", "low", "unscored"]);
  });
});

describe("ICP generation and profile review", () => {
  const input = {
    businessModel: "b2b_saas" as const,
    targetCustomer: "Operations managers at 20–200 person logistics companies",
    customerSegments: "Freight brokers\nWarehouse operators; Last-mile carriers",
    problemStatement: "Dispatchers re-key orders from email into three systems",
    evidence: [
      { id: EVID, category: "customer_interview", status: "unverified_claim", sourceUrl: SRC, title: "Interview" },
      { id: "x", category: "market_research", status: "verified_fact", sourceUrl: SRC, title: "Report" },
    ],
    competitors: [{ name: "LegacyTMS", type: "direct", weaknesses: "Slow, no email parsing", website: "https://legacy.example" }],
  };

  it("drafts from records only, labelling non-sourced items", () => {
    const p = draftCustomerProfile(input);
    expect(p.icp?.description).toBe(input.targetCustomer);
    expect(p.icp?.basis).toBe("assumption");
    expect(p.segments.map((s) => s.name)).toEqual(["Freight brokers", "Warehouse operators", "Last-mile carriers"]);
    // Pain is research-backed only because sourced interview evidence exists — and it cites that evidence.
    expect(p.pains[0]).toMatchObject({ basis: "research_backed", sources: [EVID] });
    // B2B needs the buying committee: decision-maker, economic buyer, end user, all hypotheses.
    expect(p.stakeholders.map((s) => s.kind)).toEqual(["decision_maker", "economic_buyer", "end_user"]);
    expect(p.stakeholders.every((s) => s.basis === "hypothesis")).toBe(true);
    // Never invents prices.
    expect(p.wtp).toEqual([]);
    expect(p.alternatives.some((a) => a.kind === "do_nothing")).toBe(true);
    expect(p.alternatives[0]).toMatchObject({ name: "LegacyTMS", kind: "direct_competitor", basis: "assumption" });
  });

  it("does not mark pains research-backed without sourced customer evidence", () => {
    const p = draftCustomerProfile({ ...input, evidence: [{ id: EVID, category: "customer_interview", status: "assumption", sourceUrl: null, title: "x" }] });
    expect(p.pains[0].basis).toBe("assumption");
  });

  it("requires both sides for a marketplace and the committee for B2B", () => {
    expect(PROFILE_REQUIREMENTS.marketplace.sides).toEqual(["demand", "supply"]);
    const mkt = reviewCustomerProfile({ ...EMPTY_PROFILE, segments: [{ name: "Buyers", side: "demand", basis: "assumption" }] }, "marketplace");
    expect(mkt.gaps.some((g) => g.message.includes("supply side"))).toBe(true);
    expect(mkt.gaps.some((g) => g.message.includes("demand side") && g.section === "segments")).toBe(false);
    const b2b = reviewCustomerProfile(EMPTY_PROFILE, "b2b_saas");
    expect(b2b.gaps.filter((g) => g.section === "stakeholders")).toHaveLength(3);
    const micro = reviewCustomerProfile(EMPTY_PROFILE, "micro_saas");
    expect(micro.gaps.filter((g) => g.section === "stakeholders")).toHaveLength(1);
  });

  it("reports completeness, missing WTP prices and absent research", () => {
    const p = draftCustomerProfile(input);
    const r = reviewCustomerProfile({ ...p, wtp: [{ segment: "Freight brokers", statement: "Will pay per dispatcher", basis: "hypothesis" }] }, "b2b_saas");
    expect(r.completeness).toBeGreaterThan(0.5);
    expect(r.completeness).toBeLessThan(1); // personas missing
    expect(r.warnings.some((w) => w.includes("no price range"))).toBe(true);
    const unsourced = reviewCustomerProfile({ ...EMPTY_PROFILE, pains: [{ text: "x", basis: "research_backed" }] }, "other");
    expect(unsourced.warnings.some((w) => w.includes("no source"))).toBe(true);
    expect(unsourced.warnings.some((w) => w.includes("Nothing in this profile is research-backed"))).toBe(true);
  });

  it("merges drafts into empty sections only", () => {
    const human: CustomerProfile = { ...EMPTY_PROFILE, pains: [{ text: "Written by a person", basis: "research_backed", sources: [SRC] }] };
    const { profile, filled } = mergeDraft(human, draftCustomerProfile(input));
    expect(profile.pains).toEqual(human.pains);
    expect(filled).not.toContain("pains");
    expect(filled).toContain("icp");
  });

  it("validates the stored profile shape", () => {
    expect(customerProfileSchema.safeParse(draftCustomerProfile(input)).success).toBe(true);
    expect(customerProfileSchema.safeParse({ segments: [{ name: "x", painSeverity: 9, basis: "assumption" }] }).success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe("GTM strategy", () => {
  it("uses different playbooks per business model", () => {
    expect(requiredSections("marketplace")).toEqual(expect.arrayContaining(["liquidity_strategy", "supply_acquisition"]));
    expect(requiredSections("service_business")).toContain("capacity_plan");
    expect(requiredSections("micro_saas")).not.toContain("sales_process");
    expect(PLAYBOOKS.marketplace.pricingApproaches).toContain("take_rate");
    expect(PLAYBOOKS.service_business.pricingApproaches).not.toContain("freemium");
    const motions = new Set(BUSINESS_MODELS.map((m) => PLAYBOOKS[m.value].motion));
    expect(motions.size).toBeGreaterThanOrEqual(6);
  });

  it("validates missing sections, pillars, pricing and channels", () => {
    const empty = validateGtmStrategy(EMPTY_STRATEGY, "b2b_saas");
    expect(empty.completeness).toBe(0);
    expect(empty.errors.map((e) => e.section)).toEqual(expect.arrayContaining(["positioning", "sales_process", "pricing", "channels"]));
    const s: GtmStrategy = {
      sections: { messaging_pillars: { text: "Only one pillar here that is long enough", basis: "assumption" } },
      pricingApproach: "take_rate", primaryChannels: ["paid_advertising", "seo_content", "communities", "email_marketing"],
    };
    const r = validateGtmStrategy(s, "micro_saas", { assessedChannels: ["seo_content"] });
    expect(r.errors.some((e) => e.section === "messaging_pillars" && e.message.includes("2–5"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("unusual for this business model"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("More than three"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("Paid advertising has no channel assessment"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("weak fit"))).toBe(true);
  });

  it("drafts a strategy from the profile, labelled, and passes core validation when complete", () => {
    const customer = draftCustomerProfile({
      businessModel: "micro_saas", targetCustomer: "Independent bookkeepers", customerSegments: null,
      problemStatement: "Chasing clients for receipts every month", evidence: [], competitors: [{ name: "Spreadsheets", type: "alternative", weaknesses: "Manual follow-up", website: null }],
    });
    customer.pains.push({ text: "Month-end close takes days", basis: "assumption" });
    const d = draftGtmStrategy({ businessModel: "micro_saas", name: "ReceiptChaser", problemStatement: null, proposedSolution: "Automatically requests and files receipts", customer, rankedChannels: [] });
    expect(d.sections.positioning?.text).toContain("Independent bookkeepers");
    expect(Object.values(d.sections).every((s) => s!.basis !== "research_backed")).toBe(true);
    expect(d.sections.pricing_strategy?.text).toContain("none recorded as validated");
    expect(d.pricingApproach).toBe("flat_subscription");
    expect(d.primaryChannels.length).toBeGreaterThan(0);
    expect(d.sections.acquisition_channels?.basis).toBe("hypothesis");
    const merged = mergeStrategy({ ...EMPTY_STRATEGY, sections: { positioning: { text: "Human positioning statement that stays", basis: "assumption" } } }, d);
    expect(merged.strategy.sections.positioning?.text).toBe("Human positioning statement that stays");
    expect(merged.filled).not.toContain("positioning");
  });

  it("validates the stored strategy shape", () => {
    expect(strategySchema.safeParse({ sections: { positioning: { text: "x", basis: "assumption" } }, primaryChannels: ["seo_content"] }).success).toBe(true);
    expect(strategySchema.safeParse({ sections: { not_a_section: { text: "x" } } }).success).toBe(false);
  });
});

describe("funnel and KPIs", () => {
  it("works back from the target and lists missing conversions", () => {
    const f = defaultFunnel("b2b_saas");
    expect(f.kind).toBe("sales_led");
    const partial = funnelRequirements({ ...f, targetPerMonth: 5 });
    expect(partial.stages.at(-1)?.requiredPerMonth).toBe(5);
    expect(partial.missing.length).toBe(4);
    const full = funnelRequirements({ ...f, targetPerMonth: 5, stages: f.stages.map((s) => ({ ...s, conversionPct: 50 })) });
    expect(full.stages.map((s) => s.requiredPerMonth)).toEqual([80, 40, 20, 10, 5]);
    expect(full.overallConversionPct).toBe(6.25);
    expect(funnelRequirements(f).missing[0]).toBe("Target customers per month");
  });
  it("chooses KPIs by motion and requires a date for actuals", () => {
    expect(defaultKpis("marketplace").map((k) => k.key)).toContain("gmv");
    expect(defaultKpis("service_business").map((k) => k.key)).toContain("utilization");
    expect(defaultKpis("micro_saas").every((k) => k.actual == null)).toBe(true);
    expect(kpisSchema.safeParse([{ key: "mrr", label: "MRR", unit: "usd", actual: 100 }]).success).toBe(false);
    expect(kpisSchema.safeParse([{ key: "mrr", label: "MRR", unit: "usd", actual: 100, asOf: "2026-12-01" }]).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("channel scoring", () => {
  it("covers the 13 channels and 8 criteria", () => {
    expect(CHANNELS).toHaveLength(13);
    expect(CHANNEL_CRITERION_KEYS).toHaveLength(8);
  });
  it("needs 4 criteria and maps 1–5 to 0–100", () => {
    expect(scoreChannel({ channel: "seo_content", scores: { reach: 5, relevance: 5, conversion: 5 } }, null).score).toBeNull();
    const all5 = Object.fromEntries(CHANNEL_CRITERION_KEYS.map((k) => [k, 5]));
    const all1 = Object.fromEntries(CHANNEL_CRITERION_KEYS.map((k) => [k, 1]));
    expect(scoreChannel({ channel: "seo_content", scores: all5 }, null).score).toBe(100);
    expect(scoreChannel({ channel: "seo_content", scores: all1 }, null).score).toBe(0);
    const s = scoreChannel({ channel: "seo_content", scores: { reach: 3, relevance: 3, conversion: 3, scalability: 3 } }, null);
    expect(s.score).toBe(50);
    expect(s.coverage).toBe(0.5);
    expect(s.missing).toHaveLength(4);
  });
  it("weights shift by business model", () => {
    expect(channelWeights("micro_saas").acquisition_cost).toBeGreaterThan(channelWeights(null).acquisition_cost);
    expect(channelWeights("service_business").scalability).toBeLessThan(channelWeights(null).scalability);
    const scores = { reach: 5, relevance: 2, acquisition_cost: 2, conversion: 2, scalability: 5 };
    expect(scoreChannel({ channel: "paid_advertising", scores }, "marketplace").score!).toBeGreaterThan(scoreChannel({ channel: "paid_advertising", scores }, "service_business").score!);
  });
  it("flags negative contribution and spending; fit is guidance", () => {
    const s = scoreChannel({ channel: "paid_advertising", scores: {}, estimatedCacUsd: 500 }, "micro_saas", { grossProfitPerCustomerUsd: 300 });
    expect(s.flags.some((f) => f.includes("negative contribution"))).toBe(true);
    expect(s.flags.some((f) => f.includes("approved budget"))).toBe(true);
    expect(channelFit("product_led_growth", "service_business").fit).toBe("weak");
    expect(channelFit("seo_content", "micro_saas").fit).toBe("strong");
    expect(suggestedChannels("marketplace", 3).every((c) => channelFit(c, "marketplace").fit === "strong")).toBe(true);
  });
  it("ranks scored channels before unscored", () => {
    const r = rankChannels([
      { channel: "paid_advertising", scores: {} },
      { channel: "communities", scores: { reach: 2, relevance: 2, conversion: 2, scalability: 2 } },
      { channel: "seo_content", scores: { reach: 4, relevance: 4, conversion: 4, scalability: 4 } },
    ], "micro_saas");
    expect(r.map((c) => c.channel)).toEqual(["seo_content", "communities", "paid_advertising"]);
  });
});

// ---------------------------------------------------------------------------
describe("commission calculations", () => {
  const scenario = { revenuePerCustomerPerMonthUsd: 100, retentionMonths: 12, customers: 10, grossMarginPct: 80 };
  it("percentage for a limited duration", () => {
    const r = calculateCommission({ type: "percentage", ratePct: 20, durationMonths: 6 }, scenario);
    expect(r.payoutPerCustomerUsd).toBe(120);
    expect(r.totalPayoutUsd).toBe(1200);
    expect(r.payoutShareOfRevenue).toBe(0.1);
    expect(r.grossProfitAfterPayoutPerCustomerUsd).toBe(840);
    expect(r.warnings).toEqual([]);
  });
  it("caps duration at retention", () => {
    expect(calculateCommission({ type: "percentage", ratePct: 10, durationMonths: 24 }, { ...scenario, retentionMonths: 3 }).payoutPerCustomerUsd).toBe(30);
  });
  it("flat bounty, hybrid and capped revenue share", () => {
    expect(calculateCommission({ type: "flat_bounty", bountyUsd: 150 }, scenario).payoutPerCustomerUsd).toBe(150);
    expect(calculateCommission({ type: "hybrid", bountyUsd: 50, ratePct: 10, durationMonths: 12 }, scenario).payoutPerCustomerUsd).toBe(170);
    expect(calculateCommission({ type: "revenue_share", sharePct: 30, durationMonths: 12, capPerCustomerUsd: 200 }, scenario).payoutPerCustomerUsd).toBe(200);
  });
  it("tiers by volume", () => {
    const c = { type: "tiered" as const, durationMonths: 12, tiers: [{ fromCustomers: 0, ratePct: 10 }, { fromCustomers: 10, ratePct: 20 }, { fromCustomers: 50, ratePct: 30 }] };
    expect(calculateCommission(c, { ...scenario, customers: 5 }).effectiveRatePct).toBe(10);
    expect(calculateCommission(c, scenario).effectiveRatePct).toBe(20);
    expect(calculateCommission(c, scenario).payoutPerCustomerUsd).toBe(240);
  });
  it("warns when payouts exceed gross profit or margin is unknown", () => {
    const r = calculateCommission({ type: "flat_bounty", bountyUsd: 2000 }, scenario);
    expect(r.grossProfitAfterPayoutPerCustomerUsd).toBe(-1040);
    expect(r.warnings.some((w) => w.includes("loses money"))).toBe(true);
    expect(r.warnings.some((w) => w.includes("lifetime revenue"))).toBe(true);
    expect(calculateCommission({ type: "flat_bounty", bountyUsd: 10 }, { ...scenario, grossMarginPct: null }).warnings.some((w) => w.includes("No gross margin"))).toBe(true);
  });
  it("validates structures and drafts a non-binding proposal", () => {
    expect(compensationSchema.safeParse({ type: "percentage", ratePct: 120, durationMonths: 3 }).success).toBe(false);
    const c = compensationSchema.parse({ type: "percentage", ratePct: "15", durationMonths: "12" });
    expect(describeCompensation(c)).toBe("15% of revenue from each referred customer for up to 12 month(s)");
    const text = draftCommissionProposal({ partnerName: "Niche Blog", ventureName: "ReceiptChaser", compensation: c });
    expect(text).toMatch(/^DRAFT — FOR INTERNAL REVIEW\. NOT AN OFFER\./);
    expect(text).toContain("approved approval");
  });
});

// ---------------------------------------------------------------------------
describe("pricing models, revenue projections and unit economics", () => {
  const sub: InputValues = { pricePerMonth: 50, startingCustomers: 0, newCustomersPerMonth: 10, monthlyChurnPct: 5, grossMarginPct: 80, cacUsd: 200, fixedCostsPerMonth: 2000 };

  it("computes subscription unit economics with formulas", () => {
    const a = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 12, scenarios: { base: sub } });
    expect(a.label).toBe(PROJECTION_LABEL);
    expect(a.missingInputs).toEqual([]);
    expect(baseMetric(a, "arpa")).toBe(50);
    expect(baseMetric(a, "ltv")).toBe(800); // 50 × 0.8 ÷ 0.05
    expect(baseMetric(a, "ltvToCac")).toBe(4);
    expect(baseMetric(a, "payback")).toBe(5); // 200 ÷ 40
    expect(baseMetric(a, "contributionPerCustomer")).toBe(600);
    expect(baseMetric(a, "breakEvenRevenue")).toBe(2500);
    expect(baseMetric(a, "breakEvenCustomers")).toBe(50);
    expect(baseMetric(a, "lifetime")).toBe(20);
    expect(baseMetric(a, "retention12")).toBeCloseTo(54.04, 1);
    const base = a.scenarios.find((s) => s.scenario === "base")!;
    expect(base.metrics.every((m) => m.formula.length > 0)).toBe(true);
    expect(base.projection).toHaveLength(12);
    expect(base.projection[0]).toMatchObject({ customers: 10, revenue: 500, acquisitionSpend: 2000, operatingProfit: -3600 });
    expect(base.projection[1].customers).toBe(19.5);
    // MRR at horizon = final-month revenue; ARR = 12 × MRR.
    expect(baseMetric(a, "arr")).toBeCloseTo(baseMetric(a, "mrr")! * 12, 1);
    expect(baseMetric(a, "capitalRequired")).toBeGreaterThan(0);
  });

  it("computes ARPA for each pricing model", () => {
    const common = { startingCustomers: 0, newCustomersPerMonth: 1, monthlyChurnPct: 2, grossMarginPct: 70, cacUsd: 100, fixedCostsPerMonth: 0 };
    const arpaOf = (modelType: (typeof REVENUE_MODEL_TYPES)[number]["value"], base: InputValues) =>
      baseMetric(analyzeRevenueModel({ modelType, horizonMonths: 12, scenarios: { base: { ...common, ...base } } }), "arpa");
    expect(arpaOf("usage_based", { pricePerUnit: 0.5, unitsPerCustomerPerMonth: 200 })).toBe(100);
    expect(arpaOf("transaction_fee", { avgTransactionValue: 1000, feePct: 2, transactionsPerCustomerPerMonth: 5 })).toBe(100);
    expect(arpaOf("marketplace_commission", { avgOrderValue: 80, takeRatePct: 15, ordersPerBuyerPerMonth: 2 })).toBe(24);
    expect(arpaOf("service", { monthlyFeePerClient: 3000 })).toBe(3000);
    expect(arpaOf("hybrid", { pricePerMonth: 20, pricePerUnit: 1, unitsPerCustomerPerMonth: 30 })).toBe(50);
    expect(arpaOf("hybrid", { pricePerMonth: 20, pricePerUnit: 1, unitsPerCustomerPerMonth: 30, avgTransactionValue: 100, feePct: 10, transactionsPerCustomerPerMonth: 1 })).toBe(60);
  });

  it("handles one-time purchases without inventing recurring metrics", () => {
    const a = analyzeRevenueModel({ modelType: "one_time", horizonMonths: 6, scenarios: { base: { pricePerPurchase: 300, purchasesPerCustomer: 2, newCustomersPerMonth: 10, grossMarginPct: 50, cacUsd: 100, fixedCostsPerMonth: 1000 } } });
    expect(baseMetric(a, "ltv")).toBe(300);
    expect(baseMetric(a, "ltvToCac")).toBe(3);
    expect(baseMetric(a, "firstPurchaseContribution")).toBe(50);
    const mrr = a.scenarios[1].metrics.find((m) => m.key === "mrr")!;
    expect(mrr.value).toBeNull();
    expect(mrr.notApplicable).toBeTruthy();
    expect(a.scenarios[1].projection[0].revenue).toBe(6000);
  });

  it("identifies missing inputs and never fills them", () => {
    const a = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 12, scenarios: { base: { pricePerMonth: 50, grossMarginPct: 80 } } });
    expect(a.missingInputs).toEqual(expect.arrayContaining(["startingCustomers", "newCustomersPerMonth", "monthlyChurnPct", "cacUsd", "fixedCostsPerMonth"]));
    const base = a.scenarios.find((s) => s.scenario === "base")!;
    expect(base.projection).toEqual([]);
    const ltv = base.metrics.find((m) => m.key === "ltv")!;
    expect(ltv.value).toBeNull();
    expect(ltv.missing).toEqual(["monthlyChurnPct"]);
    expect(baseMetric(a, "arpa")).toBe(50);
    expect(baseMetric(a, "mrr")).toBeNull();
    // Hybrid with a partial transaction component reports the rest as missing.
    const h = analyzeRevenueModel({ modelType: "hybrid", horizonMonths: 12, scenarios: { base: { pricePerMonth: 10, pricePerUnit: 1, unitsPerCustomerPerMonth: 1, feePct: 5 } } });
    expect(h.scenarios[1].metrics.find((m) => m.key === "arpa")!.missing).toEqual(["avgTransactionValue", "transactionsPerCustomerPerMonth"]);
  });

  it("runs conservative/base/optimistic scenarios and reports inherited values", () => {
    const a = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 24, scenarios: {
      base: sub, conservative: { monthlyChurnPct: 8, newCustomersPerMonth: 5 }, optimistic: { monthlyChurnPct: 3, newCustomersPerMonth: 20 },
    } });
    const [c, b, o] = a.scenarios;
    expect([c.scenario, b.scenario, o.scenario]).toEqual(["conservative", "base", "optimistic"]);
    expect(c.inheritedFromBase).toContain("pricePerMonth");
    expect(c.inheritedFromBase).not.toContain("monthlyChurnPct");
    const arr = (s: typeof c) => s.metrics.find((m) => m.key === "arr")!.value!;
    expect(arr(c)).toBeLessThan(arr(b));
    expect(arr(o)).toBeGreaterThan(arr(b));
    expect(c.warnings.length).toBeGreaterThanOrEqual(0);
  });

  it("caps service growth at delivery capacity and warns on weak economics", () => {
    const a = analyzeRevenueModel({ modelType: "service", horizonMonths: 12, scenarios: { base: { monthlyFeePerClient: 2000, deliveryCapacityClients: 5, startingCustomers: 0, newCustomersPerMonth: 2, monthlyChurnPct: 0, grossMarginPct: 50, cacUsd: 3000, fixedCostsPerMonth: 1000 } } });
    const base = a.scenarios[1];
    expect(Math.max(...base.projection.map((p) => p.customers))).toBe(5);
    expect(base.warnings.some((w) => w.includes("delivery capacity"))).toBe(true);
    expect(base.metrics.find((m) => m.key === "ltv")!.note).toContain("horizon");
    const weak = analyzeRevenueModel({ modelType: "subscription", horizonMonths: 12, scenarios: { base: { ...sub, cacUsd: 2000, monthlyChurnPct: 15 } } });
    expect(weak.scenarios[1].warnings.some((w) => w.includes("LTV/CAC below 1"))).toBe(true);
    expect(weak.scenarios[1].warnings.some((w) => w.includes("churn above 10%"))).toBe(true);
  });

  it("validates inputs and covers every model", () => {
    for (const m of REVENUE_MODEL_TYPES) expect(MODEL_INPUTS[m.value].required.length).toBeGreaterThan(0);
    expect(revenueModelInputSchema.safeParse({ modelType: "subscription", horizonMonths: 3, scenarios: { base: {} } }).success).toBe(false);
    expect(revenueModelInputSchema.safeParse({ modelType: "subscription", horizonMonths: 24, scenarios: { base: { pricePerMonth: -1 } } }).success).toBe(false);
    expect(revenueModelInputSchema.safeParse({ modelType: "subscription", horizonMonths: 24, scenarios: { base: { pricePerMonth: null } } }).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe("growth experiment planning", () => {
  it("prioritises low cost, fast, measurable, impactful experiments", () => {
    const cheap = prioritizeExperiment({ budgetUsdMax: 0, measurementDays: 7, successMetrics: ["20 sign-ups"], impact: 4 });
    const pricey = prioritizeExperiment({ budgetUsdMax: 5000, measurementDays: 90, successMetrics: ["more awareness"], impact: 4 });
    expect(cheap.score!).toBeGreaterThan(pricey.score!);
    expect(cheap.score).toBe(90); // (0.4·4 + 0.2·5 + 0.2·5 + 0.2·5 − 1) ÷ 4 × 100 = (4.6 − 1) ÷ 4 × 100
    expect(prioritizeExperiment({ budgetUsdMax: 0, measurementDays: 7, successMetrics: ["x"], impact: null }).score).toBeNull();
    const ranked = rankExperiments([{ budgetUsdMax: 5000, measurementDays: 90, successMetrics: ["x"], impact: 2 }, { budgetUsdMax: 0, measurementDays: 7, successMetrics: ["5 calls"], impact: 3 }]);
    expect(ranked[0].budgetUsdMax).toBe(0);
  });

  it("plans one experiment per top channel, skipping open ones", () => {
    const plan = planGrowthExperiments({ businessModel: "micro_saas", rankedChannels: ["seo_content", "communities", "paid_advertising", "affiliate"], segment: "Bookkeepers", activeChannels: ["communities"] });
    expect(plan.map((p) => p.channel)).toEqual(expect.arrayContaining(["seo_content", "paid_advertising", "affiliate"]));
    expect(plan.map((p) => p.channel)).not.toContain("communities");
    expect(plan.every((p) => p.targetSegment === "Bookkeepers" && p.successMetrics.length > 0 && p.failureCriteria && p.nextDecision && p.measurementDays > 0)).toBe(true);
    expect(plan[0].priority.score!).toBeGreaterThanOrEqual(plan[plan.length - 1].priority.score!);
    expect(planGrowthExperiments({ businessModel: "marketplace", rankedChannels: [], segment: null })[0].targetSegment).toContain("to be defined");
  });

  it("states when approval is required and which types satisfy it", () => {
    const ads = growthApprovalRequirement(growthTemplate("paid_advertising", "x"));
    expect(ads.required).toBe(true);
    expect(ads.acceptedTypes).toEqual(["external_spending", "budget_allocation"]);
    const affiliate = growthApprovalRequirement(growthTemplate("affiliate", "x"));
    expect(affiliate.required).toBe(true);
    expect(affiliate.reasons.some((r) => r.includes("partners"))).toBe(true);
    expect(affiliate.acceptedTypes).toContain("contract_commitment");
    expect(growthApprovalRequirement(growthTemplate("product_led_growth", "x")).required).toBe(false);
    expect(GROWTH_TRANSITIONS.completed).toEqual([]);
    expect(GROWTH_TRANSITIONS.planned).not.toContain("completed");
  });

  it("validates experiment input: budget means spending", () => {
    const base = { ...growthTemplate("seo_content", "Bookkeepers"), successMetrics: "10 sign-ups\n2 paying" };
    expect(growthExperimentSchema.safeParse(base).success).toBe(true);
    const r = growthExperimentSchema.safeParse({ ...base, budgetUsdMax: 100, needsSpending: false });
    expect(r.success).toBe(false);
    expect(growthExperimentSchema.safeParse({ ...base, budgetUsdMin: 50, budgetUsdMax: 10, needsSpending: true }).success).toBe(false);
    for (const c of CHANNELS) {
      const t = growthTemplate(c.value, "seg");
      expect(growthExperimentSchema.safeParse(t).success, c.value).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
describe("portfolio growth intelligence", () => {
  const strong: VentureGrowthInput = {
    ventureId: "a", name: "Strong", status: "building",
    revenue: analyzeRevenueModel({ modelType: "subscription", horizonMonths: 24, scenarios: { base: { pricePerMonth: 100, startingCustomers: 10, newCustomersPerMonth: 30, monthlyChurnPct: 2, grossMarginPct: 85, cacUsd: 300, fixedCostsPerMonth: 3000 } } }),
    channels: [
      { ...scoreChannel({ channel: "seo_content", scores: { reach: 4, relevance: 5, acquisition_cost: 5, conversion: 4 } }, "b2b_saas"), status: "active" },
      { ...scoreChannel({ channel: "communities", scores: { reach: 3, relevance: 4, acquisition_cost: 5, conversion: 3 } }, "b2b_saas"), status: "shortlisted" },
    ],
    partnerStatuses: ["in_discussion"], growthExperiments: [{ status: "completed", outcome: "supported" }], customerResearchBackedShare: 0.5, reportedMonthlyRevenueUsd: 1200,
  };
  const empty: VentureGrowthInput = { ventureId: "b", name: "Empty", status: "proposed", revenue: null, channels: [], partnerStatuses: [], growthExperiments: [], customerResearchBackedShare: null, reportedMonthlyRevenueUsd: null };

  it("scores dimensions transparently and labels projections", () => {
    const p = ventureGrowthProfile(strong);
    const dim = (k: string) => p.dimensions.find((d) => d.key === k)!;
    expect(dim("revenue_potential").basis).toBe("projection");
    expect(dim("revenue_potential").display).toContain("projected");
    expect(dim("gross_margin").score).toBe(85);
    expect(dim("experiment_results").score).toBe(100);
    expect(dim("distribution_maturity").score!).toBeGreaterThan(50);
    expect(p.priorityScore).not.toBeNull();
    expect(p.reportedMonthlyRevenueUsd).toBe(1200);
  });

  it("does not invent scores for ventures without data", () => {
    const p = ventureGrowthProfile(empty);
    expect(p.priorityScore).toBeNull();
    expect(p.dimensions.filter((d) => d.score != null).map((d) => d.key)).toEqual(["commercial_risk"]);
    expect(p.riskFlags).toEqual(expect.arrayContaining(["No revenue model", "Depends on one or no assessed channel"]));
  });

  it("ranks ventures and keeps the caveat", () => {
    expect(comparePortfolio([empty, strong]).map((p) => p.name)).toEqual(["Strong", "Empty"]);
    expect(PORTFOLIO_CAVEAT).toContain("nothing here allocates capital");
  });
});

// ---------------------------------------------------------------------------
describe("GTM agents", () => {
  it("defines five rule-based agents on registry keys with honesty rules", () => {
    expect(GTM_AGENTS.map((a) => a.key)).toEqual(["customer_intelligence", "gtm_strategy", "gtm_research", "financial_analysis", "growth_experiments"]);
    expect(GTM_AGENTS.every((a) => a.capabilities.some((c) => c.mode === "rule_based"))).toBe(true);
    expect(GTM_AGENT_RULES.some((r) => r.includes("Never invent financial inputs"))).toBe(true);
    expect(GTM_RUN_DISCLAIMER).toContain("No AI model was called");
  });
  it("validates partner input", () => {
    expect(partnerSchema.safeParse({ name: "Blog", partnerType: "affiliate", website: "javascript:alert(1)" }).success).toBe(false);
    expect(partnerSchema.safeParse({ name: "Blog", partnerType: "affiliate", website: "https://blog.example", compensation: { type: "flat_bounty", bountyUsd: 50 } }).success).toBe(true);
  });
});
