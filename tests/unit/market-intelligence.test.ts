/**
 * Stage D: market intelligence, sizing, demand, competition, commercial score,
 * prioritization, validation pack and calibration. Fixtures are real rows
 * from the Census County Business Patterns 2021/2022 national files (public
 * domain), so the expected numbers are the published ones.
 */
import { readFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CBP_VINTAGES, DATASETS, cbpUrl, federalRegisterCountUrl, lastCompleteFiscalYear, matchSecCompany, normalizeCompanyName, parseCbp, parseCsvLine,
  parseFederalRegisterCount, parseNaicsTitles, parseSecRevenue, parseSecTickers, parseUsaspendingNaics, provenanceOf, unzipEntries, usaspendingNaicsBody,
  type CbpStatistic,
} from "@/lib/market/datasets";
import { mapSegment } from "@/lib/market/naics";
import { buildMarketIntelligence, type Sourced } from "@/lib/market/market";
import { sig2, sizeOpportunity, median } from "@/lib/market/sizing";
import { analyseDemand, parsePricePoints, type DemandItem } from "@/lib/market/demand";
import { buildLandscape } from "@/lib/market/competition";
import { scoreCommercial, toCriterionAssessments } from "@/lib/market/commercial";
import { PROFILES, PROFILE_KEYS, defaultProfile, DIMENSION_KEYS } from "@/lib/market/profiles";
import { prioritize, rankPortfolio } from "@/lib/market/prioritize";
import { buildValidationPack } from "@/lib/market/experiments";
import { concordance, proposeCalibration, type OutcomeSnapshot } from "@/lib/market/feedback";
import { assess, dataNeeds } from "@/lib/market/assessment";
import { evaluate } from "@/lib/intelligence/evaluation";
import { SCHEDULABLE_CONNECTORS } from "@/lib/discovery/connectors";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";

const fx = (f: string) => readFileSync(join(__dirname, "../fixtures/census", f), "utf8");
const cbp22 = parseCbp(fx("cbp22us-sample.csv"));
const cbp21 = parseCbp(fx("cbp21us-sample.csv"));
const titles = parseNaicsTitles(fx("naics2017-sample.txt"));
const prov = (y: number) => provenanceOf("census_cbp", { url: cbpUrl(y), vintage: String(y), retrievedAt: "2026-12-22T00:00:00Z", sha256: null });
const toMap = (rows: CbpStatistic[], y: number) => new Map<string, Sourced<CbpStatistic>>(rows.map((r) => [r.naics, { value: r, provenance: prov(y) }]));
const cur = toMap(cbp22, 2022), prior = toMap(cbp21, 2021);

describe("datasets: parsers and provenance", () => {
  it("parses CBP national rows (all legal forms only) with published values", () => {
    const md = cbp22.find((r) => r.naics === "621111")!;
    expect(cbp22.filter((r) => r.naics === "621111")).toHaveLength(1); // the corporation (lfo C) row is skipped
    expect(md.establishments).toBe(197_739);
    expect(md.employees).toBe(2_582_111);
    expect(md.annualPayrollUsd).toBe(263_986_588_000);
    expect(md.bySize["n<5"]).toBe(102_506);
    expect(md.bySize.n1000).toBe(93);
    expect(cbp22.find((r) => r.naics === "total")!.establishments).toBe(8_298_562);
    expect(cbp22.find((r) => r.naics === "6211")!.establishments).toBe(210_756);
  });
  it("keeps suppressed or missing values null, never zero", () => {
    const head = '"uscode","naics","lfo","emp_nf","emp","ap","est","n<5"';
    const [r] = parseCbp(`${head}\n"98","999999","-","D",,"S","12",`);
    expect(r.employees).toBeNull();
    expect(r.annualPayrollUsd).toBeNull();
    expect(r.bySize["n<5"]).toBeNull();
    expect(r.establishments).toBe(12);
    expect(() => parseCbp('"a","b"\n1,2')).toThrow(/County Business Patterns/);
  });
  it("parses CSV quoting and NAICS titles", () => {
    expect(parseCsvLine('"a, b","c""d",3')).toEqual(["a, b", 'c"d', "3"]);
    expect(titles["621111"]).toMatch(/Offices of Physicians/);
    expect(titles["6211"]).toBe("Offices of Physicians");
  });
  it("extracts a deflated ZIP entry and rejects oversize or non-ZIP input", () => {
    const zip = makeZip("cbp22us.txt", Buffer.from(fx("cbp22us-sample.csv")));
    const [e] = unzipEntries(zip);
    expect(e.name).toBe("cbp22us.txt");
    expect(parseCbp(e.data.toString("utf8")).length).toBe(cbp22.length);
    expect(() => unzipEntries(zip, 100)).toThrow(/larger than allowed/);
    expect(() => unzipEntries(Buffer.from("not a zip at all, definitely not"))).toThrow(/Not a ZIP/);
  });
  it("parses USAspending, SEC and Federal Register responses without inventing values", () => {
    const fy = lastCompleteFiscalYear(new Date("2026-12-22T00:00:00Z"));
    expect(fy).toBe(2026);
    expect(lastCompleteFiscalYear(new Date("2026-05-01T00:00:00Z"))).toBe(2025);
    expect(usaspendingNaicsBody("621111", 2026).filters.time_period[0]).toEqual({ start_date: "2025-10-01", end_date: "2026-09-30" });
    expect(parseUsaspendingNaics({ results: [{ code: "621111", name: "Offices", amount: 8453941653.62 }] }, "621111", fy).obligationsUsd).toBe(8453941654);
    expect(parseUsaspendingNaics({ results: [] }, "621111", fy).obligationsUsd).toBe(0);
    const cos = parseSecTickers({ 0: { cik_str: 320193, ticker: "AAPL", title: "Apple Inc." }, 1: { cik_str: 1, ticker: "TRK", title: "Trucker Tools Holdings, LLC" } });
    expect(normalizeCompanyName("Apple Inc.")).toBe("apple");
    expect(matchSecCompany("Apple", cos)?.cik).toBe(320193);
    expect(matchSecCompany("Apple Pie Software", cos)).toBeNull(); // exact only, never fuzzy
    expect(matchSecCompany("ab", cos)).toBeNull();
    const rev = parseSecRevenue({ entityName: "Apple Inc.", units: { USD: [
      { val: 90e9, fy: 2024, fp: "FY", form: "10-K", start: "2024-07-01", end: "2024-09-28", filed: "2024-11-01" }, // a quarter on the 10-K
      { val: 391e9, fy: 2024, fp: "FY", form: "10-K", start: "2023-10-01", end: "2024-09-28", filed: "2024-11-01", accn: "a" },
      { val: 383e9, fy: 2023, fp: "FY", form: "10-K", start: "2022-09-25", end: "2023-09-30", filed: "2023-11-03" },
      { val: 1e9, fy: 2025, fp: "Q1", form: "10-Q", start: "2024-09-29", end: "2024-12-28" },
    ] } }, 320193, "Revenues");
    expect(rev.revenueUsd).toBe(391e9);
    expect(rev.fiscalYear).toBe(2024);
    expect(parseSecRevenue({}, 1, "Revenues").revenueUsd).toBeNull();
    const url = federalRegisterCountUrl("freight broker", "2025-01-01");
    expect(url).toMatch(/^https:\/\/www\.federalregister\.gov\/api\/v1\/documents\.json\?/);
    const fr = parseFederalRegisterCount({ count: 42, results: [{ title: "Broker rule", type: "Rule", publication_date: "2026-01-02", html_url: "https://www.federalregister.gov/d/1" }, { title: "x", html_url: "https://evil.example/" }] }, "freight broker", "2025-01-01");
    expect(fr.documents).toBe(42);
    expect(fr.recent).toHaveLength(1);
  });
  it("registers every dataset with provenance, licence, methodology and limitations, none schedulable as discovery", () => {
    for (const d of Object.values(DATASETS)) {
      expect(d.license).toMatch(/public domain/i);
      expect(d.methodology.length).toBeGreaterThan(20);
      expect(d.limitations.length).toBeGreaterThan(0);
      expect(d.connector.paid).toBe(false);
      expect(d.connector.hosts.length).toBeGreaterThan(0);
      expect(SCHEDULABLE_CONNECTORS).not.toContain(d.connector.id);
    }
    expect(CBP_VINTAGES[0]).toBeGreaterThan(CBP_VINTAGES[1]);
    expect(prov(2022).limitations.join(" ")).toMatch(/establishments/i);
  });
});

describe("segment → NAICS mapping", () => {
  it("maps named segments with rationale and fit, and refuses to guess", () => {
    expect(mapSegment("freight brokers", "logistics").mapping?.codes).toEqual(["488510"]);
    expect(mapSegment("clinics", "healthcare_admin").mapping?.fit).toBe("partial");
    expect(mapSegment("small businesses", null).mapping?.codes).toEqual(["total"]);
    const c = mapSegment("consumers", "fintech");
    expect(c.mapping).toBeNull();
    expect(c.reason).toMatch(/households/);
    expect(mapSegment("developers", null).mapping).toBeNull();
    expect(mapSegment(null, "healthcare_admin").mapping?.rationale).toMatch(/fallback/i);
    expect(mapSegment(null, "b2b_saas").mapping).toBeNull();
  });
});

describe("market intelligence", () => {
  const base = { cbpCurrent: cur, cbpPrior: prior, titles, federal: new Map(), regulatory: null, signalTypes: [], quotes: [] };
  it("counts customers bottom-up from published size classes, with provenance", () => {
    const m = buildMarketIntelligence({ ...base, segment: "freight brokers", industry: "logistics" });
    expect(m.industrySize.establishments.value).toBe(22_383);
    expect(m.potentialCustomers.value).toBe(21_801); // 1–99 employees, CBP 2022
    expect(m.potentialCustomers.label).toBe("externally_sourced");
    expect(m.potentialCustomers.sources[0].url).toBe(cbpUrl(2022));
    expect(m.potentialCustomers.basis).toMatch(/Assumption/);
    expect(m.growth.establishmentsPct.value).toBe(2.5); // 21,832 → 22,383
    expect(m.fragmentation.value?.band).toBe("highly_fragmented"); // 19,115 / 22,383 under 20
    expect(m.existingExpenditure.privateSpend.value).toBeNull();
    expect(m.technologyAdoption.value).toBeNull();
    expect(m.targetIndustry.codes[0].title).toBe("Freight Transportation Arrangement");
  });
  it("sums several codes only when all are published; a size override is labelled", () => {
    const m = buildMarketIntelligence({ ...base, segment: "carriers", industry: "logistics", sizeOverride: { min: 1, max: 49 } });
    expect(m.potentialCustomers.value).toBe(167_841);
    expect(m.potentialCustomers.range?.rationale).toMatch(/person/);
    const multi = buildMarketIntelligence({ ...base, segment: null, industry: "logistics" }); // 484 + 488510
    expect(multi.industrySize.establishments.value).toBe(174_556 + 22_383);
    const missing = buildMarketIntelligence({ ...base, segment: "clinics", industry: "healthcare_admin" }); // 6212, 6213 absent from fixture
    expect(missing.industrySize.establishments.value).toBeNull();
    expect(missing.industrySize.establishments.basis).toMatch(/not published for 6212, 6213/);
  });
  it("leaves everything unknown for unmappable segments and before retrieval", () => {
    const m = buildMarketIntelligence({ ...base, segment: "consumers", industry: "fintech" });
    expect(m.potentialCustomers.value).toBeNull();
    expect(m.potentialCustomers.label).toBe("unknown");
    expect(m.gaps.join(" ")).toMatch(/households/);
    const empty = buildMarketIntelligence({ ...base, cbpCurrent: new Map(), cbpPrior: new Map(), segment: "law firms", industry: null });
    expect(empty.industrySize.establishments.value).toBeNull();
    expect(empty.growth.establishmentsPct.value).toBeNull();
  });
  it("labels federal obligations as government purchases, not customer spend", () => {
    const fed = new Map([["488510", { value: { naics: "488510", name: null, obligationsUsd: 1_234_567, fiscalYear: 2026 }, provenance: provenanceOf("usaspending_naics", { url: "https://api.usaspending.gov/x", vintage: "FY2026", retrievedAt: "", sha256: null }) }]]);
    const m = buildMarketIntelligence({ ...base, federal: fed, segment: "freight brokers", industry: "logistics" });
    expect(m.existingExpenditure.federalObligationsUsd.value).toBe(1_234_567);
    expect(m.existingExpenditure.federalObligationsUsd.basis).toMatch(/not what these businesses spend/);
  });
});

const item = (id: string, origin: string, text: string, connectorId = "hn_algolia"): DemandItem => ({ id, connectorId, url: `https://example.org/${id}`, title: `Item ${id}`, text, origin, publishedAt: "2026-11-01" });

describe("demand intelligence", () => {
  it("separates complaints from buying intent and never counts mentions", () => {
    const items = [
      item("1", "a.com", "This is so frustrating. We re-key every load by hand and it takes hours each day."),
      item("2", "b.com", "Honestly a nightmare. We use spreadsheets and copy and paste between systems."),
      item("3", "c.com", "Painful process, costs us 10 hours a week."),
    ];
    const d = analyseDemand({ items, alternatives: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, pricePoints: [], regulatoryDocuments: null });
    expect(d.complaintVsIntent.intentOrigins).toBe(0);
    expect(d.complaintVsIntent.note).toMatch(/nobody in the sources says they pay/);
    expect(d.willingnessToPay.basis).toMatch(/Unknown/);
    expect(d.score.tiers.length).toBe(8);
    expect(d.score.tiers.find((t) => t.key === "mentions")!.points).toBe(0);
    expect(d.workarounds.named).toContain("spreadsheets");
    expect(["weak", "emerging"]).toContain(d.score.band);
  });
  it("caps online text below strong without verification and a validation result", () => {
    const items = ["a", "b", "c", "d"].map((o, n) => item(String(n), `${o}.com`, "Frustrating and painful, it takes forever and costs us $500 a month. We use spreadsheets as a workaround. We would pay for a tool that fixes this."));
    const d = analyseDemand({ items, alternatives: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, pricePoints: [], regulatoryDocuments: null });
    expect(d.score.points).toBeLessThanOrEqual(6);
    expect(d.score.band).not.toBe("strong");
    const v = analyseDemand({ items, alternatives: [], verifiedEvidence: 2, validation: { validated: 1, invalidated: 0, inconclusive: 0 }, pricePoints: [], regulatoryDocuments: null });
    expect(v.score.band).toBe("strong");
    const inv = analyseDemand({ items, alternatives: [], verifiedEvidence: 2, validation: { validated: 0, invalidated: 1, inconclusive: 0 }, pricePoints: [], regulatoryDocuments: null });
    expect(inv.score.points).toBeLessThanOrEqual(3);
  });
  it("ignores simulated and quarantined items and parses price points", () => {
    const d = analyseDemand({ items: [{ ...item("s", "x.com", "We would pay $99 per month."), simulated: true }, { ...item("q", "y.com", "We would pay."), quarantined: true }], alternatives: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, pricePoints: [], regulatoryDocuments: null });
    expect(d.frequency.mentions).toBe(0);
    expect(d.score.band).toBe("none");
    const pp = parsePricePoints("Plans start at $49/month. Enterprise is $12k per year. Pro is $15 per user per month.", null, "competitor_price");
    expect(pp.map((p) => p.amountUsdPerYear)).toEqual([588, 12000, 180]);
    expect(pp[2].perSeat).toBe(true);
  });
});

describe("competition", () => {
  const comp = (name: string, obs: { aspect: string; statement: string }[] = [], profiled = true) => ({
    name, profiled, website: null, lastResearchedAt: "2026-12-01", sec: null,
    observations: obs.map((o) => ({ ...o, sourceUrl: "https://example.org/p", observedAt: "2026-12-01", kind: "observed" as const })),
  });
  it("does not treat few visible competitors as attractive", () => {
    const L = buildLandscape({ competitors: [], alternatives: ["spreadsheets"], segments: ["freight brokers"], underservedQuotes: [], items: [], signalTypes: [] });
    expect(L.visibility.note).toMatch(/not mapped yet, not that it is empty|not been mapped yet/);
    expect(L.visibility.researched).toBe(false);
    expect(L.substitutes).toContain("spreadsheets");
    expect(L.underservedSegments[0].basis).toMatch(/unknown/);
  });
  it("reads pricing, segments, complaints and differentiation from sourced observations", () => {
    const L = buildLandscape({
      competitors: [comp("LoadCo", [{ aspect: "pricing", statement: "Starts at $99/month" }, { aspect: "customers", statement: "Mid-size carriers" }, { aspect: "complaint", statement: "Too expensive for small brokers" }]), comp("Other", [], false)],
      alternatives: ["excel", "quickbooks"], segments: ["freight brokers"], underservedQuotes: [],
      items: [{ text: "LoadCo is too expensive and hard to set up. We still re-enter data manually.", url: "https://example.org/r", origin: "r.com", publishedAt: null }], signalTypes: [],
    });
    expect(L.direct[0].type).toBe("direct");
    expect(L.direct[1].type).toBe("direct_unconfirmed");
    expect(L.pricing.lowUsdPerYear).toBe(1188);
    expect(L.indirect).toEqual(expect.arrayContaining(["excel", "quickbooks"]));
    expect(L.differentiation.map((d) => d.opportunity)).toEqual(expect.arrayContaining(["Lower price or simpler packaging", "Automate the manual step"]));
    expect(L.underservedSegments[0].segment).toBe("freight brokers");
    expect(L.visibility.profiled).toBe(1);
  });
});

describe("sizing", () => {
  const counts = (n: number | null) => ({ value: n, basis: "test", label: n == null ? "unknown" as const : "externally_sourced" as const, sources: [] });
  const ctx = { fragmentation: "highly_fragmented" as const, buyerRoles: ["owner"], purchaseProcessKnown: false, regulatoryDocuments: null, regulatedIndustry: false, integrationsMentioned: false };
  it("computes TAM/SAM/SOM only with an evidenced price, rounded to two significant figures", () => {
    const s = sizeOpportunity({ profile: "vertical_saas", allEstablishments: counts(22_383), serviceableCustomers: counts(21_801), pricePoints: [{ amountUsdPerYear: 1188, period: "month", perSeat: false, text: "", url: null, kind: "competitor_price" }, { amountUsdPerYear: 2400, period: "year", perSeat: false, text: "", url: null, kind: "competitor_price" }], context: ctx });
    expect(s.acv.source).toBe("competitor_price");
    expect(s.acv.valueUsd).toBe(1800); // median of 1,188 and 2,400 = 1,794 → 1,800
    expect(s.samUsd.value).toBe(sig2(21_801 * 1794));
    expect(s.tamUsd.value).toBe(sig2(22_383 * 1794));
    expect(s.somScenarios?.label).toBe("assumption");
    expect(s.somScenarios?.scenarios.find((x) => x.name === "base")?.customers).toBe(Math.round(21_801 * 0.02));
    expect(s.grossMargin.label).toBe("heuristic");
  });
  it("keeps every dollar figure blank without price evidence", () => {
    const s = sizeOpportunity({ profile: "b2b_saas", allEstablishments: counts(22_383), serviceableCustomers: counts(21_801), pricePoints: [], context: ctx });
    expect(s.acv.valueUsd).toBeNull();
    expect(s.tamUsd.value).toBeNull();
    expect(s.samUsd.value).toBeNull();
    expect(s.somScenarios).toBeNull();
    expect(s.caveats[0]).toMatch(/No evidenced price/);
  });
  it("labels a person's assumption and prefers observed prices over statements", () => {
    const a = sizeOpportunity({ profile: "b2b_saas", allEstablishments: counts(100), serviceableCustomers: counts(80), pricePoints: [{ amountUsdPerYear: 5000, period: "year", perSeat: false, text: "", url: null, kind: "wtp_statement" }], assumptions: { acvUsd: 3000 }, context: ctx });
    expect(a.acv.source).toBe("person_assumption");
    expect(a.caveats.join(" ")).toMatch(/person's assumption/);
    expect(sizeOpportunity({ profile: "b2b_saas", allEstablishments: counts(null), serviceableCustomers: counts(null), pricePoints: [], context: ctx }).acquisitionDifficulty.band).not.toBe("unknown");
    expect(median([3, 1, 2])).toBe(2);
    expect(sig2(1794)).toBe(1800);
    expect(sig2(21_801 * 1794)).toBe(39_000_000);
  });
});

describe("commercial profiles and score", () => {
  it("defines seven profiles with all fourteen dimensions weighted", () => {
    expect(PROFILE_KEYS).toHaveLength(7);
    for (const k of PROFILE_KEYS) {
      expect(Object.keys(PROFILES[k].weights).sort()).toEqual([...DIMENSION_KEYS].sort());
      expect(PROFILES[k].grossMarginPlanning.reason).toMatch(/not evidence/);
    }
    expect(defaultProfile("vertical_software", "clinics")).toBe("vertical_saas");
    expect(defaultProfile("b2b_saas", "consumers")).toBe("consumer_software");
  });
});

// A complete candidate for end-to-end assessment tests.
const intel = (over: Partial<CandidateIntelligence> = {}): CandidateIntelligence => ({
  title: "Freight brokers re-key load data by hand", problemStatement: "Freight brokers re-key load data between load boards and their TMS by hand.",
  targetCustomer: "freight brokers", industry: "logistics", industryLabel: "Logistics",
  signalTypes: [{ type: "manual_workflow", label: "Manual workflow", items: 4 }],
  supportingEvidence: ["a", "b", "c", "d"].map((o, n) => ({ itemId: String(n), connectorId: "hn_algolia", url: `https://example.org/${n}`, title: `t${n}`, quote: "We re-key every load by hand.", publishedAt: null, origin: `${o}.com`, signals: ["manual_workflow"], label: "externally_sourced_evidence" as const })),
  independentSources: 4, alternatives: ["spreadsheets"], competitors: ["LoadCo"],
  potentialSolution: { text: "sync load data automatically between boards and the TMS", label: "deterministic_extraction", status: "untested" },
  businessModel: { text: "", label: "deterministic_extraction", status: "untested", model: "vertical_software" },
  pricing: { text: "", label: "deterministic_extraction", status: "untested" },
  distribution: { text: "Broker associations and load-board marketplaces.", label: "deterministic_extraction", status: "untested" },
  marketAttractiveness: {} as CandidateIntelligence["marketAttractiveness"],
  evidenceQuality: { grade: "moderate", reliability: 0.6, basis: "" },
  keyAssumptions: [], majorRisks: [], missingInformation: [], validationExperiments: [],
  nextResearchAction: { kind: "competitors", text: "" }, duplicateOf: null, labels: ["deterministic_extraction"], generatedBy: "deterministic",
  ...over,
});
const items = ["a", "b", "c", "d"].map((o, n) => item(String(n), `${o}.com`, "So frustrating: we re-key every load by hand, it takes hours a day. We use spreadsheets. We would pay for a tool that syncs this, honestly $150 per month is fine."));
const fullMarket = { cbpCurrent: cur, cbpPrior: prior, titles, federal: new Map(), regulatory: null };

describe("assessment: the ten questions", () => {
  it("answers each question with basis, confidence and sources, leaving unknowns blank", () => {
    const a = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "2026-12-22T00:00:00Z" });
    expect(a.questions.map((q) => q.key)).toEqual(["who", "severity", "customers", "spend", "incumbents", "gap", "distribution", "revenue", "cost", "evidence"]);
    const by = Object.fromEntries(a.questions.map((q) => [q.key, q]));
    expect(by.customers.answer).toMatch(/21,801/);
    expect(by.customers.sources[0].url).toBe(cbpUrl(2022));
    expect(by.spend.answer).toMatch(/stated price/);
    expect(by.revenue.answer).toMatch(/base/); // from stated $150/month, labelled
    expect(a.sizing.acv.source).toBe("wtp_statement");
    expect(by.revenue.confidence).toBe("low");
    expect(by.incumbents.basis).toMatch(/none has been profiled/);
    expect(by.incumbents.answer).toMatch(/LoadCo/);
    for (const q of a.questions) { expect(q.basis.length).toBeGreaterThan(5); if (q.answer == null) expect(q.confidence).toBe("none"); }
    expect(a.profile).toBe("vertical_saas");
    expect(a.sources.some((s) => s.dataset === "census_cbp")).toBe(true);
    expect(a.priority.tier).not.toBe("high_potential_strong_evidence"); // nothing verified by a person
    expect(a.validationPack.disclaimer).toMatch(/approval/);
    expect(dataNeeds(intel()).naicsCodes).toEqual(["488510"]);
  });
  it("gives no customer count or dollars for an unmapped segment, and marks it insufficient when sources are thin", () => {
    const a = assess({ candidateStatus: "pending_review", intelligence: intel({ targetCustomer: "consumers", industry: "fintech", independentSources: 1 }), items: items.slice(0, 1), market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "2026-12-22T00:00:00Z" });
    expect(a.questions.find((q) => q.key === "customers")!.answer).toBeNull();
    expect(a.sizing.tamUsd.value).toBeNull();
    expect(a.priority.tier).toBe("insufficient_information");
    expect(a.commercial.band).toBe("insufficient");
  });
  it("treats 'small business' boilerplate in regulatory text as no underserved-segment evidence", () => {
    const ev = (connectorId: string, quote: string) => ({ itemId: connectorId, connectorId, url: `https://example.org/${connectorId}`, title: "t", quote, publishedAt: null, origin: connectorId, signals: ["underserved_segment" as const], label: "externally_sourced_evidence" as const });
    const a = assess({ candidateStatus: "pending_review", items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "",
      intelligence: intel({ supportingEvidence: [ev("federal_register", "Pursuant to the Small Business Paperwork Relief Act, the agency seeks comment."), ev("hacker_news", "No affordable tool exists for small clinics like ours.")] }) });
    const quoted = a.landscape.underservedSegments.filter((u) => u.segment.startsWith("“"));
    expect(quoted.map((u) => u.segment)).toEqual(["“No affordable tool exists for small clinics like ours.”"]);
  });
  it("feeds the existing 14-criteria engine with evidence-based dimensions only", () => {
    const a = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "2026-12-22T00:00:00Z" });
    const ca = toCriterionAssessments(a.commercial);
    expect(ca.length).toBeGreaterThan(0);
    for (const c of ca) { expect(c.score).toBeGreaterThanOrEqual(2); expect(c.score).toBeLessThanOrEqual(10); }
    expect(ca.some((c) => c.criterion === "gross_margin")).toBe(false); // heuristic only
    const ev = evaluate("vertical_software", ca);
    expect(ev.criteria.length).toBe(14);
  });
  it("scores commercial dimensions with reasons and keeps heuristics from lifting the band alone", () => {
    const a = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "2026-12-22T00:00:00Z" });
    for (const d of a.commercial.dimensions) expect(d.reasons.length).toBeGreaterThan(0);
    expect(a.commercial.dimensions.find((d) => d.key === "competition")!.score).toBeNull();
    expect(a.commercial.caveat).toMatch(/Band, not a precise score/);
    const thin = scoreCommercial({ profile: "service_business", market: a.market, demand: { ...a.demand, score: { ...a.demand.score, band: "none" } }, landscape: a.landscape, sizing: { ...a.sizing, samUsd: { ...a.sizing.samUsd, value: null } }, evidenceQuality: { grade: "weak", reliability: null, independentSources: 0, verified: 0 }, distribution: { channels: [], segmentNamed: false }, regulatedIndustry: false });
    expect(thin.band).toBe("insufficient");
    expect(thin.indicative).toBeNull();
  });
});

describe("prioritization and portfolio", () => {
  const base = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "" });
  it("explains each tier and never auto-approves", () => {
    const p = base.priority;
    expect(p.whyMayFail.length).toBeGreaterThan(0);
    expect(p.advanceIf.join(" ")).toMatch(/A person verifies the key evidence and approves promotion/);
    expect(p.rejectIf.length).toBeGreaterThan(0);
    expect(p.experiment).toMatch(/Competitor teardown/);
    expect(prioritize({ status: "rejected", commercial: base.commercial, demand: base.demand, evidence: { items: 9, independentSources: 4, verified: 1, reliability: 0.6 }, validation: { validated: 0, invalidated: 0 }, gaps: [], nextExperiment: null }).tier).toBe("rejected");
    expect(prioritize({ status: "pending_review", commercial: base.commercial, demand: base.demand, evidence: { items: 9, independentSources: 4, verified: 1, reliability: 0.6 }, validation: { validated: 0, invalidated: 1 }, gaps: [], nextExperiment: null }).tier).toBe("rejected");
    // Weak demand evidence: widely raised → missing information; raised by few → weak. A weak commercial band stays weak.
    const weakDemand = { ...base.demand, score: { ...base.demand.score, band: "weak" as const } };
    const mixed: typeof base.commercial = { ...base.commercial, band: "mixed" };
    const at = (sources: number, commercial = mixed) => prioritize({ status: "pending_review", commercial, demand: weakDemand, evidence: { items: 20, independentSources: sources, verified: 0, reliability: 0.5 }, validation: { validated: 0, invalidated: 0 }, gaps: [], nextExperiment: null });
    expect(at(8).tier).toBe("insufficient_information");
    expect(at(8).why.join(" ")).toMatch(/8 independent sources/);
    expect(at(2).tier).toBe("weak");
    expect(at(8, { ...base.commercial, band: "weak" }).tier).toBe("weak");
  });
  it("hides duplicates and weak items and orders by tier then evidence", () => {
    const e = (id: string, tier: never | string, extra: object = {}) => ({ id, tier: tier as never, duplicateOf: null, status: "pending_review", demandPoints: 2, indicative: 3, independentSources: 3, updatedAt: "2026-12-01", ...extra });
    const r = rankPortfolio([e("w", "weak"), e("m", "moderate"), e("h", "high_potential_insufficient_evidence"), e("d", "moderate", { duplicateOf: "m" }), e("h2", "high_potential_insufficient_evidence", { demandPoints: 5 }), e("x", "rejected")]);
    expect(r.shown.map((x) => x.id)).toEqual(["h2", "h", "m"]);
    expect(r.hidden).toEqual({ duplicates: 1, weak: 1, rejected: 1 });
    expect(rankPortfolio([e("w", "weak")], { includeWeak: true }).shown).toHaveLength(1);
  });
});

describe("validation pack", () => {
  it("drafts every material with thresholds and approval requirements", () => {
    const a = assess({ candidateStatus: "pending_review", intelligence: intel(), items, market: fullMarket, competitors: [], verifiedEvidence: 0, validation: { validated: 0, invalidated: 0, inconclusive: 0 }, generatedAt: "" });
    const v = buildValidationPack({ title: "t", problem: "Brokers re-key loads", customer: "freight brokers", solution: null, demand: a.demand, landscape: a.landscape, sizing: a.sizing });
    expect(v.hypotheses.length).toBe(4);
    for (const h of v.hypotheses) { expect(h.successThreshold).toBeTruthy(); expect(h.failureThreshold).toBeTruthy(); }
    expect(v.hypotheses.filter((h) => h.key !== "gap").every((h) => h.requiresApproval.includes("external_communication"))).toBe(true);
    expect(v.interviewPlan.requiresApproval).toEqual(["external_communication"]);
    expect(v.landingPage.requiresApproval).toEqual(["external_communication"]);
    expect(v.waitlist.consent).toMatch(/opt-in/);
    expect(v.pricingExperiment.method).toMatch(/Record only real responses/);
    expect(v.prototype.constraints.join(" ")).toMatch(/No paid services/);
    expect(v.interviewPlan.recruiting).toMatch(/no paid lists/);
  });
});

describe("feedback and calibration", () => {
  const snap = (outcome: OutcomeSnapshot["outcome"], demand: number, market: number, connector = "hn_algolia"): OutcomeSnapshot => ({ outcome, tier: "moderate", profile: "b2b_saas", dimensions: { customer_demand: demand, market_attractiveness: market }, connectors: [connector], demandPoints: 0, duplicateMerged: false, reason: null });
  it("refuses to calibrate on too few outcomes and leaves weights unchanged", () => {
    const p = proposeCalibration([snap("approved", 4, 3), snap("rejected", 2, 3)], PROFILES.b2b_saas.weights);
    expect(p.sufficient).toBe(false);
    expect(p.proposedWeights).toBeNull();
    expect(p.reason).toMatch(/Weights stay as they are/);
  });
  it("proposes bounded weight changes only when a backtest improves ranking", () => {
    const xs = [...[4.5, 4, 4.5, 4, 5].map((d) => snap("approved", d, 2)), ...[2, 1.5, 2, 2.5, 2].map((d) => snap("rejected", d, 4))];
    const w = PROFILES.b2b_saas.weights;
    const p = proposeCalibration(xs, w);
    expect(p.sufficient).toBe(true);
    expect(p.backtest.after! >= p.backtest.before!).toBe(true);
    for (const c of p.changes) expect(Math.abs(c.to - c.from)).toBeLessThanOrEqual(0.25);
    if (p.proposedWeights) expect(concordance(xs, p.proposedWeights)).toBe(p.backtest.after);
  });
  it("recommends source changes from outcomes without applying them", () => {
    const xs = [...Array(5)].map(() => snap("rejected", 2, 2, "noisy_feed"));
    const p = proposeCalibration(xs, PROFILES.b2b_saas.weights);
    expect(p.recommendations.join(" ")).toMatch(/noisy_feed: 5 candidates, none approved/);
  });
});

/** Minimal single-entry ZIP (deflate) for the unzip test. */
function makeZip(name: string, data: Buffer): Buffer {
  const comp = deflateRawSync(data), nm = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(comp.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nm.length, 26);
  const cen = Buffer.alloc(46); cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(8, 10);
  cen.writeUInt32LE(comp.length, 20); cen.writeUInt32LE(data.length, 24); cen.writeUInt16LE(nm.length, 28); cen.writeUInt32LE(0, 42);
  const cdOff = 30 + nm.length + comp.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(46 + nm.length, 12); end.writeUInt32LE(cdOff, 16);
  return Buffer.concat([local, nm, comp, cen, nm, end]);
}
