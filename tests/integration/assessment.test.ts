/**
 * Autonomous opportunity assessment (Stage D) on the background worker:
 * public market data retrieval (Census County Business Patterns ZIP, NAICS
 * titles, USAspending, Federal Register, SEC — mocked HTTP and DNS, real
 * fixture rows, no network), provenance and caching, sizing from published
 * counts, demand and competition from sourced evidence, the analyst mission
 * with six specialists, the ranked portfolio, assumptions, outcomes,
 * calibration, approval gates, emergency stop, failures and isolation.
 * No model is called.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { setWebRetrieval } from "@/lib/services/research";
import { setEmergencyStop } from "@/lib/services/ai-controls";
import { createSource, listDiscoveryCandidates, rejectCandidate } from "@/lib/services/discovery";
import {
  decideRankingCalibration, getCandidateAssessment, getLearning, getPortfolio, proposeRankingCalibration, reassessCandidate, recordCandidateOutcome, setCandidateAssumptions,
} from "@/lib/services/assessments";
import { getMission } from "@/lib/services/agent-missions";
import { Worker } from "@/lib/worker/worker";
import { resetDiscoverySchedulerForTests, setDiscoveryFetcherForTests } from "@/lib/worker/discovery-handlers";
import { requestFollowUpAssessment } from "@/lib/worker/assessment-handlers";
import { PublicSourceFetcher } from "@/lib/discovery/fetcher";
import type { Assessment } from "@/lib/market/assessment";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const newWorker = () => new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 30, shutdownGraceMs: 0 } });

async function runUntilIdle(w: Worker, maxTicks = 30) {
  for (let i = 0; i < maxTicks; i++) {
    resetDiscoverySchedulerForTests();
    const r = await w.tick();
    await w.drain();
    if (!r.claimed.length && w.running === 0) {
      const pending = await svc<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending')`);
      if (!pending[0].n) return;
    }
  }
}

// --- fixtures: real published CBP rows (public domain), mocked endpoints -----
const fx = (f: string) => readFileSync(path.resolve(import.meta.dirname, "../fixtures/census", f));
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
const ZIPS: Record<string, Buffer> = { "cbp22us.zip": makeZip("cbp22us.txt", fx("cbp22us-sample.csv")), "cbp21us.zip": makeZip("cbp21us.txt", fx("cbp21us-sample.csv")) };

const day = 86400_000;
const iso = (d: number) => new Date(Date.now() - d * day).toISOString();
let censusDown = false;
const calls: { method: string; url: string }[] = [];
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
  const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  calls.push({ method: init?.method ?? "GET", url: u.href });
  if (u.pathname === "/robots.txt") return new Response("", { status: 404 });
  if (u.hostname === "hn.algolia.com") return json({ hits: [
    { objectID: "1", author: "a1", comment_text: "As freight brokers we still do load matching by hand with spreadsheets and phone calls; it takes hours every day and we lose loads.", created_at: iso(2), story_title: "Ask HN: load matching" },
    { objectID: "2", author: "a2", comment_text: "Load matching for small freight brokers is manual. We pay $199 per month for LoadMatch and it still misses carriers. We would pay for a better tool.", created_at: iso(3), story_title: "Ask HN: load matching" },
    { objectID: "3", author: "a3", comment_text: "Our dispatchers copy load matching data between three systems; the workaround is a shared Excel sheet. It is frustrating and slow.", created_at: iso(4), story_title: "load matching" },
  ] });
  if (u.hostname === "api.github.com") return json({ items: [
    { id: 11, html_url: "https://github.com/x/loads/issues/1", repository_url: "https://api.github.com/repos/x/loads", title: "Load matching is manual for freight brokers", body: "Brokers have to re-enter every load by hand; it takes hours. LoadMatch does not integrate.", created_at: iso(2), comments: 3, reactions: { total_count: 5 }, labels: [] },
  ] });
  if (u.hostname === "www2.census.gov") {
    if (censusDown) return new Response("busy", { status: 503 });
    const f = u.pathname.split("/").pop()!;
    if (ZIPS[f]) return new Response(new Uint8Array(ZIPS[f]), { status: 200, headers: { "content-type": "application/zip" } });
    if (f === "naics2017.txt") return new Response(new Uint8Array(fx("naics2017-sample.txt")), { status: 200, headers: { "content-type": "text/plain" } });
  }
  if (u.hostname === "api.usaspending.gov" && init?.method === "POST") return json({ results: [{ code: "488510", name: "Freight Transportation Arrangement", amount: 1234567890.4 }] });
  if (u.hostname === "www.federalregister.gov") return json({ count: 4, results: [{ title: "Broker transparency", type: "Proposed Rule", publication_date: "2026-01-01", html_url: "https://www.federalregister.gov/d/2026-00001" }] });
  if (u.hostname === "www.sec.gov" && u.pathname === "/files/company_tickers.json") return json({ 0: { cik_str: 777, ticker: "LDMT", title: "LoadMatch Inc." }, 1: { cik_str: 1, ticker: "ZZZ", title: "Other Co" } });
  if (u.hostname === "data.sec.gov" && u.pathname.includes("CIK0000000777")) {
    if (u.pathname.endsWith("/Revenues.json")) return json({ entityName: "LoadMatch Inc.", units: { USD: [{ val: 52_000_000, fy: 2025, fp: "FY", form: "10-K", start: "2025-01-01", end: "2025-12-31", filed: "2026-02-20", accn: "0000000777-26-000001" }] } });
    return new Response("", { status: 404 });
  }
  return new Response("", { status: 404 });
}) as typeof fetch;

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Assess");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Elsewhere");
  setDiscoveryFetcherForTests(new PublicSourceFetcher({ fetchImpl, resolve: async () => ["93.184.216.34"], sleep: async () => undefined, isolatedRateLimits: true }));
  // A competitor a person profiled earlier, with a sourced pricing observation.
  const p = (await svc<{ id: string }>(`insert into public.competitor_profiles (organization_id, name, normalized_name, website) values ($1,'LoadMatch','loadmatch','https://loadmatch.example') returning id`, [owner.orgId]))[0];
  await svc(`insert into public.competitor_observations (organization_id, competitor_id, kind, aspect, statement, source_url) values ($1,$2,'observed','pricing','Broker plan costs $199 per month per account.','https://loadmatch.example/pricing')`, [owner.orgId, p.id]);
});
afterAll(() => setDiscoveryFetcherForTests(null));

let candId = "";
let w: Worker;

describe("an assessment runs after discovery", () => {
  it("retrieves public data with provenance, assesses, ranks, and queues the six-specialist analyst mission", async () => {
    await setWebRetrieval(owner, true);
    await createSource(owner, { connectorId: "hacker_news", label: "HN loads", terms: ["load matching"] });
    await createSource(owner, { connectorId: "github_issues", label: "GH loads", terms: ["load matching"] });
    w = newWorker();
    await w.start({ loop: false });
    await runUntilIdle(w);

    const cands = await listDiscoveryCandidates(owner);
    expect(cands).toHaveLength(1);
    candId = cands[0].id;
    expect(cands[0].intelligence!.targetCustomer).toBe("freight brokers");

    const runs = await svc<{ status: string; trigger: string; stages: Record<string, Record<string, number>> }>(`select status, trigger, stages from public.research_runs where mode = 'assessment' and candidate_id = $1`, [candId]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ status: "completed", trigger: "discovery" });

    // Every data request is logged with its hash; robots was checked; the USAspending query is a POST.
    const reqs = await svc<{ provider: string; status: string; robots: string; sha256: string | null }>(`select r.provider, r.status, r.robots, r.sha256 from public.research_sources r join public.research_runs x on x.id = r.run_id where x.mode = 'assessment'`);
    expect(reqs.map((r) => r.provider).sort()).toEqual(["census_cbp_files", "census_cbp_files", "census_naics_titles", "federal_register_count", "sec_company_revenue", "sec_company_revenue", "sec_company_tickers", "usaspending_naics"]);
    // The first revenue concept is not reported by this company (404): logged, but it does not make the run partial.
    const ok = reqs.filter((r) => r.status === "retrieved");
    expect(ok).toHaveLength(7);
    expect(ok.every((r) => r.robots === "allowed" && /^[0-9a-f]{64}$/.test(r.sha256 ?? ""))).toBe(true);
    expect(calls.some((c) => c.method === "POST" && c.url.startsWith("https://api.usaspending.gov/"))).toBe(true);

    // Statistics are stored per organization with provenance and an expiry; only the needed code is kept.
    const stats = await svc<{ dataset: string; subject: string; vintage: string; provenance: { url: string; publisher: string; sha256: string } }>(`select dataset, subject, vintage, provenance from public.market_statistics where organization_id = $1 order by dataset, vintage`, [owner.orgId]);
    const cbp = stats.filter((s) => s.dataset === "census_cbp");
    expect(cbp.map((s) => `${s.subject}@${s.vintage}`)).toEqual(["488510@2021", "488510@2022"]);
    expect(cbp[1].provenance.url).toBe("https://www2.census.gov/programs-surveys/cbp/datasets/2022/cbp22us.zip");
    expect(cbp[1].provenance.publisher).toMatch(/Census/);
    expect(stats.find((s) => s.dataset === "sec_company_tickers")!.subject).toBe("name:loadmatch");

    // The assessment: published counts, observed price, bottom-up sizing; the ten questions.
    const a = await getCandidateAssessment(owner, candId);
    const x = a.assessment!.assessment as Assessment;
    expect(a.assessment!.version).toBe(1);
    expect(x.market.targetIndustry.codes[0]).toEqual({ code: "488510", title: "Freight Transportation Arrangement" });
    expect(x.market.industrySize.establishments.value).toBe(22383);
    expect(x.market.potentialCustomers.value).toBe(21801);
    expect(x.market.potentialCustomers.label).toBe("externally_sourced");
    expect(x.market.growth.establishmentsPct.value).toBe(2.5);
    expect(x.market.existingExpenditure.federalObligationsUsd.value).toBe(1234567890);
    expect(x.market.existingExpenditure.privateSpend.value).toBeNull();
    expect(x.market.regulations.value?.documents).toBe(4);
    expect(x.sizing.acv).toMatchObject({ valueUsd: 2400, source: "competitor_price" });
    expect(x.sizing.samUsd.value).toBeGreaterThan(0);
    expect(x.sizing.somScenarios?.label).toBe("assumption");
    expect(x.landscape.direct.find((d) => d.name === "LoadMatch")?.publicRevenue?.revenueUsd).toBe(52_000_000);
    expect(x.demand.complaintVsIntent.intentOrigins).toBeGreaterThanOrEqual(1);
    expect(x.demand.score.points).toBeLessThanOrEqual(6); // capped without verified evidence or validation
    expect(x.questions).toHaveLength(10);
    const q = Object.fromEntries(x.questions.map((y) => [y.key, y]));
    expect(q.customers.answer).toMatch(/21,801/);
    expect(q.customers.sources[0].url).toMatch(/census\.gov/);
    expect(q.incumbents.answer).toMatch(/LoadMatch/);
    expect(x.validationPack.interviewPlan.requiresApproval).toEqual(["external_communication"]);
    expect(x.priority.advanceIf.join(" ")).toMatch(/approves promotion/);

    // The candidate carries its tier and bands; the portfolio ranks it.
    const c = (await svc<{ tier: string; commercial_band: string; demand_band: string; latest_assessment_id: string }>(`select tier, commercial_band, demand_band, latest_assessment_id from public.research_candidates where id = $1`, [candId]))[0];
    expect(c.tier).toBe(x.priority.tier);
    const pf = await getPortfolio(viewer);
    expect(pf.entries.map((e) => e.id)).toContain(candId);
    const e = pf.entries.find((y) => y.id === candId)!;
    expect(e).toMatchObject({ customer: "freight brokers", assessed: true, market: { potentialCustomers: 21801 } });
    expect(e.competitors.names).toContain("LoadMatch");
    expect(e.nextAction).toBeTruthy();

    // The analyst mission ran after the assessment, with six specialists reading it.
    const fresh = (await listDiscoveryCandidates(owner))[0];
    expect(fresh.missions).toHaveLength(1);
    const m = await getMission(owner, fresh.missions[0].id);
    expect(m.children.map((ch) => ch.agentKey).sort()).toEqual(["competitor_intelligence", "customer_problem", "financial_analyst", "market_analysis", "market_research", "opportunity_scoring"]);
    const fin = m.children.find((ch) => ch.agentKey === "financial_analyst")!;
    expect(fin.status).toBe("succeeded");
    expect(JSON.stringify((fresh.agentReview as { result?: unknown }).result)).toMatch(/financials/);
    // Nothing promoted, nothing spent.
    expect(fresh.status).toBe("pending_review");
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.ai_invocations`))[0].n).toBe(0);
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.opportunities where organization_id = $1`, [owner.orgId]))[0].n).toBe(0);
  });

  it("re-assessment reuses cached statistics; assumptions are labelled and versioned", async () => {
    const before = calls.filter((c) => c.url.includes("www2.census.gov") && !c.url.endsWith("robots.txt")).length;
    await expect(reassessCandidate(viewer, candId)).rejects.toThrow();
    const r = await reassessCandidate(analyst, candId);
    expect(r.created).toBe(true);
    expect((await reassessCandidate(analyst, candId)).created).toBe(false); // one active assessment per candidate
    await runUntilIdle(w);
    expect(calls.filter((c) => c.url.includes("www2.census.gov") && !c.url.endsWith("robots.txt")).length).toBe(before);
    const a = await getCandidateAssessment(owner, candId);
    expect(a.assessment!.version).toBe(2);
    expect(a.history.map((h) => h.version)).toEqual([2, 1]);

    await expect(setCandidateAssumptions(viewer, candId, { acvUsd: 5000 })).rejects.toThrow();
    await expect(setCandidateAssumptions(analyst, candId, { sizeMin: 50, sizeMax: 10 })).rejects.toMatchObject({ fieldErrors: { sizeMax: [expect.stringMatching(/at least the smallest/)] } });
    await setCandidateAssumptions(analyst, candId, { profile: "vertical_saas", sizeMin: 5, sizeMax: 49, base: 0.03 });
    await runUntilIdle(w);
    const b = await getCandidateAssessment(owner, candId);
    const x = b.assessment!.assessment as Assessment;
    expect(b.assessment!.version).toBe(3);
    expect(x.profile).toBe("vertical_saas");
    expect(x.market.potentialCustomers.value).toBeLessThan(21801);
    expect(x.market.potentialCustomers.label).toBe("externally_sourced");
    expect(x.market.potentialCustomers.basis).toMatch(/assumption|person/i);
    expect(b.candidate.assumptions).toMatchObject({ profile: "vertical_saas", sizeMin: 5, sizeMax: 49 });
    expect(b.assessment!.inputs).toMatchObject({ assumptions: { profile: "vertical_saas" } });
  });

  it("a failed data source is isolated: the assessment completes partially and the figure stays unknown", async () => {
    await svc(`delete from public.market_statistics where organization_id = $1 and dataset = 'census_cbp'`, [owner.orgId]);
    censusDown = true;
    await reassessCandidate(analyst, candId);
    await runUntilIdle(w);
    censusDown = false;
    const a = await getCandidateAssessment(owner, candId);
    expect(a.runs[0].status).toBe("partial");
    expect(a.requests.filter((r) => r.provider === "census_cbp_files").every((r) => r.status === "failed")).toBe(true);
    const x = a.assessment!.assessment as Assessment;
    expect(x.market.potentialCustomers.value).toBeNull();
    expect(x.questions.find((y) => y.key === "customers")!.answer).toBeNull();
    expect(x.questions.find((y) => y.key === "customers")!.confidence).toBe("none");
  });

  it("follow-up re-assessments are rate limited; the emergency stop refuses new ones", async () => {
    // Just assessed: an agent's request for more evidence does not re-queue within 24 hours.
    expect(await db.withService((tx) => requestFollowUpAssessment(tx, owner.orgId, candId, analyst.userId, "more evidence"))).toBe(false);
    await svc(`update public.research_candidates set assessed_at = now() - interval '2 days' where id = $1`, [candId]);
    expect(await db.withService((tx) => requestFollowUpAssessment(tx, owner.orgId, candId, analyst.userId, "more evidence"))).toBe(true);
    expect(await db.withService((tx) => requestFollowUpAssessment(tx, owner.orgId, candId, analyst.userId, "again"))).toBe(false);
    await runUntilIdle(w);

    await setEmergencyStop(owner, { engaged: true, reason: "Test" });
    await expect(reassessCandidate(analyst, candId)).rejects.toThrow(/Emergency stop/);
    await setEmergencyStop(owner, { engaged: false });
  });
});

describe("guards, outcomes and calibration", () => {
  it("assessments, statistics and tiers are written only by the worker", async () => {
    await expect(asRaw(owner, `update public.research_candidates set tier = 'high_potential_strong_evidence' where id = $1`, [candId])).rejects.toThrow(/background worker/);
    await expect(asRaw(owner, `insert into public.market_statistics (organization_id, dataset, subject, vintage, value, provenance, retrieved_at, expires_at)
      values ($1,'census_cbp','x','2022','{}','{"url":"u","publisher":"p","license":"l"}',now(),now() + interval '1 day')`, [owner.orgId])).rejects.toThrow(/worker|permission denied/);
    const aid = (await svc<{ id: string }>(`select id from public.opportunity_assessments where candidate_id = $1 limit 1`, [candId]))[0].id;
    await expect(asRaw(owner, `update public.opportunity_assessments set tier = 'rejected' where id = $1`, [aid])).rejects.toThrow();
    await expect(svc(`update public.opportunity_assessments set tier = 'rejected' where id = $1`, [aid])).rejects.toThrow(/append-only/);
    await expect(asRaw(analyst, `update public.research_candidates set assumptions = '{"acvUsd": 1}', assumptions_updated_by = $2 where id = $1`, [candId, owner.userId])).rejects.toThrow(/signed-in analyst/);
    await expect(asRaw(owner, `update public.research_runs set candidate_id = null where candidate_id = $1`, [candId])).rejects.toThrow();
  });

  it("is isolated per organization", async () => {
    await expect(getCandidateAssessment(outsider, candId)).rejects.toThrow(/not found/i);
    expect((await getPortfolio(outsider)).entries).toHaveLength(0);
    expect(await asRaw(outsider, `select * from public.market_statistics`)).toHaveLength(0);
    expect(await asRaw(outsider, `select * from public.opportunity_assessments`)).toHaveLength(0);
  });

  it("outcomes are admin-only, append-only, and decisions record them automatically", async () => {
    await expect(recordCandidateOutcome(analyst, candId, { outcome: "validated", reason: "Ten brokers signed up" })).rejects.toThrow();
    await expect(recordCandidateOutcome(owner, candId, { outcome: "validated", reason: "" })).rejects.toMatchObject({ code: "validation", fieldErrors: { reason: expect.anything() } });
    await recordCandidateOutcome(owner, candId, { outcome: "validated", reason: "Landing page: 14 of 120 visitors joined the waitlist", source: "experiment" });
    await rejectCandidate(owner, candId, { note: "Too crowded after all" });
    const o = await svc<{ outcome: string; source: string; snapshot: { tier: string; profile: string; connectors: string[] } }>(`select outcome, source, snapshot from public.candidate_outcomes where candidate_id = $1 order by created_at`, [candId]);
    expect(o.map((x) => `${x.outcome}:${x.source}`)).toEqual(["validated:experiment", "rejected:decision"]);
    expect(o[0].snapshot.connectors.sort()).toEqual(["github_issues", "hacker_news"]);
    await expect(asRaw(owner, `delete from public.candidate_outcomes where candidate_id = $1`, [candId])).rejects.toThrow(/append-only|permission denied/);
    await expect(asRaw(analyst, `insert into public.candidate_outcomes (organization_id, candidate_id, outcome, source, snapshot, recorded_by) values ($1,$2,'approved','manual','{}',$3)`, [owner.orgId, candId, analyst.userId])).rejects.toThrow();
    // The rejected candidate leaves the portfolio.
    expect((await getPortfolio(owner)).entries.map((e) => e.id)).not.toContain(candId);
  });

  it("calibration needs enough outcomes, improves a backtest, and only an admin applies it, with its impact recorded", async () => {
    expect((await proposeRankingCalibration(owner)).sufficient).toBe(false);
    await expect(proposeRankingCalibration(analyst)).rejects.toThrow();
    // Ten more recorded outcomes for the same profile (test data, inserted as the worker would see them).
    for (let i = 0; i < 10; i++) {
      const good = i < 5;
      await svc(`insert into public.candidate_outcomes (organization_id, candidate_id, outcome, source, reason, snapshot) values ($1,$2,$3,'manual','test',$4::jsonb)`, [owner.orgId, candId, good ? "validated" : "abandoned",
        JSON.stringify({ outcome: good ? "validated" : "abandoned", tier: "moderate", profile: "vertical_saas", connectors: ["hacker_news"], demandPoints: good ? 5 : 1, duplicateMerged: false, reason: null,
          dimensions: { customer_demand: good ? 3 : 2, competition: good ? 2 : 4 } })]); // positives rank below negatives under current weights
    }
    const p = await proposeRankingCalibration(owner);
    expect(p.sufficient).toBe(true);
    const k = (await svc<{ status: string; weights: Record<string, Record<string, number>>; proposal: { profiles: { backtest: { before: number; after: number } }[] } }>(`select status, weights, proposal from public.ranking_calibrations where id = $1`, [p.id]))[0];
    expect(k.status).toBe("proposed");
    expect(Object.keys(k.weights)).toEqual(["vertical_saas"]);
    const bt = k.proposal.profiles.find((x) => x.backtest.after != null)!.backtest;
    expect(bt.after).toBeGreaterThan(bt.before);
    // People cannot rewrite a proposal or apply it as someone else.
    await expect(asRaw(owner, `update public.ranking_calibrations set weights = '{}' where id = $1`, [p.id])).rejects.toThrow(/fixed/);
    await expect(decideRankingCalibration(analyst, p.id!, { decision: "apply" })).rejects.toThrow();
    await decideRankingCalibration(owner, p.id!, { decision: "apply" });
    const l = await getLearning(owner);
    const applied = l.calibrations.find((x) => x.id === p.id)!;
    expect(applied.status).toBe("applied");
    expect(applied.impact).toMatchObject({ profiles: [{ profile: "vertical_saas" }] });
    await expect(decideRankingCalibration(owner, p.id!, { decision: "reject" })).rejects.toThrow(/already applied/);
    // A second applied calibration supersedes the first.
    const p2 = await proposeRankingCalibration(owner);
    if (p2.sufficient) {
      await decideRankingCalibration(owner, p2.id!, { decision: "apply" });
      expect((await svc<{ status: string }>(`select status from public.ranking_calibrations where id = $1`, [p.id]))[0].status).toBe("superseded");
    }
    expect(l.stats.total).toBeGreaterThanOrEqual(12);
    await w.stop();
  });
});
