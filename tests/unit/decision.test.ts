import { describe, expect, it } from "vitest";
import { CONSEQUENTIAL_DECISIONS, recommendDecision, type DecisionInput } from "@/lib/intelligence/decision";
import { CRITERION_KEYS, evaluate, type CriterionKey } from "@/lib/intelligence/evaluation";
import { applicableInsights, canGeneralise, insightFromExperiment, type Insight } from "@/lib/intelligence/learning";
import { allocationSuggestions, portfolioRow, validationQuality } from "@/lib/intelligence/portfolio-intel";

const src = "https://example.com/s";
const evalWith = (score: number, keys: CriterionKey[] = CRITERION_KEYS) =>
  evaluate("b2b_saas", keys.map((criterion) => ({ criterion, score, rationale: "r", evidence: [{ status: "verified_fact", sourceUrl: src }] })));

const base = (over: Partial<DecisionInput> = {}): DecisionInput => ({
  subject: "opportunity", title: "T", stage: "researching", evaluation: null, evidence: [], findings: [], assumptions: [], experiments: [],
  competitorCount: 0, problemCount: 0, insights: [], ...over,
});

describe("decision engine", () => {
  it("asks for research when there is no real evidence, ignoring simulated findings", () => {
    const r = recommendDecision(base({ findings: Array.from({ length: 10 }, (_, i) => ({ statement: `s${i}`, stance: "supporting" as const, classification: "claim" as const, sourceUrl: "https://simulated-research.ventureos.invalid/x", simulated: true })) }));
    expect(r.decision).toBe("research_more");
    expect(r.basis.simulatedIgnored).toBe(10);
    expect(r.basis.realSupporting).toBe(0);
    expect(r.explanation.limitations.join(" ")).toMatch(/simulated research is never evidence/);
    expect(r.confidence).toBe("low");
  });
  it("explains every recommendation fully", () => {
    const r = recommendDecision(base({ evaluation: evalWith(7), evidence: [{ statement: "Pain", status: "unverified_claim", sourceUrl: src }], assumptions: [{ statement: "They will pay", validated: null }] }));
    expect(r.decision).toBe("run_experiment");
    for (const k of ["summary", "supporting", "contradicting", "assumptions", "missing", "risks", "nextAction", "limitations"] as const) expect(r.explanation[k]).toBeDefined();
    expect(r.explanation.assumptions).toContain("They will pay");
    expect(r.explanation.missing).toContain("No verified evidence (sourced and checked by a person)");
  });
  it("pauses when contradictions outweigh support", () => {
    const r = recommendDecision(base({ evidence: [
      { statement: "a", status: "unverified_claim", sourceUrl: src, stance: "contradicting" },
      { statement: "b", status: "unverified_claim", sourceUrl: src, stance: "contradicting" },
      { statement: "c", status: "unverified_claim", sourceUrl: src },
    ] }));
    expect(r.decision).toBe("pause");
    expect(r.explanation.contradicting).toHaveLength(2);
  });
  it("advance and build_mvp require approval and a validated experiment", () => {
    const ev = [{ statement: "v1", status: "verified_fact" as const, sourceUrl: src }, { statement: "v2", status: "verified_fact" as const, sourceUrl: src }];
    const exps = [{ title: "Interviews", status: "completed", outcome: "validated" as const }];
    const adv = recommendDecision(base({ evaluation: evalWith(8), evidence: ev, experiments: exps }));
    expect(adv.decision).toBe("advance");
    expect(adv.requiresApproval).toBe(true);
    expect(adv.confidence).toBe("high");
    const mvp = recommendDecision(base({ subject: "venture", evaluation: evalWith(8), evidence: ev, experiments: exps }));
    expect(mvp.decision).toBe("build_mvp");
    expect(mvp.requiresApproval).toBe(true);
    expect(recommendDecision(base({ evaluation: evalWith(8), evidence: ev })).decision).toBe("run_experiment");
  });
  it("pivots or abandons on invalidated experiments", () => {
    const one = recommendDecision(base({ evidence: [{ statement: "p", status: "unverified_claim", sourceUrl: src }], experiments: [{ title: "x", status: "completed", outcome: "invalidated" }] }));
    expect(one.decision).toBe("pivot");
    const two = recommendDecision(base({ experiments: [{ title: "x", status: "completed", outcome: "invalidated" }, { title: "y", status: "completed", outcome: "invalidated" }] }));
    expect(two.decision).toBe("abandon");
    expect(CONSEQUENTIAL_DECISIONS).toEqual(expect.arrayContaining(["abandon", "pivot", "advance", "build_mvp"]));
  });
  it("needs scoring coverage before advancing", () => {
    const r = recommendDecision(base({ evaluation: evalWith(9, ["problem_severity", "market_opportunity", "willingness_to_pay"]), evidence: [{ statement: "v", status: "verified_fact", sourceUrl: src }], experiments: [{ title: "x", status: "completed", outcome: "validated" }] }));
    expect(r.decision).toBe("research_more");
  });
  it("surfaces warning lessons as risks", () => {
    const r = recommendDecision(base({ evidence: [{ statement: "p", status: "unverified_claim", sourceUrl: src }], insights: [{ title: "Cold email underperformed for dentists", kind: "channel", effect: "warns" }] }));
    expect(r.explanation.risks.join(" ")).toMatch(/Cold email/);
  });
});

describe("portfolio intelligence", () => {
  it("keeps missing data missing and computes risk-adjusted only with a total", () => {
    const empty = portfolioRow({ id: "a", kind: "opportunity", title: "A", stage: null, evaluation: null, strategicFit: null, experiments: [], verifiedEvidence: 0, latestDecision: null });
    expect(empty.riskAdjusted).toBeNull();
    expect(Object.values(empty.dims).every((v) => v === null)).toBe(true);
    expect(empty.missing).toContain("Strategic fit");
    const full = portfolioRow({ id: "b", kind: "venture", title: "B", stage: null, evaluation: evalWith(8), strategicFit: 7, experiments: [{ outcome: "validated" }, { outcome: "validated" }], verifiedEvidence: 3, latestDecision: null });
    expect(full.weightedScore).toBe(8);
    expect(full.riskAdjusted).not.toBeNull();
    expect(full.riskAdjusted!).toBeLessThanOrEqual(8);
    expect(full.validationQuality).toBe("strong");
    const s = allocationSuggestions([empty, full]);
    expect(s[0].id).toBe("b");
    expect(s.find((x) => x.id === "a")!.suggestion).toBe("gather_data");
  });
  it("grades validation quality", () => {
    expect(validationQuality({ experiments: [], verifiedEvidence: 0 })).toBe("none");
    expect(validationQuality({ experiments: [{ outcome: "inconclusive" }], verifiedEvidence: 0 })).toBe("weak");
    expect(validationQuality({ experiments: [{ outcome: "validated" }], verifiedEvidence: 0 })).toBe("moderate");
  });
});

describe("institutional learning", () => {
  const ins = (o: Partial<Insight>): Insight => ({ id: "i", kind: "channel", title: "t", scope: "similar_context", status: "validated", cases: 1, tags: ["dental"], ventureId: null, opportunityId: null, effect: "warns", ...o });
  it("is never applied universally by default", () => {
    const ctx = { ventureId: "v2", opportunityId: null, tags: ["logistics"] };
    expect(applicableInsights([ins({})], ctx)).toHaveLength(0);
    expect(applicableInsights([ins({ scope: "general", cases: 1 })], ctx)).toHaveLength(0);
    expect(applicableInsights([ins({ scope: "general", cases: 3 })], ctx)).toHaveLength(1);
    expect(applicableInsights([ins({ status: "draft", scope: "general", cases: 3 })], ctx)).toHaveLength(0);
    expect(applicableInsights([ins({ scope: "this_venture_only", ventureId: "v1" })], ctx)).toHaveLength(0);
    expect(applicableInsights([ins({ tags: ["Logistics"] })], ctx)[0].why).toMatch(/Similar context/);
  });
  it("general scope needs validation and two cases", () => {
    expect(canGeneralise({ status: "draft", cases: 5 }).ok).toBe(false);
    expect(canGeneralise({ status: "validated", cases: 1 }).ok).toBe(false);
    expect(canGeneralise({ status: "validated", cases: 2 }).ok).toBe(true);
  });
  it("drafts insights from finished experiments only", () => {
    expect(insightFromExperiment({ id: "x", title: "t", hypothesis: "h", outcome: "inconclusive", learnings: null })).toBeNull();
    expect(insightFromExperiment({ id: "x", title: "t", hypothesis: "h", outcome: "invalidated", learnings: "no" })!.kind).toBe("failed_hypothesis");
  });
});
