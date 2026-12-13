import { describe, expect, it } from "vitest";
import { isValidScore, scoreCaveat, summarizeScores, type DimensionScore, type ScoreDimension } from "@/lib/domain/scoring";

const dims: ScoreDimension[] = [
  { id: "a", key: "pain", name: "Pain", weight: 2, isActive: true },
  { id: "b", key: "market", name: "Market", weight: 1, isActive: true },
  { id: "c", key: "comp", name: "Competition", weight: 1, isActive: true },
  { id: "d", key: "old", name: "Retired", weight: 5, isActive: false },
];
const s = (dimensionId: string, score: number, extra: Partial<DimensionScore> = {}): DimensionScore => ({
  dimensionId, score, confidence: "medium", evidenceCount: 0, verifiedEvidenceCount: 0, ...extra,
});

describe("isValidScore", () => {
  it("accepts integers 1–10 only", () => {
    expect(isValidScore(1)).toBe(true);
    expect(isValidScore(10)).toBe(true);
    for (const bad of [0, 11, 5.5, NaN, "5", null, undefined]) expect(isValidScore(bad)).toBe(false);
  });
});

describe("summarizeScores", () => {
  it("reports not_scored with null scores when nothing is scored", () => {
    const r = summarizeScores(dims, []);
    expect(r.weightedScore).toBeNull();
    expect(r.unweightedScore).toBeNull();
    expect(r.readiness).toBe("not_scored");
    expect(r.completeness).toBe(0);
    expect(r.gaps.map((g) => g.dimensionId)).toEqual(["a", "b", "c"]);
    expect(r.gaps.every((g) => g.reasons.includes("unscored"))).toBe(true);
  });

  it("computes the weighted mean over scored active dimensions only", () => {
    const r = summarizeScores(dims, [s("a", 8), s("b", 5), s("d", 1)]);
    // (8*2 + 5*1) / 3 = 7.0 ; inactive "d" ignored
    expect(r.weightedScore).toBe(7);
    expect(r.unweightedScore).toBe(6.5);
    expect(r.scoredCount).toBe(2);
    expect(r.activeCount).toBe(3);
    expect(r.readiness).toBe("incomplete");
    expect(r.completeness).toBeCloseTo(2 / 3);
  });

  it("ignores invalid scores", () => {
    const r = summarizeScores(dims, [s("a", 0), s("b", 11), s("c", 7)]);
    expect(r.scoredCount).toBe(1);
    expect(r.weightedScore).toBe(7);
  });

  it("falls back to the plain mean when all weights are zero", () => {
    const zero = dims.map((d) => ({ ...d, weight: 0 }));
    const r = summarizeScores(zero, [s("a", 4), s("b", 6), s("c", 8)]);
    expect(r.weightedScore).toBe(6);
    expect(r.readiness).toBe("complete");
  });

  it("tracks evidence coverage and evidence gaps", () => {
    const r = summarizeScores(dims, [
      s("a", 8, { evidenceCount: 2, verifiedEvidenceCount: 1 }),
      s("b", 6, { evidenceCount: 1, verifiedEvidenceCount: 0, confidence: "low" }),
      s("c", 5),
    ]);
    expect(r.evidenceCoverage).toBeCloseTo(2 / 3);
    expect(r.verifiedCoverage).toBeCloseTo(1 / 3);
    const gap = Object.fromEntries(r.gaps.map((g) => [g.dimensionId, g.reasons]));
    expect(gap.a).toBeUndefined();
    expect(gap.b).toEqual(["no_verified_evidence", "low_confidence"]);
    expect(gap.c).toEqual(["no_evidence"]);
  });
});

describe("scoreCaveat", () => {
  it("never presents a score as validation", () => {
    const r = summarizeScores(dims, [s("a", 9)]);
    const caveat = scoreCaveat(r);
    expect(caveat).toMatch(/not proof of validation/);
    expect(caveat).toMatch(/provisional — 1\/3/);
    expect(caveat).toMatch(/0% of scores backed by verified evidence/);
    expect(scoreCaveat(summarizeScores(dims, []))).toBe("Not yet scored.");
  });
});
