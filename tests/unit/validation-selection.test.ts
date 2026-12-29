/**
 * Stage E: evidence register, customer validation programme, willingness to
 * pay, competitive validation, experiment builder, venture selection and
 * learning. Market figures come from the real Census CBP fixture rows
 * (public domain). Interview and commercial records are SIMULATED test data,
 * labelled as such, and exist only to exercise the logic.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cbpUrl, parseCbp, parseNaicsTitles, provenanceOf, type CbpStatistic } from "@/lib/market/datasets";
import type { Sourced } from "@/lib/market/market";
import type { DemandItem } from "@/lib/market/demand";
import { assess, type Assessment } from "@/lib/market/assessment";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";
import { buildEvidenceReview, type PublicEvidenceInput, type RegisterInputs } from "@/lib/customer-validation/evidence-register";
import { buildProgramme, LEADING } from "@/lib/customer-validation/programme";
import { evaluateWtp, wtpScore } from "@/lib/customer-validation/wtp";
import { buildCompetitiveValidation } from "@/lib/customer-validation/competitive";
import { buildExperiment, recommendedSequence, VALIDATION_EXPERIMENT_TYPES } from "@/lib/customer-validation/experiments";
import { scoreSubject, selectVenture, SELECTION_KEYS, SELECTION_WEIGHTS, type SubjectInput } from "@/lib/customer-validation/selection";
import { proposeSelectionCalibration, selectionConcordance, type ValidationSnapshot } from "@/lib/customer-validation/learning";
import type { CommercialRecord, CompetitorEntry, ExperimentRecord, InterviewRecord } from "@/lib/customer-validation/types";
import { PROFILE_KEYS } from "@/lib/market/profiles";

const fx = (f: string) => readFileSync(join(__dirname, "../fixtures/census", f), "utf8");
const prov = (y: number) => provenanceOf("census_cbp", { url: cbpUrl(y), vintage: String(y), retrievedAt: "2026-12-22T00:00:00Z", sha256: null });
const toMap = (rows: CbpStatistic[], y: number) => new Map<string, Sourced<CbpStatistic>>(rows.map((r) => [r.naics, { value: r, provenance: prov(y) }]));
const market = { cbpCurrent: toMap(parseCbp(fx("cbp22us-sample.csv")), 2022), cbpPrior: toMap(parseCbp(fx("cbp21us-sample.csv")), 2021), titles: parseNaicsTitles(fx("naics2017-sample.txt")), federal: new Map(), regulatory: null };
const NOW = "2026-12-29T00:00:00Z";

const item = (id: string, origin: string, text: string): DemandItem => ({ id, connectorId: "hn_algolia", url: `https://example.org/${id}`, title: `Item ${id}`, text, origin, publishedAt: "2026-11-01" });
const intel = (over: Partial<CandidateIntelligence> = {}): CandidateIntelligence => ({
  title: "Freight brokers re-key load data by hand", problemStatement: "Freight brokers re-key load data between load boards and their TMS by hand.",
  targetCustomer: "freight brokers", industry: "logistics", industryLabel: "Logistics",
  signalTypes: [{ type: "manual_workflow", label: "Manual workflow", items: 4 }],
  supportingEvidence: ["a", "b", "c", "d"].map((o, n) => ({ itemId: String(n), connectorId: "hn_algolia", url: `https://example.org/${n}`, title: `t${n}`, quote: "We re-key every load by hand.", publishedAt: null, origin: `${o}.com`, signals: ["manual_workflow"], label: "externally_sourced_evidence" as const })),
  independentSources: 4, alternatives: ["spreadsheets"], competitors: ["LoadCo"],
  potentialSolution: { text: "sync load data", label: "deterministic_extraction", status: "untested" },
  businessModel: { text: "", label: "deterministic_extraction", status: "untested", model: "vertical_software" },
  pricing: { text: "", label: "deterministic_extraction", status: "untested" },
  distribution: { text: "", label: "deterministic_extraction", status: "untested" },
  marketAttractiveness: {} as CandidateIntelligence["marketAttractiveness"],
  evidenceQuality: { grade: "moderate", reliability: 0.6, basis: "" },
  keyAssumptions: ["Brokers will trust automated sync"], majorRisks: [], missingInformation: [], validationExperiments: [],
  nextResearchAction: { kind: "competitors", text: "" }, duplicateOf: null, labels: ["deterministic_extraction"], generatedBy: "deterministic",
  ...over,
});
const items = ["a", "b", "c", "d"].map((o, n) => item(String(n), `${o}.com`, "So frustrating: we re-key every load by hand, it takes hours a day. We use spreadsheets. We would pay for a tool that syncs this, honestly $150 per month is fine."));
const A: Assessment = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: NOW });

const pub = (id: string, over: Partial<PublicEvidenceInput> = {}): PublicEvidenceInput => ({ id, connectorId: "hn_algolia", url: `https://news.example.com/item/${id}`, title: id, quote: `We re-key every load by hand and it takes hours (${id}).`, origin: `user${id}`, publishedAt: "2026-11-01", retrievedAt: NOW, contentHash: `h${id}`, verified: false, signals: ["manual_workflow"], ...over });

// SIMULATED interview records (test data only).
const interview = (n: number, over: Partial<InterviewRecord> = {}): InterviewRecord => ({
  id: `iv${n}`, interviewDate: "2026-12-10", segment: "freight brokers", intervieweeRole: "Operations manager", accountLabel: `Broker ${n}`, companySize: "10-49",
  problemConfirmed: "confirmed", frequency: "daily", currentSolution: "spreadsheets", existingSpendUsdPerYear: 1200, problemCostUsdPerYear: 9000, urgency: "high", budget: "has_budget",
  authority: "decision_maker", objections: [], statements: [`We lose a morning every week to re-keying (${n}).`], followUp: null, attachments: [], createdAt: "2026-12-10T12:00:00Z", ...over,
});
const commercial = (n: number, kind: CommercialRecord["kind"], over: Partial<CommercialRecord> = {}): CommercialRecord => ({ id: `c${n}`, kind, accountLabel: `Broker ${n}`, segment: "freight brokers", amountUsd: 2400, period: "annual", description: `${kind} from Broker ${n}`, reference: kind === "letter_of_intent" ? "LOI-2026-0" + n : null, verified: false, interviewId: null, createdAt: "2026-12-15T00:00:00Z", ...over });
const regIn = (over: Partial<RegisterInputs> = {}): RegisterInputs => ({ now: NOW, problemStatement: intel().problemStatement, targetCustomer: "freight brokers", keyAssumptions: [], hypotheses: [], assessment: A, publicEvidence: [], competitorEntries: [], interviews: [], commercial: [], experiments: [], ...over });

describe("evidence register: classification and independence", () => {
  it("classifies published statistics as verified facts and public discussion as claims", () => {
    const r = buildEvidenceReview(regIn({ publicEvidence: [pub("1"), pub("2")] }));
    expect(r.claims.find((c) => c.key === "industry_size")!.classification).toBe("verified_fact");
    expect(r.claims.find((c) => c.key === "problem_discussed")!.classification).toBe("corroborated_fact");
    expect(r.claims.find((c) => c.key === "problem_confirmed")!.classification).toBe("hypothesis");
    expect(r.claims.find((c) => c.key === "serviceable_customers")!.classification).toBe("reasonable_assumption");
    expect(r.firstHandEvidence).toBe(false);
    expect(r.note).toMatch(/nothing here validates/);
  });
  it("never counts copies of one source as independent", () => {
    const r = buildEvidenceReview(regIn({ publicEvidence: [
      pub("1"), pub("2", { contentHash: "h1" }), pub("3", { url: "https://www.news.example.com/item/1/" }),
      pub("4", { quote: "We re-key every load by hand and it takes hours (1).", url: "https://mirror.example.net/x", contentHash: null }),
      pub("5", { origin: "user1", contentHash: "h5", url: "https://news.example.com/item/5" }),
    ] }));
    expect(r.duplicates.map((d) => d.id).sort()).toEqual(["2", "3", "4"]);
    expect(r.independentPublicSources).toBe(1);
    expect(r.claims.find((c) => c.key === "problem_discussed")!.classification).toBe("single_source_claim");
  });
  it("many public sources still do not validate the problem", () => {
    const many = Array.from({ length: 12 }, (_, n) => pub(String(n + 10)));
    const r = buildEvidenceReview(regIn({ publicEvidence: many }));
    expect(r.independentPublicSources).toBe(12);
    expect(r.claims.find((c) => c.key === "problem_confirmed")!.classification).toBe("hypothesis");
    expect(r.unsupported.some((u) => u.key === "problem_confirmed")).toBe(true);
    const s = scoreSubject(subject("x", { review: r }));
    expect(s.readiness).toBe("insufficient_evidence");
  });
  it("flags stale evidence and conflicting interviews", () => {
    const r = buildEvidenceReview(regIn({
      publicEvidence: [pub("old", { publishedAt: "2022-01-01" })],
      interviews: [interview(1), interview(2), interview(3, { problemConfirmed: "not_confirmed" }), interview(4, { problemConfirmed: "not_confirmed" })],
    }));
    expect(r.stale.some((x) => x.id === "old")).toBe(true);
    const c = r.conflicts.find((x) => x.key === "problem_confirmation")!;
    expect(c.blocking).toBe(true);
    expect(r.claims.find((x) => x.key === "problem_confirmed")!.classification).toBe("user_provided");
  });
  it("detects a duplicated interview and keeps each item's metadata", () => {
    const r = buildEvidenceReview(regIn({ interviews: [interview(1), { ...interview(1), id: "iv1b" }] }));
    expect(r.duplicates.some((d) => d.id === "interview:iv1b")).toBe(true);
    const it0 = r.items.find((x) => x.id === "interview:iv1")!;
    for (const k of ["source", "publisher", "retrievedAt", "evidenceDate", "reliability", "corroboration", "confidence", "verification"] as const) expect(it0).toHaveProperty(k);
  });
});

describe("customer validation programme", () => {
  const p = buildProgramme(intel(), A, NOW);
  it("separates facts from assumptions in the ICP", () => {
    expect(p.icp.industry.basis).toBe("assumption");
    expect(p.icp.decisionMaker.basis).toBe("unknown");
    expect(p.icp.segments.every((s) => s.basis === "fact" || s.basis === "unknown")).toBe(true);
  });
  it("generates 15–20 non-leading questions and eight untested hypotheses", () => {
    expect(p.questions.length).toBeGreaterThanOrEqual(15);
    expect(p.questions.length).toBeLessThanOrEqual(20);
    for (const q of p.questions) expect(LEADING.test(q.question)).toBe(false);
    expect(p.questions.some((q) => /would you (buy|pay)/i.test(q.question))).toBe(false);
    expect(p.hypotheses.map((h) => h.key)).toEqual(["core_problem", "frequency", "severity", "workaround", "cost", "impact", "alternatives", "why_alternatives_fail"]);
    expect(p.hypotheses.every((h) => h.status === "untested")).toBe(true);
    expect(LEADING.test("Wouldn't you agree this is painful?")).toBe(true);
  });
  it("marks personal fields in the template", () => {
    expect(p.template.filter((f) => f.personal).map((f) => f.key)).toEqual(["contactName", "contactEmail", "organizationName"]);
  });
});

describe("willingness to pay: kept distinct by strength", () => {
  it("never treats interest or statements as purchase intent", () => {
    const w = evaluateWtp([interview(1)], [commercial(1, "survey_interest"), commercial(2, "interview_interest"), commercial(3, "stated_wtp")], A);
    expect(w.strength).toBe("stated");
    expect(w.committedUsdPerYear).toBe(0);
    expect(w.paidUsd).toBe(0);
    expect(wtpScore(w)).toBeLessThanOrEqual(3);
    expect(w.ladder.map((l) => l.kind)).toEqual(["survey_interest", "interview_interest", "stated_wtp", "letter_of_intent", "signed_agreement", "deposit", "revenue"]);
  });
  it("counts only verified deposits and revenue as money received", () => {
    const w = evaluateWtp([], [commercial(1, "deposit", { amountUsd: 500, verified: false }), commercial(2, "revenue", { amountUsd: 200, period: "monthly", verified: true })], A);
    expect(w.strength).toBe("paid");
    expect(w.paidUsd).toBe(200);
    expect(w.committedUsdPerYear).toBe(2400);
    expect(w.caveats.join(" ")).toMatch(/not yet verified/);
  });
  it("public statements alone are labelled as such", () => {
    expect(evaluateWtp([], [], A).strength).toBe("public_statements_only");
  });
});

describe("competitive validation", () => {
  it("covers the seven categories and never invents pricing", () => {
    const entries: CompetitorEntry[] = [{ id: "e1", name: "LoadSync", category: "direct", product: "Load board sync", targetCustomer: null, pricing: null, pricingSourceUrl: null, positioning: null, distribution: null, strengths: [], weaknesses: ["No TMS integration"], complaints: [], sources: ["https://loadsync.example.com"], researchedAt: "2026-12-01" }];
    const v = buildCompetitiveValidation(A, entries, ["spreadsheets", "in-house scripts"]);
    expect(v.byCategory).toHaveLength(7);
    const ls = v.cards.find((c) => c.name === "LoadSync")!;
    expect(ls.pricing).toBeNull();
    expect(ls.unknown).toContain("pricing");
    expect(v.cards.find((c) => c.name === "spreadsheets")!.category).toBe("manual_workflow");
    expect(v.cards.find((c) => c.name === "in-house scripts")!.category).toBe("internal_build");
  });
});

describe("experiment builder", () => {
  const ctx = { title: "Freight sync", segment: "freight brokers", icp: null, hypotheses: [], acvUsd: 2400, acvSource: "wtp_statement", priceLowUsdPerYear: null, priceHighUsdPerYear: null };
  it("prepares every type at zero cost, with thresholds, sample size and approval gates", () => {
    for (const t of VALIDATION_EXPERIMENT_TYPES) {
      const e = buildExperiment(t.value, ctx);
      expect(e.estCostMaxUsd).toBe(0);
      expect(e.successCriteria.length).toBeGreaterThan(10);
      expect(e.failureCriteria.length).toBeGreaterThan(10);
      expect(e.sampleRationale.length).toBeGreaterThan(10);
      expect(e.gates.length).toBeGreaterThan(0);
    }
    expect(buildExperiment("landing_page", ctx).gates).toContain("publishing");
    expect(buildExperiment("letter_of_intent", ctx).gates).toContain("commercial_commitment");
    expect(buildExperiment("customer_discovery", ctx).gates).toContain("personal_data");
  });
  it("designs pricing tiers from an anchor and labels it", () => {
    const e = buildExperiment("pricing_test", ctx);
    expect(e.pricing!.tiers.map((t) => t.priceUsdPerMonth)).toEqual([100, 200, 400]);
    expect(e.pricing!.anchorBasis).toMatch(/not a validated price/);
    expect(e.method.join(" ")).toMatch(/Never take payment/);
  });
  it("sequences experiments from cheap evidence to commitments", () => {
    expect(recommendedSequence({ interviews: 2, problemConfirmedAccounts: 1, hasStatedWtp: false, hasLoi: false })[0]).toBe("customer_discovery");
    expect(recommendedSequence({ interviews: 10, problemConfirmedAccounts: 8, hasStatedWtp: true, hasLoi: false })[0]).toBe("letter_of_intent");
  });
});

function subject(id: string, over: Partial<SubjectInput> = {}): SubjectInput {
  const interviews = over.interviews ?? [];
  const comm = (over as { commercial?: CommercialRecord[] }).commercial ?? [];
  const experiments = over.experiments ?? [];
  const review = over.review ?? buildEvidenceReview(regIn({ interviews, commercial: comm, experiments, publicEvidence: [pub(`${id}1`), pub(`${id}2`)] }));
  return { candidateId: id, title: `Candidate ${id}`, status: "pending_review", profile: "vertical_saas", assessment: A, review, wtp: over.wtp ?? evaluateWtp(interviews, comm, A),
    competition: over.competition ?? buildCompetitiveValidation(A, [], ["spreadsheets"]), interviews, experiments, ...over };
}
const done = (id: string, outcome: ExperimentRecord["outcome"]): ExperimentRecord => ({ id, type: "customer_discovery", title: id, hypothesis: "h", status: "completed", outcome, results: "r", completedAt: "2026-12-20T00:00:00Z" });

describe("venture selection", () => {
  it("weights differ by business-model profile and cover all 17 criteria", () => {
    expect(SELECTION_KEYS).toHaveLength(17);
    for (const p of PROFILE_KEYS) expect(Object.keys(SELECTION_WEIGHTS[p]).sort()).toEqual([...SELECTION_KEYS].sort());
    expect(SELECTION_WEIGHTS.service_business.scalability).toBeLessThan(SELECTION_WEIGHTS.b2b_saas.scalability);
    const s = scoreSubject(subject("a"));
    expect(s.criteria).toHaveLength(17);
    expect(s.criteria.find((c) => c.key === "market_size")!.source).toBe("published_statistic");
  });
  it("recommends no pilot when nothing is validated (no forced winner)", () => {
    const sel = selectVenture([subject("a"), subject("b"), subject("c"), subject("d")], NOW);
    expect(sel.outcome).toBe("none_ready");
    expect(sel.recommendation).toBeNull();
    expect(sel.shortlist).toHaveLength(3);
    expect(sel.noneReadyReason).toMatch(/No candidate meets every pilot gate/);
  });
  it("recommends a pilot only when every evidence gate is met", () => {
    const ivs = Array.from({ length: 9 }, (_, n) => interview(n + 1));
    const comm = [commercial(1, "letter_of_intent"), commercial(2, "letter_of_intent")];
    const ready = subject("r", { interviews: ivs, experiments: [done("e1", "supported")], ...({ commercial: comm } as object) });
    const almost = subject("m", { interviews: ivs, experiments: [], ...({ commercial: comm } as object) });
    const sel = selectVenture([subject("a"), almost, ready], NOW);
    expect(scoreSubject(ready).readiness).toBe("ready_for_pilot");
    expect(scoreSubject(almost).readiness).toBe("needs_validation");
    expect(sel.outcome).toBe("pilot_recommended");
    expect(sel.recommendation!.candidateId).toBe("r");
    const r = sel.recommendation!;
    for (const k of ["thesis", "targetCustomer", "problem", "marketEvidence", "commercialOpportunity", "positioning", "businessModel", "mvpScope", "goToMarket", "operatingCosts", "assumptions", "risks", "milestones", "reasonsToProceed", "reasonsToReject"] as const) expect(r[k]).toBeTruthy();
    expect(r.operatingCosts.every((c) => c.monthlyUsd === 0)).toBe(true);
    expect(r.marketEvidence.join(" ")).toMatch(/user-provided/);
    expect(sel.shortlist[0].candidateId).toBe("r");
  });
  it("never counts a partial confirmation as confirmed", () => {
    const ivs = Array.from({ length: 9 }, (_, n) => interview(n + 1, n >= 4 ? { problemConfirmed: "partially" } : {}));
    const comm = [commercial(1, "letter_of_intent"), commercial(2, "letter_of_intent")];
    const s = scoreSubject(subject("p", { interviews: ivs, experiments: [done("e1", "supported")], ...({ commercial: comm } as object) }));
    expect(s.gates.find((g) => g.key === "problem_confirmed")!.met).toBe(false);
    expect(s.readiness).not.toBe("ready_for_pilot");
    const claim = buildEvidenceReview(regIn({ interviews: ivs })).claims.find((c) => c.key === "problem_confirmed")!;
    expect(claim.basis).toMatch(/^4 account/);
  });
  it("prices the pilot per account, annualised, not as the sum of commitments", () => {
    const ivs = Array.from({ length: 9 }, (_, n) => interview(n + 1));
    const comm = [commercial(1, "letter_of_intent", { amountUsd: 3000 }), commercial(2, "letter_of_intent", { amountUsd: 250, period: "monthly" })];
    const r = selectVenture([subject("r", { interviews: ivs, experiments: [done("e1", "supported")], ...({ commercial: comm } as object) })], NOW).recommendation!;
    // Both are $3,000 a year per account: $250 a month, not $500 (the sum) or $3,250/12.
    expect(r.businessModel).toMatch(/about \$250\/month per account/);
    expect(r.problem.length).toBeLessThanOrEqual(401);
    expect(r.problem).not.toMatch(/\S…\S/);
  });
  it("rejects a candidate whose experiment refuted it", () => {
    expect(scoreSubject(subject("x", { interviews: [interview(1)], experiments: [done("e", "refuted")] })).readiness).toBe("rejected");
  });
});

describe("learning: calibration safeguards", () => {
  const snap = (o: ValidationSnapshot["outcome"], sev: number, day: number): ValidationSnapshot => ({ outcome: o, recordedAt: `2026-12-${String(day).padStart(2, "0")}`, scores: { problem_severity: sev, market_size: 3, competitive_intensity: 6 - sev } });
  it("refuses to calibrate on too few outcomes", () => {
    const p = proposeSelectionCalibration([snap("problem_confirmed", 4, 1), snap("problem_not_confirmed", 2, 2)], SELECTION_WEIGHTS.b2b_saas);
    expect(p.sufficient).toBe(false);
    expect(p.proposedWeights).toBeNull();
  });
  it("proposes small bounded steps that improve the holdout, never applying them", () => {
    const xs: ValidationSnapshot[] = [];
    for (let i = 0; i < 8; i++) xs.push(snap("problem_confirmed", 4 + (i % 2) * 0.5, i + 1));
    for (let i = 0; i < 8; i++) xs.push(snap("problem_not_confirmed", 2, i + 10));
    const w = { ...SELECTION_WEIGHTS.b2b_saas, competitive_intensity: 2.5 };
    const p = proposeSelectionCalibration(xs, w);
    expect(p.sufficient).toBe(true);
    for (const c of p.changes) expect(Math.abs(c.to - c.from)).toBeLessThanOrEqual(0.25);
    if (p.proposedWeights) expect(selectionConcordance(xs, p.proposedWeights)!).toBeGreaterThan(selectionConcordance(xs, w)!);
    expect(w.competitive_intensity).toBe(2.5);
  });
});
