import { describe, expect, it } from "vitest";
import { BUSINESS_MODELS, businessModelLabel, isBusinessModel } from "@/lib/intelligence/business-models";
import { aggregateEvidence, classifyAgentFinding, classifyEvidence, isHttpUrl } from "@/lib/intelligence/evidence-quality";
import { CRITERIA, CRITERION_KEYS, evaluate, weightsFor, type CriterionAssessment, type CriterionResult } from "@/lib/intelligence/evaluation";
import { EXPERIMENT_TYPES, criterionUncertainty, experimentTemplate, generateValidationPlan } from "@/lib/intelligence/validation";
import { computeProgress, readyForReview, WORKFLOW_STEPS, type DiscoveryFacts } from "@/lib/intelligence/discovery";
import {
  buildRuleBasedReport, InternalEvidenceSource, MARKET_RESEARCH_CAPABILITIES, MARKET_RESEARCH_INSTRUCTIONS, problemBriefSchema,
  RULE_BASED_DISCLAIMER, RuleBasedReasoner, structureObservations, validateResearchOutput, type ResearchInput,
} from "@/lib/intelligence/market-research";

const SRC = "https://example.org/report";
const verified = { status: "verified_fact", sourceUrl: SRC };
const claim = { status: "unverified_claim", sourceUrl: SRC };
const unsourced = { status: "unverified_claim", sourceUrl: null };
const assumption = { status: "assumption", sourceUrl: null };

const all = (score: number, evidence = [claim]): CriterionAssessment[] =>
  CRITERION_KEYS.map((criterion) => ({ criterion, score, rationale: "Reason given", evidence }));

describe("business models", () => {
  it("covers non-AI models and is not AI-first", () => {
    const values = BUSINESS_MODELS.map((m) => m.value);
    for (const v of ["micro_saas", "b2b_saas", "workflow_automation", "vertical_software", "service_business", "marketplace"]) expect(values).toContain(v);
    expect(values[0]).not.toBe("ai_enabled_service");
    expect(isBusinessModel("micro_saas")).toBe(true);
    expect(isBusinessModel("crypto")).toBe(false);
    expect(businessModelLabel("unknown_thing")).toBeTruthy();
  });
});

describe("evidence classification", () => {
  it("grades by status and sourcing, not text", () => {
    expect(classifyEvidence(verified)).toBe("strong");
    expect(classifyEvidence({ status: "verified_fact", sourceUrl: null })).toBe("moderate");
    expect(classifyEvidence(claim)).toBe("moderate");
    expect(classifyEvidence(unsourced)).toBe("weak");
    expect(classifyEvidence(assumption)).toBe("speculative");
    expect(classifyEvidence({ status: "hypothesis", sourceUrl: SRC })).toBe("speculative");
    expect(classifyEvidence({ status: "unverified_claim", sourceUrl: "javascript:alert(1)" })).toBe("weak");
    expect(isHttpUrl("ftp://x")).toBe(false);
  });

  it("aggregates and never reports strong without a verified fact", () => {
    expect(aggregateEvidence([]).grade).toBe("none");
    const many = aggregateEvidence([claim, claim, claim]);
    expect(many.grade).toBe("moderate");
    expect(many.verifiedCount).toBe(0);
    expect(aggregateEvidence([verified, verified]).grade).toBe("strong");
    expect(aggregateEvidence([assumption, assumption]).grade).toBe("speculative");
    expect(aggregateEvidence([unsourced, assumption]).grade).toBe("weak");
    expect(aggregateEvidence([verified, claim, unsourced]).score).toBeCloseTo((3 + 2 + 1) / 9);
  });

  it("agent findings can never be verified, and invented citations are dropped", () => {
    const v = classifyAgentFinding({ statement: "X", kind: "verified_fact", sourceUrl: SRC }, new Set([SRC]));
    expect(v.status).toBe("unverified_claim");
    expect(v.warnings.join(" ")).toMatch(/cannot verify/);

    const invented = classifyAgentFinding({ statement: "X", kind: "fact", sourceUrl: "https://made-up.example/x" }, new Set([SRC]));
    expect(invented.sourceUrl).toBeNull();
    expect(invented.status).toBe("assumption");

    expect(classifyAgentFinding({ statement: "X", kind: "fact" }).status).toBe("assumption");
    expect(classifyAgentFinding({ statement: "X", kind: "hypothesis", sourceUrl: SRC }).status).toBe("hypothesis");
    expect(classifyAgentFinding({ statement: "X", kind: "claim", sourceUrl: "not a url" }).sourceUrl).toBeNull();
  });
});

describe("venture evaluation", () => {
  it("has 14 criteria with positive weights for every model", () => {
    expect(CRITERIA).toHaveLength(14);
    for (const m of BUSINESS_MODELS) for (const k of CRITERION_KEYS) expect(weightsFor(m.value)[k]).toBeGreaterThan(0);
  });

  it("refuses a total with fewer than three scored criteria", () => {
    const e = evaluate("micro_saas", [{ criterion: "problem_severity", score: 9, rationale: "r", evidence: [verified] }]);
    expect(e.weightedScore).toBeNull();
    expect(e.confidence).toBe("insufficient");
    expect(e.recommendation).toBe("gather_evidence");
    expect(e.caveat).toMatch(/Not enough criteria/);
  });

  it("computes a weighted mean, contributions and the not-proof caveat", () => {
    const e = evaluate("b2b_saas", all(7, [verified]));
    expect(e.weightedScore).toBe(7);
    expect(e.coverage).toBe(1);
    expect(e.confidence).toBe("high");
    expect(e.recommendation).toBe("prioritise_validation");
    const sum = e.criteria.reduce((s, r) => s + (r.contribution ?? 0), 0);
    expect(sum).toBeCloseTo(7, 0);
    expect(e.caveat).toMatch(/not evidence that the business is commercially viable/);
  });

  it("flags missing information and rejects invalid scores", () => {
    const e = evaluate(null, [
      { criterion: "problem_severity", score: 8, rationale: "", evidence: [] },
      { criterion: "willingness_to_pay", score: 11, rationale: "x" },
      { criterion: "gross_margin", score: 6, rationale: "x", evidence: [assumption] },
    ]);
    const row = (k: string) => e.criteria.find((r) => r.criterion === k)!;
    expect(row("problem_severity").missing).toEqual(expect.arrayContaining(["no_rationale", "no_evidence"]));
    expect(row("willingness_to_pay").score).toBeNull();
    expect(row("gross_margin").missing).toContain("speculative_only");
    expect(e.missingInformation.length).toBeGreaterThan(5);
    expect(e.businessModel).toBe("other");
  });

  it("red-flags critical weaknesses regardless of the total", () => {
    const a = all(9, [verified]).map((x) => (x.criterion === "willingness_to_pay" ? { ...x, score: 2 } : x));
    const e = evaluate("micro_saas", a);
    expect(e.weightedScore!).toBeGreaterThan(7);
    expect(e.redFlags.map((f) => f.criterion)).toContain("willingness_to_pay");
    expect(e.recommendation).toBe("deprioritise");
  });

  it("judges service businesses on their own terms", () => {
    // Low margin / recurring / ops scores hurt a SaaS more than a service business.
    const a = all(8, [claim]).map((x) =>
      ["gross_margin", "recurring_revenue", "operational_complexity"].includes(x.criterion) ? { ...x, score: 4 } : x);
    expect(evaluate("service_business", a).weightedScore!).toBeGreaterThan(evaluate("micro_saas", a).weightedScore!);
  });

  it("is deterministic", () => {
    expect(evaluate("marketplace", all(6))).toEqual(evaluate("marketplace", all(6)));
  });
});

describe("validation experiments", () => {
  const opp = { title: "Invoice chasing for plumbers", problemStatement: "Small plumbing firms chase unpaid invoices by hand.", targetCustomer: "UK plumbing firms with 2–10 staff" };

  it("every template is complete and none claims to have run", () => {
    for (const t of EXPERIMENT_TYPES) {
      const p = experimentTemplate(t.value, opp);
      for (const f of ["hypothesis", "targetAudience", "successCriteria", "failureCriteria", "expectedLearning", "nextDecision"] as const) expect(p[f].length).toBeGreaterThan(10);
      expect(p.method.length).toBeGreaterThan(0);
      expect(p.resources.length).toBeGreaterThan(0);
      expect(p.estimatedCostUsd.min).toBeLessThanOrEqual(p.estimatedCostUsd.max);
      expect(JSON.stringify(p)).not.toMatch(/\b(we found|results show|customers said|was executed)\b/i);
      if (p.estimatedCostUsd.max > 0) expect(p.requiresApproval).toContain("spending");
    }
  });

  it("uses placeholders instead of inventing a customer", () => {
    const p = experimentTemplate("customer_discovery", { title: "Untitled" });
    expect(p.targetAudience).toMatch(/not yet defined/);
  });

  it("targets the most uncertain, highest-weight criteria and orders free before paid", () => {
    const e = evaluate("b2b_saas", []);
    const plan = generateValidationPlan(opp, e);
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.length).toBeLessThanOrEqual(3);
    expect(plan.flatMap((p) => p.targetsCriteria)).toEqual(expect.arrayContaining(["problem_severity", "willingness_to_pay"]));
    // Ordered free-before-paid: the first experiment costs nothing.
    expect(plan[0].estimatedCostUsd.max).toBe(0);
    const costs = plan.map((p) => p.estimatedCostUsd.max);
    expect(costs[costs.length - 1]).toBeGreaterThanOrEqual(costs[0]);
    expect(generateValidationPlan(opp, e)).toEqual(plan);
  });

  it("uncertainty falls as evidence improves", () => {
    const row = (grade: "none" | "weak" | "moderate" | "strong", score: number | null): CriterionResult =>
      ({ criterion: "problem_severity", label: "", weight: 1, score, contribution: null, rationale: null, evidenceGrade: grade, evidenceCount: 1, missing: [] });
    expect(criterionUncertainty(row("none", null))).toBeGreaterThan(criterionUncertainty(row("weak", 7)));
    expect(criterionUncertainty(row("weak", 7))).toBeGreaterThan(criterionUncertainty(row("moderate", 7)));
    expect(criterionUncertainty(row("strong", 8))).toBe(0);
    expect(criterionUncertainty(row("strong", 3))).toBeGreaterThan(0);
  });
});

describe("discovery workflow", () => {
  const base: DiscoveryFacts = {
    stage: "inbox", problemStatement: null, proposedSolution: null, targetCustomer: null, evidenceCount: 0, sourcedEvidenceCount: 0,
    competitorCount: 0, evaluationCoverage: null, hasCostEstimate: false, scorecardReadiness: "not_scored", experimentStatuses: [],
    hasPendingOrApprovedOpportunityApproval: false,
  };

  it("has ten steps and starts at problem discovery", () => {
    expect(WORKFLOW_STEPS).toHaveLength(10);
    const p = computeProgress(base);
    expect(p.completed).toBe(0);
    expect(p.nextAction?.step).toBe("problem");
    expect(p.recommendedStage).toBe("inbox");
    expect(readyForReview(p).ready).toBe(false);
  });

  it("requires sourced evidence, and never recommends past opportunity_scored", () => {
    const full: DiscoveryFacts = {
      ...base, problemStatement: "A sufficiently long problem", proposedSolution: "A sufficiently long solution", targetCustomer: "Plumbing firms in the UK",
      evidenceCount: 5, sourcedEvidenceCount: 0, competitorCount: 2, evaluationCoverage: 0.8, hasCostEstimate: true, scorecardReadiness: "complete",
      experimentStatuses: ["planned"],
    };
    expect(computeProgress(full).steps.find((s) => s.key === "evidence")!.status).toBe("todo");
    const p = computeProgress({ ...full, sourcedEvidenceCount: 1 });
    expect(p.recommendedStage).toBe("opportunity_scored");
    expect(readyForReview(p).ready).toBe(true);
    expect(p.nextAction?.step).toBe("review");
    expect(p.validationStatus).toBe("planned");
    const decided = computeProgress({ ...full, sourcedEvidenceCount: 1, stage: "awaiting_approval" });
    expect(decided.nextAction).toBeNull();
    expect(decided.phase).toBe("decision");
  });

  it("ignores cancelled experiments", () => {
    expect(computeProgress({ ...base, experimentStatuses: ["cancelled"] }).validationStatus).toBe("none");
  });
});

describe("market research agent", () => {
  const input: ResearchInput = {
    opportunity: {
      title: "Invoice chasing", summary: null, problemStatement: "Small trades firms chase unpaid invoices manually.", targetCustomer: "UK trades firms",
      customerSegments: null, proposedSolution: null, monetizationModel: null, marketSizeAssumptions: null,
    },
    businessModel: "micro_saas",
    evidence: [{ status: "unverified_claim", sourceUrl: SRC, title: "Forum thread", category: "customer_complaint", summary: "Late payment pain" }],
    competitorCount: 0,
    assumptions: [],
    assessments: [],
  };

  it("labels capabilities honestly", () => {
    const modes = new Set(MARKET_RESEARCH_CAPABILITIES.map((c) => c.mode));
    expect(modes).toEqual(new Set(["rule_based", "requires_model", "requires_sources"]));
    expect(MARKET_RESEARCH_CAPABILITIES.find((c) => c.key === "find_problems_online")!.mode).not.toBe("rule_based");
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/Never invent/);
    expect(MARKET_RESEARCH_INSTRUCTIONS).toMatch(/Do not assume the answer is an AI product/);
  });

  it("rule-based report adds no facts, invents no scores, and says so", async () => {
    const r = await new RuleBasedReasoner().analyze(input);
    expect(r.kind).toBe("rule_based_analysis");
    expect(r.disclaimer).toBe(RULE_BASED_DISCLAIMER);
    expect(r.disclaimer).toMatch(/No AI model was called/);
    expect(r.evaluation.criteria.every((c) => c.score == null)).toBe(true);
    expect(r.evaluation.weightedScore).toBeNull();
    expect(r.researchPlan.map((s) => s.key)).toEqual(["A", "B", "C", "D"]);
    expect(r.openQuestionCount).toBeGreaterThan(5);
    expect(r.hypotheses.some((h) => h.topic === "competition")).toBe(true);
    expect(r.validationPlan.length).toBeGreaterThan(0);
    expect(r.capabilitiesNotRun.length).toBeGreaterThan(0);
    expect(buildRuleBasedReport(input)).toEqual(r);
  });

  it("marks answered questions when data exists", () => {
    const r = buildRuleBasedReport({ ...input, opportunity: { ...input.opportunity, proposedSolution: "Automatic reminders" }, competitorCount: 2 });
    const q = r.researchPlan.flatMap((s) => s.questions);
    expect(q.find((x) => x.id === "A1")!.status).toBe("has_data");
    expect(q.find((x) => x.id === "D1")!.status).toBe("has_data");
    expect(q.find((x) => x.id === "B2")!.status).toBe("open");
  });

  it("structures human observations as hypotheses without adding facts", () => {
    const brief = problemBriefSchema.parse({
      segment: "Independent veterinary clinics",
      observations: "- Reception staff re-type lab results into the practice system.\n- Reception staff re-type lab results into the practice system.\n\nshort\n2) Appointment reminders are sent manually by phone.",
    });
    const out = structureObservations(brief);
    expect(out).toHaveLength(2);
    expect(out[0].problemStatement).toBe("Reception staff re-type lab results into the practice system.");
    expect(out[0].targetCustomer).toBe("Independent veterinary clinics");
    expect(out[0].summary).toMatch(/not yet validated/);
    expect(problemBriefSchema.safeParse({ segment: "x", observations: "" }).success).toBe(false);
  });

  it("validates model output: rejects unsourced figures and invented citations", () => {
    const retrieved = [{ sourceId: "web", url: SRC, title: "t", excerpt: "e" }];
    const out = validateResearchOutput({
      findings: [
        { statement: "The market is worth $4 billion", kind: "fact" },
        { statement: "Competitor X charges $49 per month", kind: "claim", source_url: SRC, quote: "$49/mo" },
        { statement: "Firms hate chasing invoices", kind: "verified_fact", source_url: "https://invented.example" },
        { statement: "Owners would pay for automation", kind: "hypothesis" },
      ],
      missing_information: ["Number of UK trades firms"],
    }, retrieved);
    expect(out.rejected.map((r) => r.statement)).toEqual(["The market is worth $4 billion"]);
    expect(out.accepted).toHaveLength(3);
    expect(out.accepted.every((a) => a.status !== ("verified_fact" as string))).toBe(true);
    expect(out.accepted.find((a) => a.statement.startsWith("Firms"))!.status).toBe("assumption");
    expect(out.missingInformation).toEqual(["Number of UK trades firms"]);
    expect(validateResearchOutput({ nope: 1 }, retrieved).warnings[0]).toMatch(/did not match/);
  });

  it("internal source only returns sourced items, offline", async () => {
    const s = new InternalEvidenceSource([
      { title: "Invoice pain thread", sourceUrl: SRC, summary: "late invoices", status: "unverified_claim" },
      { title: "Invoice gut feel", sourceUrl: null, summary: null, status: "assumption" },
    ]);
    expect(s.requiresNetwork).toBe(false);
    const docs = await s.search("invoice");
    expect(docs).toHaveLength(1);
    expect(docs[0].url).toBe(SRC);
  });
});
