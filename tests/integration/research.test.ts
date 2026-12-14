/**
 * Intelligence & decision engine (Phase 4): research runs on the background
 * worker (simulated, internal and web providers), provenance, classification,
 * failures and retries, cancellation, idempotency, synthesis (problems,
 * competitors, candidates, duplicates), recommendations and approval gates,
 * portfolio intelligence, institutional learning, isolation and audit.
 *
 * Web retrieval is exercised ONLY against a local test server (loopback is
 * allowed for tests by an explicit flag). No external site, API or model is
 * contacted.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { addCompetitor, createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { decideApproval } from "@/lib/services/approvals";
import { saveEvaluation } from "@/lib/services/intelligence";
import { retryJob } from "@/lib/services/venture-execution";
import {
  cancelResearch, getIntelligenceDashboard, getResearchRun, listCandidates, listResearchRuns, promoteFinding, reviewCandidate, setWebRetrieval, startResearch,
} from "@/lib/services/research";
import {
  addCompetitorObservation, getCompetitorProfile, linkCompetitor, linkProblem, listCompetitorProfiles, listProblems, saveCompetitorProfile, saveProblem,
} from "@/lib/services/market-intel";
import {
  createInsight, generateRecommendation, getPortfolioIntelligence, getRecommendation, harvestExperimentLessons, listInsights, listRecommendations,
  requestRecommendationApproval, reviewRecommendation, setStrategicFit, updateInsight,
} from "@/lib/services/decisions";
import { getJobDetail, getExecutionOverview } from "@/lib/services/execution-infra";
import { Worker } from "@/lib/worker/worker";
import { setHttpRetrieverForTests } from "@/lib/worker/research-handlers";
import { HttpPageRetriever } from "@/lib/research/providers";
import { CRITERION_KEYS } from "@/lib/intelligence/evaluation";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const newWorker = () => new Worker({ log: () => undefined, config: { heartbeatIntervalMs: 1000, leaseSeconds: 30, shutdownGraceMs: 0 } });

async function runUntilIdle(w: Worker, maxTicks = 15) {
  for (let i = 0; i < maxTicks; i++) {
    const r = await w.tick();
    await w.drain();
    if (!r.claimed.length && w.running === 0) {
      const pending = await svc<{ n: number }>(`select count(*)::int as n from public.agent_jobs where dispatch = 'worker' and state in ('ready', 'pending') `);
      if (!pending[0].n) return;
    }
  }
}

let server: Server;
let base = "";
let busy = true;
beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Intel");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Other");
  server = createServer((req, res) => {
    if (req.url === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); return res.end("User-agent: *\nDisallow: /private\n"); }
    if (req.url === "/forum") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end(`<html><head><title>Dental office forum</title></head><body><p>Our dental clinic loses hours every week calling patients manually to fill no-show gaps.</p><p>We pay $120 per month for SmileSlot and it still cannot fill cancellations automatically.</p></body></html>`);
    }
    if (req.url === "/flaky") { if (busy) { res.writeHead(503); return res.end("busy"); } res.writeHead(200, { "content-type": "text/html" }); return res.end("<p>Front desk staff spend hours every day rescheduling patients by phone, which is painful.</p>"); }
    res.writeHead(404); res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  setHttpRetrieverForTests(new HttpPageRetriever({ allowPrivateHostsForTests: true, perHostIntervalMs: 0 }));
});
afterAll(() => { setHttpRetrieverForTests(null); return new Promise<void>((r) => server.close(() => r())); });
afterEach(async () => {
  // Leave no queued work behind for the next test's worker.
  await svc(`update public.agent_jobs set state = 'cancelled' where state in ('pending', 'ready', 'retry_scheduled', 'running')`);
});

describe("simulated research", () => {
  it("runs on the worker, is labelled simulated end to end, and never becomes evidence or a candidate", async () => {
    const { runId, created } = await startResearch(analyst, { segment: "small bookkeeping firms", mode: "simulated", knownCompetitors: "LedgerLoop" });
    expect(created).toBe(true);
    // Queued only: nothing ran in the request.
    expect((await getResearchRun(analyst, runId)).run.status).toBe("queued");
    const w = newWorker(); await w.start({ loop: false });
    await runUntilIdle(w);
    const r = await getResearchRun(viewer, runId);
    expect(r.run.status).toBe("completed");
    expect(r.jobs.map((j) => j.state)).toEqual(["succeeded", "succeeded", "succeeded"]);
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.findings.every((f) => f.simulated && f.sourceUrl!.startsWith("https://simulated-research.ventureos.invalid/"))).toBe(true);
    expect(r.findings.every((f) => f.classification !== "verified_fact" && f.confidence === "low")).toBe(true);
    expect(r.sources.every((s) => s.simulated && s.status === "retrieved")).toBe(true);
    expect(r.run.limitations.join(" ")).toMatch(/SIMULATED research only/);
    expect(r.candidates).toHaveLength(0);
    expect(r.steps.find((s) => s.key === "evidence")!.note).toMatch(/simulated research does not count/);
    // Simulated findings cannot be promoted — by the service or directly in the database.
    await expect(promoteFinding(analyst, r.findings[0].id, {})).rejects.toThrow(/Simulated findings are not evidence/);
    const opp = (await createOpportunity(owner, { title: "Receipts opportunity", problemStatement: "Receipt chasing.", targetCustomer: "Bookkeepers" })).id;
    const ev = (await createEvidence(owner, { opportunityId: opp, title: "Real note", category: "other", sourceUrl: "https://example.com/n" })).id;
    await expect(svc(`update public.research_findings set promoted_evidence_id = $2, promoted_by = $3, promoted_at = now() where id = $1`, [r.findings[0].id, ev, owner.userId])).rejects.toThrow();
    // Provenance in the job history and audit log.
    const detail = await getJobDetail(viewer, r.jobs[0].id);
    expect(detail.decisions[0].allowed).toBe(true);
    expect(detail.attempts[0].costStatus).toBe("no_model_call");
    const audit = await svc<{ action: string }>(`select action from public.audit_logs where organization_id = $1 and (entity_id = $2 or entity_id = any($3::uuid[]))`, [owner.orgId, runId, r.jobs.map((j) => j.id)]);
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["research.queued", "execution.allowed", "research.completed"]));
    // Research jobs show in operations even without a venture.
    expect((await getExecutionOverview(owner)).totals.jobs).toBeGreaterThan(0);
  });

  it("is idempotent on the request key and refuses viewers and other organizations", async () => {
    const a = await startResearch(analyst, { segment: "dental clinics", mode: "simulated", idempotencyKey: "key-12345678" });
    const b = await startResearch(analyst, { segment: "dental clinics", mode: "simulated", idempotencyKey: "key-12345678" });
    expect(b).toEqual({ runId: a.runId, created: false });
    const c = await startResearch(analyst, { segment: "dental clinics", mode: "simulated" });
    const d = await startResearch(analyst, { segment: "dental clinics", mode: "simulated" });
    expect(d.runId).toBe(c.runId); // double-submit within a minute
    await expect(startResearch(viewer, { segment: "dental clinics", mode: "simulated" })).rejects.toThrow();
    await expect(getResearchRun(outsider, a.runId)).rejects.toThrow(/not found/);
    expect((await listResearchRuns(outsider)).length).toBe(0);
    // End users cannot write results or findings directly.
    await expect(asRaw(analyst, `update public.research_runs set status = 'completed' where id = $1`, [a.runId])).rejects.toThrow(/background worker/);
    await expect(asRaw(analyst, `insert into public.research_findings (organization_id, run_id, statement, quote, dimension, category, classification, stance, confidence, simulated, provider, collected_at)
      values ($1,$2,'A statement here','A statement here','recurring_problem','other','assumption','neutral','low',false,'manual',now())`, [owner.orgId, a.runId])).rejects.toThrow();
  });

  it("cancels a queued run and its jobs", async () => {
    const { runId } = await startResearch(analyst, { segment: "freight forwarders", mode: "simulated" });
    await cancelResearch(analyst, runId);
    const r = await getResearchRun(analyst, runId);
    expect(r.run.status).toBe("cancelled");
    expect(r.jobs.every((j) => j.state === "cancelled")).toBe(true);
    await expect(cancelResearch(analyst, runId)).rejects.toThrow(/cannot be cancelled/);
  });
});

describe("internal evidence research → synthesis → recommendation", () => {
  let opp: string;
  let runId: string;
  beforeAll(async () => {
    opp = (await createOpportunity(owner, { title: "Bookkeeping receipt chasing", problemStatement: "Bookkeepers spend hours every week chasing client receipts.", targetCustomer: "small bookkeeping firms" })).id;
    const ev = [
      ["Forum thread", "https://forum.example.com/t/1", "Bookkeepers spend hours every week chasing client receipts by email, which is painful and error-prone."],
      ["Review", "https://reviews.example.com/ledgerloop", "We switched from LedgerLoop because it costs $49 per month and bookkeepers still chase client receipts manually every week."],
      ["Interview notes", "https://notes.example.com/i/3", "Honestly our bookkeepers say the spreadsheet for client receipts works well enough and they are happy with it."],
      ["Community", "https://community.example.com/p/4", "Small bookkeeping firms complain that chasing client receipts every week is a nightmare and wastes hours."],
    ];
    for (const [title, sourceUrl, description] of ev) await createEvidence(owner, { opportunityId: opp, title, sourceUrl, description, category: "customer_complaint" });
    runId = (await startResearch(analyst, { segment: "small bookkeeping firms", mode: "internal", opportunityId: opp, knownCompetitors: "LedgerLoop",
      hypotheses: "Bookkeepers spend hours every week chasing client receipts" })).runId;
    const w = newWorker(); await w.start({ loop: false });
    await runUntilIdle(w);
  });

  it("stores real, sourced findings with supporting and contradicting stances", async () => {
    const r = await getResearchRun(analyst, runId);
    expect(r.run.status).toBe("completed");
    expect(r.findings.length).toBeGreaterThan(0);
    expect(r.findings.every((f) => !f.simulated && f.sourceUrl && f.provider === "internal_evidence")).toBe(true);
    expect(r.findings.some((f) => f.stance === "supporting")).toBe(true);
    expect(r.findings.some((f) => f.stance === "contradicting")).toBe(true);
    expect(r.findings.every((f) => ["claim", "assumption", "hypothesis"].includes(f.classification))).toBe(true);
    expect(r.run.limitations.join(" ")).toMatch(/No live web research was performed/);
  });

  it("synthesizes problems, competitors and a candidate flagged as a duplicate", async () => {
    const r = await getResearchRun(analyst, runId);
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(r.candidates.some((c) => c.duplicateOf === opp)).toBe(true);
    const problems = await listProblems(analyst, { subjectId: opp });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0].source).toBe("research");
    expect(problems[0].severity).toBe("unknown");
    expect(problems[0].validationStatus).toBe("unvalidated");
    expect(["weak", "moderate"]).toContain(problems[0].evidenceQuality);
    const profiles = await listCompetitorProfiles(analyst);
    const ll = profiles.find((p) => p.name === "LedgerLoop")!;
    expect(ll).toBeDefined();
    const detail = await getCompetitorProfile(analyst, ll.id);
    expect(detail.links.some((l) => l.opportunityId === opp)).toBe(true);
    expect(detail.observations.every((o) => o.kind === "observed" && o.sourceUrl && !o.simulated)).toBe(true);
  });

  it("drafts a recommendation that explains itself and waits for a person", async () => {
    const recs = await listRecommendations(analyst, { subjectId: opp });
    expect(recs[0].status).toBe("pending_review");
    expect(recs[0].researchRunId).toBe(runId);
    const e = recs[0].explanation;
    for (const k of ["supporting", "contradicting", "assumptions", "missing", "risks", "nextAction", "limitations"] as const) expect(e[k]).toBeDefined();
    // Recommendations are immutable drafts.
    await expect(asRaw(owner, `update public.decision_recommendations set decision = 'advance' where id = $1`, [recs[0].id])).rejects.toThrow(/immutable/);
  });

  it("promotes a real finding to UNVERIFIED evidence, once", async () => {
    const r = await getResearchRun(analyst, runId);
    const f = r.findings.find((x) => x.classification === "claim")!;
    const { evidenceId } = await promoteFinding(analyst, f.id, {});
    const ev = await svc<{ status: string; sourceUrl: string }>(`select evidence_status as status, source_url as "sourceUrl" from public.opportunity_evidence where id = $1`, [evidenceId]);
    expect(ev[0].status).toBe("unverified_claim");
    expect(ev[0].sourceUrl).toBe(f.sourceUrl);
    await expect(promoteFinding(analyst, f.id, {})).rejects.toThrow(/already recorded/);
    await expect(asRaw(analyst, `update public.research_findings set statement = 'changed statement' where id = $1`, [f.id])).rejects.toThrow(/immutable/);
  });

  it("creates an opportunity only when an admin accepts a candidate", async () => {
    const [c] = await listCandidates(owner, "pending_review");
    await expect(reviewCandidate(analyst, c.id, { decision: "accepted" })).rejects.toThrow();
    const before = (await svc<{ n: number }>(`select count(*)::int as n from public.opportunities where organization_id = $1`, [owner.orgId]))[0].n;
    const { opportunityId } = await reviewCandidate(owner, c.id, { decision: "accepted", note: "Worth validating" });
    expect(opportunityId).toBeTruthy();
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.opportunities where organization_id = $1`, [owner.orgId]))[0].n).toBe(before + 1);
    await expect(reviewCandidate(owner, c.id, { decision: "rejected" })).rejects.toThrow(/already reviewed/);
  });

  it("retries the run idempotently without duplicating findings", async () => {
    const before = (await getResearchRun(analyst, runId)).findings.length;
    const r = await getResearchRun(analyst, runId);
    // Re-run collect by retrying through the service path used for failed jobs.
    await svc(`update public.agent_jobs set state = 'failed' where id = $1`, [r.jobs[0].id]);
    await svc(`update public.agent_jobs set state = 'blocked' where research_run_id = $1 and step_key <> 'research_collect'`, [runId]);
    await svc(`update public.research_runs set status = 'running' where id = $1`, [runId]);
    await retryJob(analyst, r.jobs[0].id);
    const w = newWorker(); await w.start({ loop: false });
    await runUntilIdle(w);
    const after = await getResearchRun(analyst, runId);
    expect(after.findings.length).toBe(before);
    expect(after.jobs.every((j) => j.state === "succeeded")).toBe(true);
  });
});

describe("web retrieval (local test server only)", () => {
  it("is off by default and admin-controlled", async () => {
    await expect(startResearch(analyst, { segment: "dental clinics", mode: "web", seedUrls: `${base}/forum` })).rejects.toThrow(/Web retrieval is off/);
    await expect(setWebRetrieval(analyst, true)).rejects.toThrow();
    await expect(startResearch(analyst, { segment: "dental clinics", mode: "simulated", seedUrls: `${base}/forum` })).rejects.toThrow(/only in web mode/);
  });

  it("fetches person-supplied URLs with provenance and honours robots.txt", async () => {
    await setWebRetrieval(owner, true);
    const { runId } = await startResearch(analyst, { segment: "dental clinics", mode: "web", seedUrls: [`${base}/forum`, `${base}/private/x`].join("\n"), knownCompetitors: "SmileSlot" });
    const w = newWorker(); await w.start({ loop: false });
    await runUntilIdle(w);
    const r = await getResearchRun(analyst, runId);
    expect(r.run.status).toBe("partial");
    const ok = r.sources.find((s) => s.url.endsWith("/forum"))!;
    expect(ok.status).toBe("retrieved");
    expect(ok.httpStatus).toBe(200);
    expect(ok.robots).toBe("allowed");
    expect(ok.sha256).toMatch(/^[0-9a-f]{64}$/);
    const blocked = r.sources.find((s) => s.url.endsWith("/private/x"))!;
    expect(blocked.status).toBe("failed");
    expect(blocked.error).toMatch(/robots\.txt disallows/);
    expect(r.findings.every((f) => !f.simulated && f.sourceUrl === `${base}/forum`)).toBe(true);
    expect(r.findings.some((f) => /\$120 per month/.test(f.statement))).toBe(true);
  });

  it("retries transient failures, dead-letters after the last attempt, and recovers on a manual retry", async () => {
    busy = true;
    await setWebRetrieval(owner, true);
    const { runId } = await startResearch(analyst, { segment: "dental front desks", mode: "web", seedUrls: `${base}/flaky` });
    const w = newWorker(); await w.start({ loop: false });
    await w.tick(); await w.drain();
    let r = await getResearchRun(analyst, runId);
    expect(r.jobs[0].state).toBe("retry_scheduled");
    expect(r.jobs[0].lastError).toMatch(/HTTP 503/);
    for (let i = 0; i < 3; i++) {
      await svc(`update public.agent_jobs set next_attempt_at = now() - interval '1 second' where research_run_id = $1 and state = 'retry_scheduled'`, [runId]);
      await w.tick(); await w.drain();
    }
    r = await getResearchRun(analyst, runId);
    expect(r.jobs[0].state).toBe("dead_letter");
    expect(r.jobs[1].state).toBe("blocked");
    expect(r.run.status).toBe("failed");
    busy = false;
    await retryJob(analyst, r.jobs[0].id);
    await runUntilIdle(w);
    r = await getResearchRun(analyst, runId);
    expect(r.jobs.every((j) => j.state === "succeeded")).toBe(true);
    expect(["completed", "partial"]).toContain(r.run.status);
  });
});

describe("competitors and customer problems", () => {
  it("keeps one profile per name across opportunities and separates facts from analysis", async () => {
    const o1 = (await createOpportunity(owner, { title: "Trades invoicing", problemStatement: "Late invoices.", targetCustomer: "Plumbers" })).id;
    const o2 = (await createOpportunity(owner, { title: "Trades scheduling", problemStatement: "Missed jobs.", targetCustomer: "Electricians" })).id;
    await addCompetitor(analyst, o1, { name: "ToolDesk", competitorType: "direct" });
    await addCompetitor(analyst, o2, { name: "tooldesk", competitorType: "indirect" });
    const p = (await listCompetitorProfiles(analyst)).filter((x) => x.name.toLowerCase() === "tooldesk");
    expect(p).toHaveLength(1);
    expect(p[0].opportunities).toBe(2);
    await expect(addCompetitorObservation(analyst, p[0].id, { kind: "observed", aspect: "pricing", statement: "Costs $30 per seat" })).rejects.toMatchObject({ fieldErrors: { sourceUrl: [expect.stringMatching(/source URL/)] } });
    await addCompetitorObservation(analyst, p[0].id, { kind: "observed", aspect: "pricing", statement: "Costs $30 per seat", sourceUrl: "https://tooldesk.example.com/pricing" });
    await addCompetitorObservation(analyst, p[0].id, { kind: "analysis", aspect: "weakness", statement: "Likely weak for solo trades" });
    await saveCompetitorProfile(analyst, p[0].id, { name: "ToolDesk", positioning: "All-in-one for larger contractors" });
    const d = await getCompetitorProfile(viewer, p[0].id);
    expect(d.observations.map((o) => o.kind).sort()).toEqual(["analysis", "observed"]);
    await expect(svc(`insert into public.competitor_observations (organization_id, competitor_id, kind, aspect, statement, source_url, simulated) values ($1,$2,'observed','other','Simulated fact','https://simulated-research.ventureos.invalid/x',true)`, [owner.orgId, p[0].id])).rejects.toThrow();
    await expect(getCompetitorProfile(outsider, p[0].id)).rejects.toThrow(/not found/);
    await expect(saveCompetitorProfile(analyst, null, { name: "ToolDesk" })).rejects.toThrow(/already exists/);
    await linkCompetitor(analyst, p[0].id, { ventureId: "", opportunityId: o1 }); // idempotent
  });

  it("records problems with unknowns kept unknown and validation by a named person", async () => {
    const o = (await createOpportunity(owner, { title: "Clinic no-shows", problemStatement: "No-shows.", targetCustomer: "Dentists" })).id;
    const { id } = await saveProblem(analyst, null, { segment: "Dental clinics", description: "Patients miss appointments without notice.", opportunityId: o });
    let [p] = await listProblems(analyst, { subjectId: o });
    expect(p.frequency).toBe("unknown");
    expect(p.severity).toBe("unknown");
    await saveProblem(analyst, id, { segment: "Dental clinics", description: "Patients miss appointments without notice.", validationStatus: "validated", evidenceQuality: "moderate" });
    [p] = await listProblems(analyst, { subjectId: o });
    expect(p.validationStatus).toBe("validated");
    expect(p.validatedByName).toBeTruthy();
    await linkProblem(analyst, id, { kind: "opportunity", id: o }); // duplicate link ignored
    expect((await listProblems(analyst, { subjectId: o }))[0].links.length).toBe(1);
    await expect(asRaw(analyst, `update public.customer_problems set validated_by = $2 where id = $1`, [id, owner.userId])).rejects.toThrow(/signed-in user/);
  });
});

describe("decisions, approval gates, portfolio and learning", () => {
  it("a consequential recommendation cannot be accepted without an approved approval", async () => {
    const o = (await createOpportunity(analyst, { title: "Customs paperwork", problemStatement: "Freight forwarders retype customs data.", targetCustomer: "Freight forwarders" })).id;
    for (let i = 0; i < 2; i++) {
      const ev = (await createEvidence(owner, { opportunityId: o, title: `Verified source ${i}`, category: "customer_interview", sourceUrl: `https://example.com/v${i}` })).id;
      await svc(`update public.opportunity_evidence set evidence_status = 'verified_fact', verified_by = $2, verified_at = now() where id = $1`, [ev, owner.userId]);
    }
    await saveEvaluation(analyst, o, { businessModel: "b2b_saas", criteria: CRITERION_KEYS.map((criterion) => ({ criterion, score: 8, rationale: "Scored from interviews" })) });
    const x = (await svc<{ id: string }>(`insert into public.validation_experiments (organization_id, opportunity_id, experiment_type, title, hypothesis, target_audience, success_criteria, failure_criteria, created_by)
      values ($1,$2,'customer_discovery','Interviews','Forwarders retype data daily','Forwarders','5 of 8 confirm','fewer than 3',$3) returning id`, [owner.orgId, o, owner.userId]))[0].id;
    await asRaw(owner, `update public.validation_experiments set status = 'running' where id = $1`, [x]);
    await asRaw(owner, `update public.validation_experiments set status = 'completed', outcome = 'supported', results = '7 of 8 confirmed', results_recorded_by = $2, results_recorded_at = now() where id = $1`, [x, owner.userId]);
    const { id, result } = await generateRecommendation(analyst, { type: "opportunity", id: o });
    expect(result.decision).toBe("advance");
    expect(result.requiresApproval).toBe(true);
    await expect(reviewRecommendation(analyst, id, { decision: "accepted" })).rejects.toThrow();
    await expect(reviewRecommendation(owner, id, { decision: "accepted" })).rejects.toThrow(/needs an approved approval/);
    // Bypassing the service still fails in the database.
    await expect(asRaw(owner, `update public.decision_recommendations set status = 'accepted', reviewed_by = $2, reviewed_at = now() where id = $1`, [id, owner.userId])).rejects.toThrow(/APPROVED approval/);
    const { approvalId } = await requestRecommendationApproval(analyst, id);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "OK" });
    await reviewRecommendation(owner, id, { decision: "accepted", note: "Advance to validation" });
    const rec = await getRecommendation(viewer, id);
    expect(rec.status).toBe("accepted");
    expect(rec.reviewedByName).toBeTruthy();
    // Accepting executed nothing: the opportunity stage is unchanged.
    expect((await svc<{ stage: string }>(`select stage from public.opportunities where id = $1`, [o]))[0].stage).not.toBe("approved");
    // A new recommendation supersedes nothing that was already decided; a second pending one supersedes the first.
    const a = await generateRecommendation(analyst, { type: "opportunity", id: o });
    const b = await generateRecommendation(analyst, { type: "opportunity", id: o });
    expect((await getRecommendation(analyst, a.id)).status).toBe("superseded");
    expect((await getRecommendation(analyst, b.id)).status).toBe("pending_review");
    expect((await getRecommendation(analyst, id)).status).toBe("accepted");
    // Learning: harvested drafts, general scope gated.
    expect((await harvestExperimentLessons(analyst)).created).toBeGreaterThanOrEqual(1);
    const lesson = (await listInsights(analyst)).find((i) => i.experimentId === x)!;
    expect(lesson.status).toBe("draft");
    await expect(updateInsight(owner, lesson.id, { scope: "general" })).rejects.toThrow(/Only validated/);
    await expect(updateInsight(owner, lesson.id, { status: "validated", scope: "general" })).rejects.toThrow(/two independent cases/);
    await updateInsight(owner, lesson.id, { status: "validated", scope: "general", cases: 2 });
    expect((await listInsights(viewer)).find((i) => i.id === lesson.id)!.validatedByName).toBeTruthy();
    await expect(svc(`update public.knowledge_insights set cases = 1 where id = $1`, [lesson.id])).rejects.toThrow();
    await expect(updateInsight(analyst, lesson.id, { status: "retired" })).rejects.toThrow();
  });

  it("portfolio intelligence keeps missing data missing", async () => {
    const o = (await createOpportunity(owner, { title: "Unscored idea", problemStatement: "Unknown.", targetCustomer: "Someone" })).id;
    await setStrategicFit(owner, { type: "opportunity", id: o, strategicFit: 6 });
    await expect(setStrategicFit(analyst, { type: "opportunity", id: o, strategicFit: 9 })).rejects.toThrow();
    const p = await getPortfolioIntelligence(viewer);
    const row = p.rows.find((r) => r.id === o)!;
    expect(row.riskAdjusted).toBeNull();
    expect(row.weightedScore).toBeNull();
    expect(row.strategicFit).toBe(6);
    expect(Object.values(row.dims).every((v) => v === null)).toBe(true);
    expect(p.suggestions.find((s) => s.id === o)!.suggestion).toBe("gather_data");
    expect((await getPortfolioIntelligence(outsider)).rows.find((r) => r.id === o)).toBeUndefined();
  });

  it("lessons are scoped and validated by people; the dashboard reports honestly", async () => {
    const { id } = await createInsight(analyst, { kind: "channel", title: "Cold email underperformed for clinics", effect: "warns", tags: "dental, clinics" });
    expect((await listInsights(analyst)).find((i) => i.id === id)!.scope).toBe("similar_context");
    // Validating is admin-only: an analyst's direct update changes nothing (RLS).
    expect(await asRaw(analyst, `update public.knowledge_insights set status = 'validated', validated_by = $2, validated_at = now() where id = $1 returning id`, [id, analyst.userId])).toEqual([]);
    expect((await listInsights(analyst)).find((i) => i.id === id)!.status).toBe("draft");
    const d = await getIntelligenceDashboard(viewer);
    expect(d.counts.simulatedFindings).toBeGreaterThan(0);
    expect(d.counts.realFindings).toBeGreaterThan(0);
    expect(d.externalProviders.every((p) => p.status === "not_configured")).toBe(true);
    expect((await getIntelligenceDashboard(outsider)).counts.runs).toBe(0);
  });
});
