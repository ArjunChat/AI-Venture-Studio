/**
 * Venture Intelligence Engine: evaluations, the deterministic Market Research
 * Agent, problem discovery, validation experiments and their approval guard,
 * workflow transitions and organization isolation — through the services AND
 * via direct writes (database guards are the backstop).
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { addCompetitor, createOpportunity, getOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { decideApproval } from "@/lib/services/approvals";
import { getRun } from "@/lib/services/agents";
import {
  createExperiment, discoverProblems, getOpportunityIntelligence, getPipelineSignals, requestExperimentApproval, runMarketResearch,
  saveEvaluation, updateExperiment,
} from "@/lib/services/intelligence";
import { CRITERION_KEYS } from "@/lib/intelligence/evaluation";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;
let oppId: string;

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const experiment = (o: Record<string, unknown> = {}) => ({
  type: "outreach", title: "Email 20 clinic managers", hypothesis: "Clinic managers reply to a specific offer.", targetAudience: "Clinic managers",
  method: "Build list\nSend messages", resources: "Email account", successCriteria: "≥ 4 replies", failureCriteria: "< 2 replies",
  needsExternalContact: true, ...o,
});

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Intel");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Other");
  oppId = (await createOpportunity(analyst, {
    title: "Lab-result re-entry for vet clinics",
    problemStatement: "Reception staff re-type lab results into the practice system by hand.",
    targetCustomer: "Independent veterinary clinics in the UK",
  })).id;
});

describe("deterministic Market Research Agent", () => {
  it("runs with no model, no cost, honest labelling, and invents no scores", async () => {
    const r = await runMarketResearch(analyst, oppId);
    expect(r.report.kind).toBe("rule_based_analysis");
    expect(r.report.disclaimer).toMatch(/No AI model was called and no web research/);
    expect(r.report.evaluation.weightedScore).toBeNull();
    expect(r.experimentsAdded).toBeGreaterThan(0);
    expect(r.hypothesesAdded).toBeGreaterThan(0);

    const run = await getRun(analyst, r.runId);
    expect(run.run).toMatchObject({ mode: "dry_run", status: "succeeded" });
    expect(Number(run.run.estimatedCostUsd)).toBe(0);
    expect(run.events.some((e: { message: string }) => /No AI model is called/.test(e.message))).toBe(true);

    const intel = await getOpportunityIntelligence(analyst, oppId);
    expect(intel.latest).toBeNull(); // no evaluation was fabricated
    expect(intel.experiments.every((x) => x.status === "planned" && x.source === "rule_based" && x.results == null)).toBe(true);
    expect(intel.lastAgentRun?.kind).toBe("rule_based_analysis");
  });

  it("re-running does not duplicate proposals", async () => {
    const r = await runMarketResearch(analyst, oppId);
    expect(r.experimentsAdded).toBe(0);
    expect(r.hypothesesAdded).toBe(0);
  });

  it("viewers cannot run it", async () => {
    await expect(runMarketResearch(viewer, oppId)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("venture evaluation", () => {
  it("saves append-only versions with a computed summary", async () => {
    await createEvidence(analyst, { opportunityId: oppId, title: "Forum thread on lab re-entry", category: "customer_complaint", sourceUrl: "https://example.com/t", evidenceStatus: "unverified_claim" });
    const criteria = CRITERION_KEYS.slice(0, 8).map((criterion) => ({ criterion, score: 7, rationale: "Judgement from interviews to date" }));
    const v1 = await saveEvaluation(analyst, oppId, { businessModel: "vertical_software", criteria, costEstimate: { buildUsdMax: 5000, monthlyUsd: 50 } });
    const v2 = await saveEvaluation(analyst, oppId, { businessModel: "vertical_software", criteria: criteria.map((c) => ({ ...c, score: 6 })) });
    expect([v1.version, v2.version]).toEqual([1, 2]);
    const intel = await getOpportunityIntelligence(viewer, oppId);
    expect(intel.latest?.version).toBe(2);
    expect(intel.history).toHaveLength(2);
    expect(intel.evaluation.weightedScore).toBe(6);
    expect(intel.evaluation.caveat).toMatch(/not evidence/);
    const ps = intel.evaluation.criteria.find((c) => c.criterion === "problem_severity")!;
    expect(ps.evidenceCount).toBe(1);
    expect(ps.evidenceGrade).toBe("moderate");
  });

  it("rejects invalid input and viewers", async () => {
    await expect(saveEvaluation(analyst, oppId, { businessModel: "crypto", criteria: [] })).rejects.toMatchObject({ code: "validation" });
    await expect(saveEvaluation(analyst, oppId, { businessModel: "other", criteria: [{ criterion: "gross_margin", score: 12 }] })).rejects.toMatchObject({ code: "validation" });
    await expect(saveEvaluation(viewer, oppId, { businessModel: "other", criteria: [] })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("database: users cannot forge model drafts or edit versions in place", async () => {
    await expect(asRaw(analyst, `insert into public.opportunity_evaluations (organization_id, opportunity_id, version, business_model, source, created_by) values ($1,$2,99,'other','agent_live',$3)`,
      [owner.orgId, oppId, analyst.userId])).rejects.toThrow(/agent runtime/);
    await expect(asRaw(analyst, `insert into public.opportunity_evaluations (organization_id, opportunity_id, version, business_model, created_by) values ($1,$2,98,'other',$3)`,
      [owner.orgId, oppId, owner.userId])).rejects.toThrow(/signed-in user/);
    await expect(asRaw(analyst, `update public.opportunity_evaluations set weighted_score = 10 where opportunity_id = $1`, [oppId])).rejects.toThrow(/permission denied/);
  });
});

describe("validation experiments and approvals", () => {
  let expId: string;

  it("an outreach experiment cannot run without an approved approval", async () => {
    expId = (await createExperiment(analyst, oppId, experiment())).id;
    await expect(updateExperiment(analyst, expId, { status: "running" })).rejects.toThrow(/APPROVED approval/);
    // Direct write is refused too.
    await expect(asRaw(analyst, `update public.validation_experiments set status = 'running' where id = $1`, [expId])).rejects.toThrow(/APPROVED approval/);
  });

  it("an experiment may not be created as already run", async () => {
    await expect(asRaw(analyst,
      `insert into public.validation_experiments (organization_id, opportunity_id, experiment_type, title, hypothesis, target_audience, success_criteria, failure_criteria, status)
       values ($1,$2,'customer_discovery','Fake','Already done','x','a','b','running')`, [owner.orgId, oppId])).rejects.toThrow(/start as planned/);
  });

  it("a costed experiment must be marked as spending", async () => {
    await expect(createExperiment(analyst, oppId, experiment({ type: "landing_page", estCostMaxUsd: 100 }))).rejects.toMatchObject({ code: "validation" });
  });

  it("approval → run → completed with a person's results", async () => {
    const { approvalId } = await requestExperimentApproval(analyst, expId);
    await expect(requestExperimentApproval(analyst, expId)).rejects.toThrow(/already has/);
    // Pending is not enough.
    await expect(updateExperiment(analyst, expId, { status: "running" })).rejects.toThrow(/APPROVED approval/);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Go" });
    await updateExperiment(analyst, expId, { status: "running" });
    await expect(updateExperiment(analyst, expId, { status: "completed" })).rejects.toMatchObject({ code: "validation" });
    await updateExperiment(analyst, expId, { status: "completed", outcome: "supported", results: "6 of 20 replied; 3 calls booked." });
    const x = (await getOpportunityIntelligence(viewer, oppId)).experiments.find((e) => e.id === expId)!;
    expect(x).toMatchObject({ status: "completed", outcome: "supported", approvalStatus: "approved" });
    expect(x.resultsRecordedByName).toBeTruthy();
    await expect(updateExperiment(analyst, expId, { status: "running" })).rejects.toThrow(/cannot move/);
  });

  it("an approval for a different opportunity does not count", async () => {
    const other = (await createOpportunity(analyst, { title: "Unrelated idea for testing" })).id;
    const y = (await createExperiment(analyst, other, experiment())).id;
    const z = (await createExperiment(analyst, oppId, experiment({ title: "Second outreach" }))).id;
    const { approvalId } = await requestExperimentApproval(analyst, y);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "ok" });
    await expect(updateExperiment(analyst, z, { status: "running", approvalId })).rejects.toThrow(/APPROVED approval/);
  });

  it("desk research needs no approval", async () => {
    const d = (await createExperiment(analyst, oppId, experiment({ type: "competitor_analysis", title: "Desk review", needsExternalContact: false }))).id;
    await expect(requestExperimentApproval(analyst, d)).rejects.toThrow(/needs no approval/);
    await updateExperiment(analyst, d, { status: "running" });
  });
});

describe("problem discovery", () => {
  it("turns human observations into Inbox hypotheses without duplicates", async () => {
    const brief = { segment: "Independent dental practices", signal: "manual_workflow", observations: "Staff copy referral letters into the PMS by hand.\nRecall reminders are phoned manually each week." };
    const r = await discoverProblems(analyst, brief);
    expect(r.created).toHaveLength(2);
    const o = await getOpportunity(analyst, r.created[0].id);
    expect(o).toMatchObject({ stage: "inbox", source: "agent", targetCustomer: "Independent dental practices" });
    expect(o.summary).toMatch(/not yet validated/);
    expect((await discoverProblems(analyst, brief)).created).toHaveLength(0);
    await expect(discoverProblems(viewer, brief)).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("workflow transitions and pipeline signals", () => {
  it("progress reflects recorded work and never claims approval", async () => {
    let p = (await getOpportunityIntelligence(analyst, oppId)).progress;
    expect(p.steps.find((s) => s.key === "evidence")!.status).toBe("todo"); // one sourced item is not enough
    await createEvidence(analyst, { opportunityId: oppId, title: "Competitor pricing page", category: "pricing", sourceUrl: "https://example.com/p", evidenceStatus: "unverified_claim" });
    await addCompetitor(analyst, oppId, { name: "Generic PMS" });
    p = (await getOpportunityIntelligence(analyst, oppId)).progress;
    expect(p.steps.find((s) => s.key === "evidence")!.status).toBe("done");
    expect(p.steps.find((s) => s.key === "competitors")!.status).toBe("done");
    expect(p.steps.find((s) => s.key === "review")!.status).toBe("todo");
    expect(["inbox", "initial_research", "problem_validation", "market_validation", "opportunity_scored"]).toContain(p.recommendedStage);
    const signals = await getPipelineSignals(analyst, [oppId]);
    expect(signals[oppId]).toMatchObject({ evaluationScore: 6, validationStatus: "completed" });
    expect(signals[oppId].evidenceGrade).toBe("moderate");
  });
});

describe("organization isolation", () => {
  it("other organizations see and change nothing", async () => {
    await expect(getOpportunityIntelligence(outsider, oppId)).rejects.toMatchObject({ code: "not_found" });
    await expect(runMarketResearch(outsider, oppId)).rejects.toMatchObject({ code: "not_found" });
    await expect(saveEvaluation(outsider, oppId, { businessModel: "other", criteria: [] })).rejects.toMatchObject({ code: "not_found" });
    expect(await getPipelineSignals(outsider, [oppId])).toEqual({});
    // Forged org context: RLS still refuses.
    await expect(getOpportunityIntelligence({ ...outsider, orgId: owner.orgId }, oppId)).rejects.toBeTruthy();
    expect(await asRaw(outsider, `select id from public.validation_experiments`)).toHaveLength(0);
    expect(await asRaw(outsider, `select id from public.opportunity_evaluations`)).toHaveLength(0);
  });

  it("anon has no access to the new tables", async () => {
    const grants = await db.withService((tx) => tx.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants where grantee = 'anon' and table_name in ('opportunity_evaluations', 'validation_experiments')`));
    expect(grants[0].n).toBe(0);
  });
});
