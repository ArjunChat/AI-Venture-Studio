/**
 * Venture Creation & Execution (Phase 3): the full lifecycle from an approved
 * opportunity to a launch assessment, with database-enforced guards,
 * orchestration (dependencies, approvals, retries, live-model refusal) and
 * organization isolation.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { addCompetitor, createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { createVenture } from "@/lib/services/ventures";
import { decideApproval, requestApproval } from "@/lib/services/approvals";
import { listAgents } from "@/lib/services/agents";
import { saveGtmPlan, saveRevenueModel } from "@/lib/services/gtm";
import {
  acceptDeliverable, assessLaunchReadiness, attestLaunchItem, buildMvp, cancelJob, generateBlueprint, generateOperations, generateProductDeliverables,
  getArtifact, getDeliverable, getExecutionPortfolio, getVentureExecution, recordExternalTestRun, requestJobApproval, requestLaunchApproval, retryJob,
  runChecks, runPipeline, startPipeline, updateTaskStatus,
} from "@/lib/services/venture-execution";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;
let oppId: string;
let ventureId: string;
let unapprovedVentureId: string;

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const inputs = {
  capabilities: ["Send automatic receipt reminders to clients", "Collect receipts by email forward", "Show a month-end completeness dashboard"],
  entities: ["Client", "Receipt"],
  nonFunctional: ["Mobile-friendly"],
  platforms: ["Web"],
  risks: ["Clients ignore reminders"],
  launchMilestones: [{ title: "Pilot with 5 bookkeepers", targetDate: "2027-02-01" }],
};

async function approvedVenture(name: string) {
  const o = (await createOpportunity(analyst, { title: `${name} opportunity`, problemStatement: "A real problem for a real customer.", targetCustomer: "Bookkeepers" })).id;
  const a = (await requestApproval(analyst, { approvalType: "opportunity_approval", title: `Approve ${name}`, proposedAction: "Advance", opportunityId: o })).id;
  await decideApproval(owner, a, { decision: "approved", comment: "Go" });
  return (await createVenture(owner, { name, opportunityId: o })).id;
}

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Exec");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Elsewhere");
  oppId = (await createOpportunity(analyst, {
    title: "Receipt chasing for bookkeepers",
    problemStatement: "Bookkeepers spend days each month chasing clients for receipts.",
    targetCustomer: "Independent bookkeepers with 20–80 small-business clients",
    proposedSolution: "Automatically requests, collects and files receipts from clients",
  })).id;
  await createEvidence(analyst, {
    opportunityId: oppId, title: "Bookkeeper interview notes", category: "customer_interview", evidenceStatus: "unverified_claim",
    sourceUrl: "https://example.org/notes/1", observation: "Chasing receipts is the most hated month-end task.",
  });
  await addCompetitor(analyst, oppId, { name: "Generic doc tool", competitorType: "indirect", weaknesses: "No automatic reminders" });
  const a = (await requestApproval(analyst, { approvalType: "opportunity_approval", title: "Approve receipt chasing", proposedAction: "Advance", opportunityId: oppId })).id;
  await decideApproval(owner, a, { decision: "approved", comment: "Go" });
  ventureId = (await createVenture(owner, { name: "ReceiptChaser", opportunityId: oppId, targetCustomer: "Independent bookkeepers" })).id;
  unapprovedVentureId = (await createVenture(owner, { name: "Side idea" })).id;
  await saveGtmPlan(analyst, ventureId, {
    businessModel: "micro_saas",
    customer: { pains: [{ text: "Month-end chasing takes days", basis: "research_backed", sources: ["https://example.org/notes/1"] }] },
    strategy: { sections: { value_proposition: { text: "Month-end closes without chasing anyone", basis: "hypothesis" } } },
  });
  await saveRevenueModel(analyst, ventureId, { name: "Base", modelType: "subscription", horizonMonths: 12, scenarios: { base: { pricePerMonth: 39, startingCustomers: 0, newCustomersPerMonth: 10, monthlyChurnPct: 4, grossMarginPct: 85, cacUsd: 120, fixedCostsPerMonth: 1500 } } });
});

describe("agent registry", () => {
  it("adds five execution agents, disabled and not implemented", async () => {
    const agents = await listAgents(owner);
    expect(agents).toHaveLength(16);
    const keys = ["venture_blueprint", "product_development", "mvp_factory", "business_operations", "launch_readiness"];
    expect(agents.filter((a) => keys.includes(a.key))).toHaveLength(5);
    expect(agents.every((a) => !a.enabled && a.implementationStatus === "not_implemented")).toBe(true);
  });
});

describe("blueprint engine", () => {
  it("refuses ventures without an approved opportunity or venture_creation approval", async () => {
    await expect(generateBlueprint(owner, unapprovedVentureId, inputs)).rejects.toMatchObject({ code: "validation" });
    const e = await getVentureExecution(owner, unapprovedVentureId);
    expect(e.eligibility.eligible).toBe(false);
  });

  it("enforces permissions and organization isolation", async () => {
    await expect(generateBlueprint(viewer, ventureId, inputs)).rejects.toMatchObject({ code: "forbidden" });
    await expect(generateBlueprint(outsider, ventureId, inputs)).rejects.toMatchObject({ code: "not_found" });
    await expect(getVentureExecution(outsider, ventureId)).rejects.toMatchObject({ code: "not_found" });
  });

  it("assembles a versioned blueprint from existing records and keeps gaps missing", async () => {
    const r = await generateBlueprint(analyst, ventureId, inputs);
    expect(r.version).toBe(1);
    const e = await getVentureExecution(analyst, ventureId);
    const bp = e.blueprint!.content;
    const sec = (k: string) => bp.sections.find((s) => s.key === k)!;
    expect(sec("problem_statement").items[0].text).toMatch(/chasing clients/);
    expect(sec("pain_points").items.some((i) => i.basis === "research_backed")).toBe(true);
    expect(sec("competitive_positioning").items[0].text).toMatch(/Generic doc tool/);
    expect(sec("capital_requirements").items.some((i) => i.basis === "computed")).toBe(true);
    expect(sec("validation_milestones").status).toBe("missing"); // no experiments recorded
    expect(e.blueprint!.markdown).toContain("MISSING");
    // Re-generating without inputs reuses the previous inputs; versions are kept.
    const r2 = await generateBlueprint(analyst, ventureId);
    expect(r2.version).toBe(2);
    expect((await getVentureExecution(analyst, ventureId)).blueprint!.inputs.capabilities).toHaveLength(3);
  });

  it("is immutable and records a $0 rule-based run", async () => {
    await expect(asRaw(analyst, `update public.venture_blueprints set completeness = 1 where venture_id = $1`, [ventureId])).rejects.toThrow(/permission denied|append-only/);
    await expect(asRaw(owner, `delete from public.venture_blueprints where venture_id = $1`, [ventureId])).rejects.toThrow();
    const run = await asRaw(analyst, `select r.mode, r.status, r.estimated_cost_usd::float8 as cost, r.metadata->>'modelCalled' as model from public.agent_runs r join public.agents a on a.id = r.agent_id where a.key = 'venture_blueprint' and r.venture_id = $1 limit 1`, [ventureId]);
    expect(run[0]).toMatchObject({ mode: "dry_run", status: "succeeded", cost: 0, model: "false" });
  });
});

describe("product development and operations", () => {
  it("generates 11 versioned deliverables; content is immutable; acceptance is human", async () => {
    const r = await generateProductDeliverables(analyst, ventureId);
    expect(r.deliverables).toHaveLength(11);
    const prd = r.deliverables.find((d) => d.kind === "prd")!;
    const d = await getDeliverable(viewer, prd.id);
    expect(d.bodyMd).toContain("Product requirements document");
    expect(d.status).toBe("draft");
    await expect(asRaw(analyst, `update public.venture_deliverables set body_md = 'x' where id = $1`, [prd.id])).rejects.toThrow(/immutable/);
    await expect(asRaw(analyst, `update public.venture_deliverables set status = 'accepted', accepted_by = $2, accepted_at = now() where id = $1`, [prd.id, owner.userId])).rejects.toThrow(/signed-in user/);
    await acceptDeliverable(analyst, prd.id);
    expect((await getDeliverable(analyst, prd.id)).status).toBe("accepted");
    await expect(acceptDeliverable(viewer, prd.id)).rejects.toMatchObject({ code: "forbidden" });
    // A new generation supersedes the previous versions.
    const r2 = await generateProductDeliverables(analyst, ventureId);
    expect(r2.deliverables.find((x) => x.kind === "prd")!.version).toBe(2);
    expect((await getDeliverable(analyst, prd.id)).status).toBe("superseded");
    await expect(acceptDeliverable(analyst, prd.id)).rejects.toMatchObject({ code: "validation" });
  });

  it("drafts seven operating documents", async () => {
    const r = await generateOperations(analyst, ventureId);
    expect(r.documents.map((d) => d.kind).sort()).toEqual(["knowledge_base", "onboarding_workflow", "operating_checklists", "partnership_process", "sales_process", "sop", "support_procedures"]);
    expect(r.documents.find((d) => d.kind === "partnership_process")!.missing).toBe(1);
  });
});

describe("MVP factory", () => {
  it("creates the workspace, tasks, clean artifacts and a passing static report", async () => {
    const r = await buildMvp(analyst, ventureId);
    expect(r.buildNumber).toBe(1);
    expect(r.refused).toEqual([]);
    expect(r.report.status).toBe("passed");
    expect(r.report.codeGeneration.available).toBe(false);
    const e = await getVentureExecution(analyst, ventureId);
    expect(e.project!.status).toBe("building");
    expect(e.tasks.map((t) => t.key)).toEqual(expect.arrayContaining(["T-setup", "T-db", "T-auth", "T-api-client", "T-ui-receipt", "T-tests", "T-readiness", "T-billing"]));
    expect(e.artifacts.map((a) => a.path)).toEqual(expect.arrayContaining(["README.md", "api/openapi.json", "db/migrations/001_init.sql", ".env.example"]));
    const env = e.artifacts.find((a) => a.path === ".env.example")!;
    expect((await getArtifact(viewer, env.id)).content).toMatch(/^DATABASE_URL=$/m);
    expect(e.deployment.ready).toBe(false);
    expect(e.deployment.items.find((i) => i.key === "code_compiled_and_tested")!.status).toBe("unverified");
  });

  it("refuses unsafe or secret-bearing artifacts and edits at the database", async () => {
    const p = (await asRaw(analyst, `select id from public.venture_projects where venture_id = $1`, [ventureId]))[0] as { id: string };
    const ins = (path: string, scan = "clean", content = "x") => asRaw(analyst,
      `insert into public.project_artifacts (organization_id, project_id, venture_id, build_number, path, kind, content, sha256, bytes, scan_status) values ($1,$2,$3,1,$4,'plan',$5,$6,1,$7)`,
      [owner.orgId, p.id, ventureId, path, content, "a".repeat(64), scan]);
    await expect(ins("../escape.md")).rejects.toThrow();
    await expect(ins("/etc/passwd.md")).rejects.toThrow();
    await expect(ins("ok-but-blocked.md", "blocked")).rejects.toThrow();
    await expect(asRaw(analyst, `update public.project_artifacts set content = 'changed' where project_id = $1`, [p.id])).rejects.toThrow(/permission denied|append-only/);
    await expect(asRaw(analyst, `update public.project_check_runs set status = 'passed' where project_id = $1`, [p.id])).rejects.toThrow(/permission denied|append-only/);
  });

  it("enforces task order and human completion", async () => {
    const e = await getVentureExecution(analyst, ventureId);
    const db1 = e.tasks.find((t) => t.key === "T-db")!;
    const setup = e.tasks.find((t) => t.key === "T-setup")!;
    await expect(updateTaskStatus(analyst, db1.id, { status: "done" })).rejects.toMatchObject({ code: "validation" });
    await expect(updateTaskStatus(analyst, setup.id, { status: "blocked" })).rejects.toMatchObject({ code: "validation" });
    await expect(asRaw(analyst, `update public.project_tasks set status = 'done', completed_by = $2, completed_at = now() where id = $1`, [setup.id, owner.userId])).rejects.toThrow(/signed-in user/);
    await expect(asRaw(analyst, `update public.project_tasks set depends_on = '{}' where id = $1`, [db1.id])).rejects.toThrow(/fixed/);
    await updateTaskStatus(analyst, setup.id, { status: "done" });
    await updateTaskStatus(analyst, db1.id, { status: "done" });
    const after = await getVentureExecution(analyst, ventureId);
    expect(after.tasks.find((t) => t.key === "T-db")!.status).toBe("done");
  });

  it("re-checks stored artifacts, keeps task progress on rebuild, records external tests by a person", async () => {
    const c = await runChecks(analyst, ventureId);
    expect(c.report.status).toBe("passed");
    const r2 = await buildMvp(analyst, ventureId);
    expect(r2.buildNumber).toBe(2);
    const e = await getVentureExecution(analyst, ventureId);
    expect(e.tasks.find((t) => t.key === "T-setup")!.status).toBe("done");
    await recordExternalTestRun(analyst, ventureId, { status: "failed", externalRef: "https://ci.example.org/run/1", notes: "2 failures" });
    await expect(asRaw(analyst, `insert into public.project_check_runs (organization_id, project_id, venture_id, build_number, run_type, status, recorded_by) select organization_id, id, venture_id, 2, 'external', 'passed', $2 from public.venture_projects where venture_id = $1`, [ventureId, owner.userId])).rejects.toThrow(/signed-in user/);
    const e2 = await getVentureExecution(analyst, ventureId);
    expect(e2.launch.items.find((i) => i.key === "automated_tests")!.status).toBe("blocked");
  });
});

describe("launch readiness", () => {
  it("never treats documents as proof, needs attestations and a product_launch approval", async () => {
    const a1 = await assessLaunchReadiness(analyst, ventureId);
    expect(a1.assessment.launchReady).toBe(false);
    expect(a1.assessment.items.find((i) => i.key === "operations_docs")!.status).toBe("unverified");
    expect(a1.assessment.items.find((i) => i.key === "launch_approval")!.status).toBe("incomplete");

    await expect(attestLaunchItem(analyst, ventureId, { itemKey: "terms_privacy", status: "completed", note: "Reviewed" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(attestLaunchItem(owner, ventureId, { itemKey: "static_checks", status: "completed", note: "Trust me" })).rejects.toMatchObject({ code: "validation" });
    await attestLaunchItem(owner, ventureId, { itemKey: "terms_privacy", status: "completed", note: "Reviewed by counsel", evidenceUrl: "https://example.org/terms" });
    await attestLaunchItem(owner, ventureId, { itemKey: "payments_live", status: "not_applicable", note: "Free pilot" });
    await expect(asRaw(owner, `insert into public.launch_attestations (organization_id, venture_id, item_key, status, note, attested_by) values ($1,$2,'security_review','completed','x y z',$3)`, [owner.orgId, ventureId, analyst.userId])).rejects.toThrow(/own name/);
    await expect(asRaw(owner, `update public.launch_attestations set note = 'edited' where venture_id = $1`, [ventureId])).rejects.toThrow(/permission denied|append-only/);

    await expect(asRaw(owner, `insert into public.launch_assessments (organization_id, venture_id, version, content, score, launch_ready) values ($1,$2,99,'{}',1,true)`, [owner.orgId, ventureId])).rejects.toThrow(/product_launch/);

    const { approvalId } = await requestLaunchApproval(analyst, ventureId);
    await expect(requestLaunchApproval(analyst, ventureId)).rejects.toMatchObject({ code: "validation" });
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Approved for a closed pilot" });
    const a2 = await assessLaunchReadiness(analyst, ventureId);
    expect(a2.assessment.items.find((i) => i.key === "launch_approval")!.status).toBe("completed");
    expect(a2.assessment.items.find((i) => i.key === "terms_privacy")!.status).toBe("completed");
    expect(a2.assessment.items.find((i) => i.key === "payments_live")!.status).toBe("not_applicable");
    expect(a2.assessment.launchReady).toBe(false); // tasks open, tests failed, docs unverified
    expect(a2.version).toBe(2);
  });
});

describe("agent orchestration", () => {
  it("runs the full pipeline in dependency order with append-only history", async () => {
    const v = await approvedVenture("Pipeline Co");
    const { pipelineId } = await startPipeline(analyst, v);
    await expect(startPipeline(analyst, v)).rejects.toMatchObject({ code: "validation" });
    const r = await runPipeline(analyst, pipelineId);
    // The blueprint has no capabilities, so product deliverables flag gaps but still succeed; static checks warn but do not fail.
    expect(r.jobs.map((j) => [j.stepKey, j.state])).toEqual([
      ["blueprint", "succeeded"], ["product_development", "succeeded"], ["mvp_build", "succeeded"], ["static_checks", "succeeded"], ["business_operations", "succeeded"], ["launch_assessment", "succeeded"],
    ]);
    expect(r.progress).toMatchObject({ done: 6, total: 6, failed: 0 });
    const e = await getVentureExecution(analyst, v);
    expect(e.pipeline!.events.length).toBeGreaterThanOrEqual(18);
    expect(e.lastAssessment!.launchReady).toBe(false);
    await expect(asRaw(analyst, `update public.agent_job_events set message = 'x' where venture_id = $1`, [v])).rejects.toThrow(/permission denied|append-only/);
    await expect(asRaw(analyst, `update public.agent_jobs set executor = 'live_model' where venture_id = $1`, [v])).rejects.toThrow(/fixed/);
  });

  it("holds approval-gated jobs until a person approves", async () => {
    const v = await approvedVenture("Gated Co");
    const { pipelineId } = await startPipeline(analyst, v, { approvalSteps: ["mvp_build"] });
    let r = await runPipeline(analyst, pipelineId);
    const state = (k: string) => r.jobs.find((j) => j.stepKey === k)!.state;
    expect(state("blueprint")).toBe("succeeded");
    expect(state("business_operations")).toBe("succeeded");
    expect(state("mvp_build")).toBe("awaiting_approval");
    expect(state("launch_assessment")).toBe("pending");
    const job = r.jobs.find((j) => j.stepKey === "mvp_build")!;
    await expect(asRaw(analyst, `update public.agent_jobs set state = 'running' where id = $1`, [job.id])).rejects.toThrow(/APPROVED approval/);
    const { approvalId } = await requestJobApproval(analyst, job.id);
    r = await runPipeline(analyst, pipelineId);
    expect(state("mvp_build")).toBe("awaiting_approval"); // still pending
    await decideApproval(owner, approvalId, { decision: "approved", comment: "OK" });
    r = await runPipeline(analyst, pipelineId);
    expect(r.progress).toMatchObject({ done: 6, total: 6 });
  });

  it("refuses live-model execution at $0, blocks dependents, supports retry and cancellation", async () => {
    const v = await approvedVenture("Live Co");
    const { pipelineId } = await startPipeline(analyst, v, { executor: "live_model" });
    const r = await runPipeline(analyst, pipelineId);
    const bp = r.jobs.find((j) => j.stepKey === "blueprint")!;
    expect(bp.state).toBe("failed");
    expect(bp.lastError).toMatch(/no model provider|\$0/);
    expect(r.jobs.filter((j) => j.state === "blocked")).toHaveLength(5);
    await expect(asRaw(analyst, `update public.agent_jobs set state = 'running' where id = $1`, [bp.id])).rejects.toThrow(/live-model/);
    await expect(retryJob(analyst, bp.id)).rejects.toMatchObject({ code: "validation" });
    const runs = await asRaw(analyst, `select count(*)::int as n from public.agent_runs where venture_id = $1`, [v]);
    expect(runs[0]).toMatchObject({ n: 0 }); // nothing executed

    const v2 = await approvedVenture("Cancel Co");
    const p2 = await startPipeline(analyst, v2);
    const e = await getVentureExecution(analyst, v2);
    const prod = e.pipeline!.jobs.find((j) => j.stepKey === "product_development")!;
    const c = await cancelJob(analyst, prod.id);
    expect(c.cancelled).toEqual(["product_development", "mvp_build", "static_checks", "launch_assessment"]);
    const r2 = await runPipeline(analyst, p2.pipelineId);
    expect(r2.jobs.filter((j) => j.state === "succeeded").map((j) => j.stepKey)).toEqual(["blueprint", "business_operations"]);
  });
});

describe("venture deletion", () => {
  it("is not available to end users; a trusted delete cascades through append-only history", async () => {
    const v = await approvedVenture("Delete Co");
    const { pipelineId } = await startPipeline(analyst, v);
    await runPipeline(analyst, pipelineId);
    // End users have no venture delete policy; removal happens through the trusted service path.
    await asRaw(owner, `delete from public.ventures where id = $1`, [v]);
    expect(await db.withService((tx) => tx.query(`select 1 from public.ventures where id = $1`, [v]))).toHaveLength(1);
    await db.withService((tx) => tx.query(`delete from public.ventures where id = $1`, [v]));
    const left = await db.withService((tx) => tx.query<{ n: number }>(
      `select (select count(*) from public.venture_blueprints where venture_id = $1) + (select count(*) from public.agent_job_events where venture_id = $1)
            + (select count(*) from public.project_artifacts where venture_id = $1) + (select count(*) from public.launch_assessments where venture_id = $1) as n`, [v]));
    const exists = await db.withService((tx) => tx.query(`select 1 from public.ventures where id = $1`, [v]));
    expect(exists).toHaveLength(0);
    expect(Number(left[0].n)).toBe(0);
  });
});

describe("portfolio execution view", () => {
  it("summarises stages, blockers and budget requirements without allocating capital", async () => {
    const p = await getExecutionPortfolio(viewer);
    const row = p.rows.find((x) => x.ventureId === ventureId)!;
    expect(row.stage).toBe("mvp_build");
    expect(row.blueprint!.version).toBe(2);
    expect(row.deliverables.total).toBe(11);
    expect(row.budget.peakCashNeedUsd).toBeGreaterThan(0);
    expect(p.rows.find((x) => x.ventureId === unapprovedVentureId)!.stage).toBe("no_blueprint");
    expect(p.caveat).toMatch(/does not allocate capital/);
    const other = await getExecutionPortfolio(outsider);
    expect(other.rows.find((x) => x.ventureId === ventureId)).toBeUndefined();
  });
});
