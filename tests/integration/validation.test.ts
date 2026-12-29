/**
 * Stage E — opportunity validation and venture selection, end to end on
 * PGlite: a real Stage C/D candidate (mocked public endpoints) enters
 * validation; interviews, commercial evidence, competitors and experiments
 * are recorded by people; approval gates, RBAC, contact-detail access,
 * append-only history, worker restrictions, the "none ready" result, the
 * pilot recommendation, admin selection, outcomes, weight safeguards,
 * export/import and org isolation.
 *
 * Interview and commercial records below are SIMULATED test input. Nothing is
 * sent, published, charged or signed; no model is called.
 */
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGliteDatabase } from "@/lib/db/pglite";
import { runMigrations } from "@/lib/db/migrate";
import type { AuthContext } from "@/lib/auth/types";
import {
  createValidationExperiment, decideSelection, decideSelectionWeights, decideValidation, declinePilot, deleteInterviewContact, getCandidateValidation, getDecisionHistory,
  getInterviewContact, getSelectionRun, getValidationWorkspace, proposeSelectionWeights, recordCommercialEvidence, recordInterview, recordValidationOutcome,
  requestValidationExperimentApproval, requestValidationReview, runSelection, saveCompetitorEntry, startValidation, verifyCommercialEvidence,
} from "@/lib/services/validation";
import { updateExperiment } from "@/lib/services/intelligence";
import { decideApproval } from "@/lib/services/approvals";
import { getLearning } from "@/lib/services/assessments";
import { exportOrganization, importOrganization } from "@/lib/db/transfer";
import { setDiscoveryFetcherForTests } from "@/lib/worker/discovery-handlers";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";
import { runUntilIdle, seedAssessedCandidate } from "../helpers/market-seed";
import type { Worker } from "@/lib/worker/worker";
import { getMission } from "@/lib/services/agent-missions";

let db: PGliteDatabase;
let owner: AuthContext, admin: AuthContext, analyst: AuthContext, viewer: AuthContext, outsider: AuthContext;
let cand = "";
let worker: Worker;

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => db.withService((tx) => tx.query<T>(sql, params));
const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const today = new Date().toISOString().slice(0, 10);
const interview = (account: string, over: Record<string, unknown> = {}) => ({
  interviewDate: today, intervieweeRole: "Operations lead", accountLabel: account, problemConfirmed: "confirmed", frequency: "daily",
  currentSolution: "Spreadsheets and phone calls", urgency: "high", budget: "has_budget", authority: "influencer",
  statements: "We re-key every load by hand.\nIt costs us about two hours a day.", objections: "", ...over,
});

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("Validate");
  admin = await addMember(owner, "admin");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  outsider = await createUserWithOrg("Elsewhere");
  ({ candidateId: cand, worker } = await seedAssessedCandidate(db, owner));
}, 120_000);
afterAll(() => setDiscoveryFetcherForTests(null));

describe("entering validation", () => {
  it("only analysts and above start validation; the programme is prepared and nothing is sent", async () => {
    await expect(startValidation(viewer, cand, { reason: "Look closer" })).rejects.toMatchObject({ code: "forbidden" });
    const r = await startValidation(analyst, cand, { reason: "Ranked high on public evidence; needs customers" });
    expect(r.programmeVersion).toBe(1);
    await expect(startValidation(analyst, cand, { reason: "again" })).rejects.toThrow(/already in validation/);

    const v = await getCandidateValidation(viewer, cand);
    expect(v.candidate.validationStatus).toBe("under_validation");
    expect(v.programme!.questions.length).toBeGreaterThanOrEqual(15);
    expect(v.programme!.questions.length).toBeLessThanOrEqual(20);
    expect(v.programme!.hypotheses.every((h) => h.status === "untested")).toBe(true);
    // Public discussion is not validation: the problem stays a hypothesis.
    expect(v.review.claims.find((c) => c.key === "problem_confirmed")!.classification).toBe("hypothesis");
    expect(v.score.readiness).toBe("insufficient_evidence");
    expect(v.decisions.map((d) => d.decision)).toEqual(["start_validation"]);
    // No outbound message, email or approval was created.
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.approvals where candidate_id = $1`, [cand]))[0].n).toBe(0);
  });

  it("is invisible to another organisation", async () => {
    await expect(getCandidateValidation(outsider, cand)).rejects.toMatchObject({ code: "not_found" });
    expect(await asRaw(outsider, `select * from public.validation_decisions where candidate_id = $1`, [cand])).toHaveLength(0);
    expect((await getValidationWorkspace(outsider)).rows).toHaveLength(0);
  });
});

describe("interviews and contact details", () => {
  let withContact = "";
  it("records anonymous interviews; contact details need an admin and consent", async () => {
    await expect(recordInterview(viewer, cand, interview("Acct A"))).rejects.toMatchObject({ code: "forbidden" });
    await recordInterview(analyst, cand, interview("Acct A"));
    await expect(recordInterview(analyst, cand, interview("Acct B", { contactName: "Pat Example" }))).rejects.toThrow(/Only an admin/);
    await expect(recordInterview(admin, cand, interview("Acct B", { contactName: "Pat Example" }))).rejects.toThrow(/consent/);
    withContact = (await recordInterview(admin, cand, interview("Acct B", { contactName: "Pat Example", contactEmail: "pat@example.test", consent: "on" }))).id;
    await expect(recordInterview(analyst, cand, interview("Acct C", { interviewDate: "2999-01-01" }))).rejects.toMatchObject({ code: "validation" });
  });

  it("keeps contact details from analysts and viewers, even with direct SQL", async () => {
    expect(await asRaw(analyst, `select * from public.interview_contacts`)).toHaveLength(0);
    expect(await asRaw(viewer, `select * from public.interview_contacts`)).toHaveLength(0);
    await expect(getInterviewContact(analyst, withContact)).rejects.toMatchObject({ code: "forbidden" });
    expect((await getInterviewContact(admin, withContact))!.contactEmail).toBe("pat@example.test");
    const viewed = await svc<{ summary: string; metadata: unknown }>(`select summary, metadata from public.audit_logs where action = 'interview.contact_viewed' and entity_id = $1`, [withContact]);
    expect(viewed).toHaveLength(1);
    expect(JSON.stringify(viewed)).not.toContain("pat@example.test");
    const v = await getCandidateValidation(analyst, cand);
    expect(JSON.stringify(v)).not.toContain("pat@example.test");
    expect(v.interviewsWithContact).toBeNull();
    expect((await getCandidateValidation(admin, cand)).interviewsWithContact).toEqual([withContact]);
    await deleteInterviewContact(admin, withContact);
    expect(await getInterviewContact(admin, withContact)).toBeNull();
    expect((await getCandidateValidation(admin, cand)).interviews).toHaveLength(2);
  });

  it("interviews are append-only and never written by the worker", async () => {
    await expect(asRaw(analyst, `update public.customer_interviews set problem_confirmed = 'not_confirmed' where candidate_id = $1`, [cand])).rejects.toThrow();
    await expect(asRaw(analyst, `delete from public.customer_interviews where candidate_id = $1`, [cand])).rejects.toThrow();
    await expect(svc(`insert into public.customer_interviews (organization_id, candidate_id, interview_date, interviewee_role, account_label, problem_confirmed) values ($1,$2,current_date,'Bot','Fake','confirmed')`, [owner.orgId, cand]))
      .rejects.toThrow(/recorded only by a signed-in person/);
  });
});

describe("willingness to pay and competitors", () => {
  it("keeps interest, statements and commitments distinct; commitments need an admin and a reference", async () => {
    await recordCommercialEvidence(analyst, cand, { kind: "interview_interest", accountLabel: "Acct A", description: "Asked to see a demo" });
    await recordCommercialEvidence(analyst, cand, { kind: "stated_wtp", accountLabel: "Acct A", amountUsd: 250, period: "monthly", description: "Said they would pay about $250 a month" });
    await expect(recordCommercialEvidence(analyst, cand, { kind: "letter_of_intent", accountLabel: "Acct A", reference: "LOI-1", description: "LOI" })).rejects.toMatchObject({ code: "forbidden" });
    await expect(recordCommercialEvidence(admin, cand, { kind: "letter_of_intent", accountLabel: "Acct A", description: "LOI without a document" })).rejects.toMatchObject({ code: "validation" });
    let v = await getCandidateValidation(viewer, cand);
    expect(v.wtp.strength).toBe("stated");
    expect(v.wtp.committedUsdPerYear).toBe(0);
    expect(v.wtp.paidUsd).toBe(0);
    // Stated willingness to pay is not purchase intent.
    expect(v.score.gates.find((g) => g.key === "commitment")!.met).toBe(false);

    const loi = (await recordCommercialEvidence(admin, cand, { kind: "letter_of_intent", accountLabel: "Acct A", amountUsd: 3000, period: "annual", reference: "LOI-2026-001 (signed PDF, held offline)", description: "Non-binding LOI for a 3-month pilot" })).id;
    await expect(verifyCommercialEvidence(analyst, loi)).rejects.toMatchObject({ code: "forbidden" });
    await verifyCommercialEvidence(admin, loi);
    await expect(verifyCommercialEvidence(admin, loi)).rejects.toThrow(/Already verified/);
    await expect(asRaw(admin, `update public.commercial_evidence set amount_usd = 999999 where id = $1`, [loi])).rejects.toThrow(/fixed once recorded/);
    v = await getCandidateValidation(viewer, cand);
    expect(v.wtp.strength).toBe("committed");
    expect(v.wtp.paidUsd).toBe(0); // an LOI is not money
  });

  it("never stores a competitor price without its source", async () => {
    await expect(saveCompetitorEntry(analyst, cand, { name: "LoadMatch", category: "direct", pricing: "$199/month" })).rejects.toMatchObject({ code: "validation" });
    await saveCompetitorEntry(analyst, cand, { name: "LoadMatch", category: "direct", pricing: "$199/month", pricingSourceUrl: "https://loadmatch.example/pricing" });
    await saveCompetitorEntry(analyst, cand, { name: "Spreadsheets + phone", category: "manual_workflow" });
    const v = await getCandidateValidation(viewer, cand);
    const card = v.competition.cards.find((c) => c.name === "LoadMatch")!;
    expect(card.unknown).not.toContain("pricing");
    expect(v.competition.cards.find((c) => c.name === "Spreadsheets + phone")!.unknown).toContain("pricing");
    expect(v.competition.missingCategories.length).toBeGreaterThan(0);
  });
});

describe("experiments are prepared, approval-gated and recorded by people", () => {
  let exp = "";
  it("builds a $0 plan with gates; it cannot run until an admin approves", async () => {
    exp = (await createValidationExperiment(analyst, cand, { type: "customer_discovery" })).id;
    const x = (await svc<{ max: number; contact: boolean; status: string; sample: number }>(
      `select est_cost_max_usd::float8 as max, needs_external_contact as contact, status, sample_size as sample from public.validation_experiments where id = $1`, [exp]))[0];
    expect(x).toMatchObject({ max: 0, contact: true, status: "planned" });
    expect(x.sample).toBeGreaterThan(0);
    await expect(updateExperiment(analyst, exp, { status: "running" })).rejects.toThrow(/APPROVED approval/);
    // Even the worker cannot mark it running without the approval.
    await expect(svc(`update public.validation_experiments set status = 'running' where id = $1`, [exp])).rejects.toThrow(/APPROVED approval/);

    const { approvalId } = await requestValidationExperimentApproval(analyst, exp);
    const a = (await svc<{ type: string; candidate: string; status: string }>(`select approval_type as type, candidate_id as candidate, status from public.approvals where id = $1`, [approvalId]))[0];
    expect(a).toMatchObject({ type: "external_communication", candidate: cand, status: "pending" });
    await expect(requestValidationExperimentApproval(analyst, exp)).rejects.toThrow(/already has an approval/);
    await expect(updateExperiment(analyst, exp, { status: "running" })).rejects.toThrow(/APPROVED approval/);
    await decideApproval(admin, approvalId, { decision: "approved", comment: "Interviews via our own network only" });
    await updateExperiment(analyst, exp, { status: "running" });
  });

  it("a landing page needs publishing approval; a paid pilot needs spending approval", async () => {
    const lp = (await createValidationExperiment(analyst, cand, { type: "landing_page" })).id;
    const g = (await svc<{ pub: boolean; pd: boolean }>(`select needs_publishing as pub, needs_personal_data as pd from public.validation_experiments where id = $1`, [lp]))[0];
    expect(g.pub).toBe(true);
    const { approvalId } = await requestValidationExperimentApproval(analyst, lp);
    expect((await svc<{ t: string }>(`select approval_type as t from public.approvals where id = $1`, [approvalId]))[0].t).toBe("publishing");
    const pp = (await createValidationExperiment(analyst, cand, { type: "paid_pilot", estCostMaxUsd: 50 })).id;
    const ap = await requestValidationExperimentApproval(analyst, pp);
    expect((await svc<{ t: string }>(`select approval_type as t from public.approvals where id = $1`, [ap.approvalId]))[0].t).toBe("external_spending");
    // An "other"-type approval is not enough for a spending experiment.
    const other = (await svc<{ id: string }>(`insert into public.approvals (organization_id, approval_type, title, proposed_action, candidate_id, requested_by, status, decided_by, decided_at) values ($1,'other','Generic approval','Do something generic',$2,$3,'approved',$4,now()) returning id`, [owner.orgId, cand, analyst.userId, admin.userId]))[0];
    await expect(updateExperiment(analyst, pp, { status: "running", approvalId: other.id })).rejects.toThrow(/APPROVED approval/);
  });

  it("results are recorded by a signed-in person, never the worker", async () => {
    await expect(svc(`update public.validation_experiments set results = 'fake' where id = $1`, [exp])).rejects.toThrow(/signed-in person/);
    await expect(updateExperiment(analyst, exp, { status: "completed", outcome: "supported" })).rejects.toThrow(/Record the outcome/);
  });

  it("refuses a pilot while gates fail, and says so (no forced winner)", async () => {
    const r = await runSelection(analyst, {});
    expect(r.selection.outcome).toBe("none_ready");
    expect(r.selection.recommendation).toBeNull();
    expect(r.selection.noneReadyReason).toMatch(/No candidate meets every pilot gate/);
    await expect(decideSelection(admin, r.id, { decision: "accept", comment: "Go anyway" })).rejects.toThrow(/recommends no pilot/);
    // A pilot cannot be selected without an accepted run that recommends it, even with SQL.
    await expect(asRaw(admin, `insert into public.validation_decisions (organization_id, candidate_id, decision, from_status, to_status, reason, decided_by) values ($1,$2,'select_for_pilot','under_validation','selected_for_pilot','force',$3)`, [owner.orgId, cand, admin.userId]))
      .rejects.toThrow(/accepted selection run/);
  });

  it("recommends the pilot once first-hand evidence meets every gate; an admin selects it", async () => {
    // SIMULATED: six more accounts (8 in total), most confirming, three with existing spend, a second LOI.
    for (const [i, acct] of ["Acct C", "Acct D", "Acct E", "Acct F", "Acct G", "Acct H"].entries()) {
      await recordInterview(analyst, cand, interview(acct, i < 3 ? { existingSpendUsdPerYear: 2400 } : i === 5 ? { problemConfirmed: "partially" } : {}));
    }
    await recordCommercialEvidence(admin, cand, { kind: "letter_of_intent", accountLabel: "Acct C", amountUsd: 3000, period: "annual", reference: "LOI-2026-002", description: "Non-binding LOI" });
    await updateExperiment(analyst, exp, { status: "completed", outcome: "supported", results: "8 accounts interviewed; 7 confirmed the problem.", conclusion: "Problem confirmed in this segment." });

    expect((await getCandidateValidation(viewer, cand)).score.readiness).toBe("ready_for_pilot");
    await expect(runSelection(viewer, {})).rejects.toMatchObject({ code: "forbidden" });
    const r = await runSelection(analyst, {});
    expect(r.selection.outcome).toBe("pilot_recommended");
    const rec = r.selection.recommendation!;
    expect(rec.candidateId).toBe(cand);
    for (const k of ["thesis", "targetCustomer", "problem", "marketEvidence", "commercialOpportunity", "positioning", "businessModel", "mvpScope", "goToMarket", "operatingCosts", "assumptions", "risks", "milestones", "reasonsToProceed", "reasonsToReject"] as const) expect(rec[k]).toBeTruthy();
    expect((await getSelectionRun(viewer, null))!.status).toBe("proposed");

    await expect(decideSelection(analyst, r.id, { decision: "accept", comment: "Yes" })).rejects.toMatchObject({ code: "forbidden" });
    await decideSelection(admin, r.id, { decision: "accept", comment: "Proceed to a pilot plan; venture creation stays behind its own approval" });
    await expect(decideSelection(admin, r.id, { decision: "decline", comment: "Changed our mind" })).rejects.toThrow(/already been decided/);
    const v = await getCandidateValidation(viewer, cand);
    expect(v.candidate.validationStatus).toBe("selected_for_pilot");
    // Selection does not create a venture.
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.ventures where organization_id = $1`, [owner.orgId]))[0].n).toBe(0);
  });
});

describe("the analyst in validation mode", () => {
  it("delegates to the seven specialists on the worker, reads no contact details and writes nothing", async () => {
    await expect(requestValidationReview(viewer, cand)).rejects.toMatchObject({ code: "forbidden" });
    const before = (await svc<{ n: number }>(`select (select count(*) from public.customer_interviews) + (select count(*) from public.commercial_evidence) + (select count(*) from public.validation_experiments) + (select count(*) from public.selection_runs) as n`))[0].n;
    const { missionId } = await requestValidationReview(analyst, cand);
    await runUntilIdle(db, worker);
    const m = await getMission(viewer, missionId);
    const kids = (await svc<{ agent: string; status: string }>(`select agent_key as agent, status from public.agent_missions where parent_id = $1 order by agent_key`, [missionId]));
    expect(kids.map((k) => k.agent)).toEqual(["commercial_due_diligence", "competitive_validation", "customer_discovery", "customer_research", "experiment_design", "venture_selection", "wtp_analyst"]);
    expect(["succeeded", "escalated"]).toContain(m.mission.status);
    const r = m.mission.result as { mode: string; selection: { readiness: string } | null; willingnessToPay: { strength: string } | null };
    expect(r.mode).toBe("validation");
    expect(r.selection!.readiness).toBe("ready_for_pilot");
    expect(r.willingnessToPay!.strength).toBe("committed");
    expect(JSON.stringify(m)).not.toContain("pat@example.test");
    const after = (await svc<{ n: number }>(`select (select count(*) from public.customer_interviews) + (select count(*) from public.commercial_evidence) + (select count(*) from public.validation_experiments) + (select count(*) from public.selection_runs) as n`))[0].n;
    expect(after).toBe(before);
    // No paid call: the mission ran deterministically and nothing was spent.
    expect((await svc<{ n: number }>(`select count(*)::int as n from public.ai_invocations where organization_id = $1`, [owner.orgId]))[0].n).toBe(0);
  }, 60_000);
});

describe("decisions, outcomes and learning safeguards", () => {
  it("keeps the decision history append-only", async () => {
    const h = await getDecisionHistory(viewer);
    expect(h.decisions.map((d) => d.decision)).toEqual(["select_for_pilot", "start_validation"]);
    await expect(asRaw(admin, `update public.validation_decisions set reason = 'edited' where candidate_id = $1`, [cand])).rejects.toThrow();
    await expect(asRaw(admin, `delete from public.validation_decisions where candidate_id = $1`, [cand])).rejects.toThrow();
    await expect(decideValidation(analyst, cand, { decision: "reject", reason: "Not convinced" })).rejects.toMatchObject({ code: "forbidden" });
    await declinePilot(admin, cand, { reason: "Revisit after the next interviews" });
    expect((await getCandidateValidation(viewer, cand)).candidate.validationStatus).toBe("ready_for_selection");
  });

  it("records validation outcomes separately from Stage D ranking learning", async () => {
    await expect(recordValidationOutcome(analyst, cand, { outcome: "problem_confirmed", reason: "Confirmed" })).rejects.toMatchObject({ code: "forbidden" });
    await recordValidationOutcome(admin, cand, { outcome: "problem_confirmed", reason: "7 of 8 accounts confirmed in interviews" });
    const snap = (await svc<{ snapshot: { selection: Record<string, number | null> } }>(`select snapshot from public.candidate_outcomes where candidate_id = $1 and source = 'validation'`, [cand]))[0].snapshot;
    expect(Object.keys(snap.selection)).toHaveLength(17);
    expect((await getLearning(owner)).stats.total).toBe(0);
  });

  it("never proposes weights from too few outcomes, and only admins (never agents or the worker) change weights", async () => {
    await expect(proposeSelectionWeights(analyst, { profile: "b2b_saas" })).rejects.toMatchObject({ code: "forbidden" });
    const p = await proposeSelectionWeights(owner, { profile: "b2b_saas" });
    expect(p.stored).toBe(false);
    expect(p.proposal.reason).toMatch(/12/);
    await expect(svc(`insert into public.selection_weights (organization_id, profile, version, weights) values ($1,'b2b_saas',1,'{}')`, [owner.orgId])).rejects.toThrow(/signed-in admin/);
    await expect(asRaw(analyst, `insert into public.selection_weights (organization_id, profile, version, weights, proposed_by) values ($1,'b2b_saas',1,'{}',$2)`, [owner.orgId, analyst.userId])).rejects.toThrow();
    await expect(decideSelectionWeights(owner, "00000000-0000-4000-8000-000000000000", { decision: "apply" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("audits every write", async () => {
    const actions = (await svc<{ action: string }>(`select distinct action from public.audit_logs where organization_id = $1 and (action like 'validation.%' or action like 'selection.%' or action like 'experiment.%')`, [owner.orgId])).map((r) => r.action);
    for (const a of ["validation.start_validation", "validation.programme_prepared", "validation.interview_recorded", "validation.contact_deleted", "validation.commercial_recorded", "validation.commercial_verified",
      "validation.competitor_recorded", "experiment.planned", "experiment.running", "experiment.completed", "selection.run", "selection.accepted", "validation.select_for_pilot", "validation.decline_pilot", "validation.outcome_recorded"]) {
      expect(actions).toContain(a);
    }
  });

  it("shows the workspace counts", async () => {
    const w = await getValidationWorkspace(viewer);
    expect(w.counts).toMatchObject({ readyForSelection: 1, interviews: 8, experimentsRunning: 0, experimentsCompleted: 1 });
    expect(w.runs.length).toBe(2);
  });
});

describe("export and import", () => {
  it("round-trips validation history, decisions and commitments", async () => {
    const exported = await exportOrganization(db, owner.orgId);
    const rows = (n: string) => exported.tables.find((t) => t.name === n)?.rows.length ?? 0;
    expect(rows("customer_interviews")).toBe(8);
    expect(rows("validation_decisions")).toBe(3);
    expect(rows("selection_runs")).toBe(2);
    expect(rows("interview_contacts")).toBe(0);
    const target = await PGliteDatabase.open();
    await runMigrations(target, { applyLocalShim: true, rootDir: path.resolve(__dirname, "../..") });
    for (const u of exported.users) await target.withService((tx) => tx.query(`insert into auth.users (id, email) values ($1, $2)`, [u.id, u.email]));
    const plan = await importOrganization(target, exported, { dryRun: false });
    expect(plan.problems).toEqual([]);
    expect(plan.applied).toBe(true);
    const n = async (t: string) => (await target.withService((tx) => tx.query<{ n: number }>(`select count(*)::int as n from public.${t}`)))[0].n;
    expect(await n("customer_interviews")).toBe(8);
    expect(await n("validation_decisions")).toBe(3);
    expect(await n("commercial_evidence")).toBe(4);
    expect(await n("validation_experiments")).toBe(3);
    // The restore flag is transaction-local: the worker is still refused afterwards.
    await expect(target.withService((tx) => tx.query(`insert into public.customer_interviews (organization_id, candidate_id, interview_date, interviewee_role, account_label, problem_confirmed) select organization_id, candidate_id, current_date, 'Bot', 'Fake', 'confirmed' from public.customer_interviews limit 1`)))
      .rejects.toThrow(/signed-in person/);
    await target.close();
  }, 120_000);
});
