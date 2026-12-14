import { beforeAll, describe, expect, it } from "vitest";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";
import type { AuthContext } from "@/lib/auth/types";
import { createOpportunity, getOpportunity } from "@/lib/services/opportunities";
import { createEvidence, getEvidence, listEvidence, updateEvidence, saveResearchDocument, listResearchDocuments } from "@/lib/services/evidence";
import { compareOpportunities, getScoreSheet, saveScores, updateDimensions } from "@/lib/services/scoring";
import { commentOnApproval, decideApproval, getApproval, listApprovals, requestApproval, resubmitApproval, withdrawApproval } from "@/lib/services/approvals";
import { createVenture, getVenture, listVentures, monthlyProfit, updateVenture } from "@/lib/services/ventures";
import { getRun, listAgents, listRuns, reportExternalRun, startAgentRun, updateAgentConfig } from "@/lib/services/agents";
import { getFinanceSummary, recordCostEvent, saveModelPricing, saveSpendingLimit } from "@/lib/services/finance";
import { getOverview } from "@/lib/services/dashboard";
import { listAuditLogs } from "@/lib/services/audit";
import { updateOrgSettings } from "@/lib/services/settings";

let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let oppId: string;
let evidenceIds: string[] = [];

beforeAll(async () => {
  await setupTestDb();
  owner = await createUserWithOrg("Workflow Studio");
  analyst = await addMember(owner, "analyst");
  viewer = await addMember(owner, "viewer");
  oppId = (await createOpportunity(analyst, { title: "Automated permit tracking for contractors", stage: "initial_research" })).id;
});

describe("organization bootstrap", () => {
  it("seeds configuration: 12 dimensions, 11 disabled unimplemented agents, $1,000 budget", async () => {
    const sheet = await getScoreSheet(owner, oppId);
    expect(sheet.dimensions).toHaveLength(12);
    const agents = await listAgents(owner);
    expect(agents).toHaveLength(11);
    expect(agents.every((a) => !a.enabled && a.implementationStatus === "not_implemented")).toBe(true);
    const fin = await getFinanceSummary(owner);
    expect(fin.budget.monthlyBudgetUsd).toBe(1000);
    expect(fin.budget.spentUsd).toBe(0);
  });
});

describe("evidence", () => {
  it("creates evidence with epistemic status and enforces verified-fact rules", async () => {
    await expect(createEvidence(analyst, { opportunityId: oppId, title: "Verified without source", category: "pricing", evidenceStatus: "verified_fact" }))
      .rejects.toMatchObject({ code: "validation" });
    const a = await createEvidence(analyst, {
      opportunityId: oppId, title: "Forum thread on permit delays", category: "community_discussion",
      sourceUrl: "https://example.com/thread", evidenceStatus: "unverified_claim", painPoint: "Permits take weeks",
    });
    const b = await createEvidence(analyst, { opportunityId: oppId, title: "Contractors would pay for alerts", category: "other", evidenceStatus: "hypothesis" });
    evidenceIds = [a.id, b.id];
    const ev = await getEvidence(analyst, a.id);
    expect(ev.verifiedByName).toBeNull();
    // Verify it: records the verifier.
    await updateEvidence(analyst, a.id, { ...stripEvidence(ev), evidenceStatus: "verified_fact" });
    const verified = await getEvidence(analyst, a.id);
    expect(verified.evidenceStatus).toBe("verified_fact");
    expect(verified.verifiedByName).toBeTruthy();
    expect(verified.verifiedAt).toBeTruthy();
    expect((await listEvidence(viewer, { status: "hypothesis" })).length).toBe(1);
    await expect(createEvidence(viewer, { opportunityId: oppId, title: "Viewer evidence", category: "other" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("research documents", async () => {
    await saveResearchDocument(analyst, null, { title: "Permit landscape memo", opportunityId: oppId, content: "# Findings\n- TBD" });
    expect((await listResearchDocuments(viewer, oppId))[0].title).toBe("Permit landscape memo");
  });
});

describe("scoring", () => {
  it("saves scores with evidence links and computes weighted/unweighted summary", async () => {
    const sheet = await getScoreSheet(analyst, oppId);
    const [d1, d2] = sheet.dimensions;
    const summary = await saveScores(analyst, oppId, {
      entries: [
        { dimensionId: d1.id, score: 8, rationale: "Weeks of delay", confidence: "high", evidenceIds: [evidenceIds[0]] },
        { dimensionId: d2.id, score: 4, confidence: "low", evidenceIds: [evidenceIds[1]] },
      ],
    });
    // d1 weight 1.5, d2 weight 1.0 -> (12 + 4) / 2.5 = 6.4 ; unweighted 6
    expect(summary.weightedScore).toBe(6.4);
    expect(summary.unweightedScore).toBe(6);
    expect(summary.readiness).toBe("incomplete");
    expect(summary.verifiedCoverage).toBe(0.5);
    expect(summary.gaps.find((g) => g.dimensionId === d2.id)?.reasons).toEqual(["no_verified_evidence", "low_confidence"]);
    await expect(saveScores(analyst, oppId, { entries: [{ dimensionId: d1.id, score: 11 }] })).rejects.toMatchObject({ code: "validation" });
    const opp = await getOpportunity(analyst, oppId);
    expect(opp.weightedScore).toBe(6.4);
    expect((await compareOpportunities(viewer)).rows[0].summary.weightedScore).toBe(6.4);
  });

  it("only admins configure weights", async () => {
    const sheet = await getScoreSheet(owner, oppId);
    const updates = sheet.dimensions.map((d) => ({ id: d.id, weight: d.weight, isActive: d.isActive }));
    await expect(updateDimensions(analyst, updates)).rejects.toMatchObject({ code: "forbidden" });
    updates[1].weight = 3;
    await updateDimensions(owner, updates);
    expect((await getScoreSheet(owner, oppId)).summary.weightedScore).toBe(5.3); // (8*1.5 + 4*3) / 4.5
  });
});

describe("approvals", () => {
  let approvalId: string;
  it("analyst requests approval; opportunity moves to awaiting_approval", async () => {
    approvalId = (await requestApproval(analyst, {
      approvalType: "opportunity_approval", title: "Approve permit tracking", proposedAction: "Advance to venture creation",
      riskLevel: "medium", opportunityId: oppId, evidenceIds,
    })).id;
    expect((await getOpportunity(owner, oppId)).stage).toBe("awaiting_approval");
    await expect(requestApproval(analyst, { approvalType: "opportunity_approval", title: "Duplicate", proposedAction: "dup", opportunityId: oppId }))
      .rejects.toMatchObject({ code: "validation" });
  });

  it("analysts cannot decide; DB trigger also blocks direct updates", async () => {
    await expect(decideApproval(analyst, approvalId, { decision: "approved" })).rejects.toMatchObject({ code: "forbidden" });
    const { asUser } = await import("@/lib/services/base");
    await expect(asUser(analyst, (tx) => tx.query(`update public.approvals set status='approved', decided_by=$2, decided_at=now() where id=$1`, [approvalId, analyst.userId])))
      .rejects.toThrow(/only admins or owners/);
  });

  it("request changes -> resubmit -> approve, with full history", async () => {
    await expect(decideApproval(owner, approvalId, { decision: "changes_requested" })).rejects.toMatchObject({ code: "validation" });
    await decideApproval(owner, approvalId, { decision: "changes_requested", comment: "Add pricing evidence" });
    expect((await getOpportunity(owner, oppId)).stage).toBe("opportunity_scored");
    await resubmitApproval(analyst, approvalId, { comment: "Added pricing research" });
    expect((await getOpportunity(owner, oppId)).stage).toBe("awaiting_approval");
    await commentOnApproval(viewer, approvalId, { comment: "x" }).catch((e) => expect(e.code).toBe("forbidden"));
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Go" });
    const { approval, history, evidence } = await getApproval(viewer, approvalId);
    expect(approval.status).toBe("approved");
    expect(approval.decidedByName).toBeTruthy();
    expect(history.map((h) => h.action)).toEqual(["submitted", "changes_requested", "resubmitted", "approved"]);
    expect(evidence).toHaveLength(2);
    expect((await getOpportunity(owner, oppId)).stage).toBe("approved");
    await expect(decideApproval(owner, approvalId, { decision: "rejected", comment: "late" })).rejects.toMatchObject({ code: "validation" });
  });

  it("respects the self-approval setting", async () => {
    await updateOrgSettings(owner, { name: "Workflow Studio", allowSelfApproval: false });
    const id = (await requestApproval(owner, { approvalType: "budget_allocation", title: "Allocate $500 for tests", proposedAction: "Allocate", estimatedFinancialImpactUsd: "500" })).id;
    await expect(decideApproval(owner, id, { decision: "approved" })).rejects.toMatchObject({ code: "forbidden" });
    await withdrawApproval(owner, id);
    expect((await listApprovals(owner, { status: "withdrawn" })).length).toBe(1);
    await updateOrgSettings(owner, { name: "Workflow Studio", allowSelfApproval: true });
  });

  it("approval history is append-only", async () => {
    const { asUser } = await import("@/lib/services/base");
    await expect(asUser(owner, (tx) => tx.query(`delete from public.approval_history where approval_id=$1`, [approvalId]))).rejects.toThrow();
  });
});

describe("ventures", () => {
  it("only approved opportunities become ventures; metrics are never assumed", async () => {
    const other = (await createOpportunity(analyst, { title: "Unapproved idea" })).id;
    await expect(createVenture(owner, { name: "Too early", opportunityId: other })).rejects.toMatchObject({ code: "validation" });
    await expect(createVenture(analyst, { name: "Analyst venture" })).rejects.toMatchObject({ code: "forbidden" });
    const { id } = await createVenture(owner, { name: "PermitPilot", opportunityId: oppId, status: "building" });
    expect((await getOpportunity(owner, oppId)).stage).toBe("venture_creation");
    const { venture } = await getVenture(viewer, id);
    expect(venture.monthlyRevenueUsd).toBeNull();
    expect(monthlyProfit(venture)).toBeNull();
    await updateVenture(owner, id, { name: "PermitPilot", opportunityId: oppId, status: "launched", monthlyRevenueUsd: "1200", monthlyOperatingCostUsd: "300", customerCount: "4" });
    const v2 = (await getVenture(owner, id)).venture;
    expect(monthlyProfit(v2)).toBe(900);
    expect((await listVentures(owner)).length).toBe(1);
  });
});

describe("agents", () => {
  it("dry runs record history without model calls or cost; live runs are refused", async () => {
    const agent = (await listAgents(owner)).find((a) => a.key === "market_research")!;
    const { id } = await startAgentRun(analyst, agent.id, { mode: "dry_run", opportunityId: oppId });
    const { run, events } = await getRun(viewer, id);
    expect(run.status).toBe("succeeded");
    expect(run.estimatedCostUsd).toBe(0);
    expect(run.output?.kind).toBe("dry_run");
    expect(events.some((e) => e.level === "warn" && /not implemented/.test(e.message))).toBe(true);
    await expect(startAgentRun(analyst, agent.id, { mode: "live" })).rejects.toThrow(/Live execution unavailable/);
    await expect(startAgentRun(viewer, agent.id, { mode: "dry_run" })).rejects.toMatchObject({ code: "forbidden" });
    expect((await listRuns(owner, { agentId: agent.id })).length).toBe(1);
  });

  it("only admins configure agents; provider requires a model", async () => {
    const agent = (await listAgents(owner))[0];
    const base = { name: agent.name, category: agent.category };
    await expect(updateAgentConfig(analyst, agent.id, base)).rejects.toMatchObject({ code: "forbidden" });
    await expect(updateAgentConfig(owner, agent.id, { ...base, provider: "anthropic" })).rejects.toMatchObject({ code: "validation" });
    await updateAgentConfig(owner, agent.id, { ...base, provider: "anthropic", model: "example-model", temperature: "0.2" });
    expect((await listAgents(owner))[0].provider).toBe("anthropic");
  });

  it("external runtime reports runs with cost estimated from configured pricing", async () => {
    await saveModelPricing(owner, { provider: "anthropic", model: "example-model", inputUsdPerMillion: "3", outputUsdPerMillion: "15", sourceNote: "test fixture" });
    const { id } = await reportExternalRun(analyst, { agentKey: "competitor_intelligence", status: "succeeded", provider: "anthropic", model: "example-model", inputTokens: 100000, outputTokens: 20000 });
    const { run } = await getRun(owner, id);
    expect(run.estimatedCostUsd).toBeCloseTo(0.6, 6); // 0.3 + 0.3
    const fin = await getFinanceSummary(owner);
    expect(fin.aiSpendUsd).toBeCloseTo(0.6, 6);
    expect(fin.byAgent[0].key).toBe("Competitor Intelligence Agent");
  });
});

describe("finance", () => {
  it("records costs, tracks budget and raises alerts", async () => {
    await expect(recordCostEvent(analyst, { provider: "aws", costUsd: "5" })).rejects.toMatchObject({ code: "forbidden" });
    await saveSpendingLimit(owner, { scope: "organization", limitUsd: "100", alertThresholdPct: "50" });
    await recordCostEvent(owner, { provider: "vercel", costCategory: "infrastructure", usageType: "subscription", costUsd: "60" });
    const fin = await getFinanceSummary(owner);
    expect(fin.budget.monthlyBudgetUsd).toBe(100);
    expect(fin.budget.state).toBe("warning");
    expect(fin.alerts.length).toBe(1);
    expect(fin.byCategory.map((c) => c.key).sort()).toEqual(["ai_model", "infrastructure"]);
    const logs = await listAuditLogs(owner, { action: "budget" });
    expect(logs.rows.some((r) => r.action === "budget.threshold_crossed")).toBe(true);
  });
});

describe("dashboard", () => {
  it("computes overview strictly from stored data", async () => {
    const o = await getOverview(viewer);
    expect(o.opportunities.total).toBe(2);
    expect(o.opportunities.approved).toBe(1);
    expect(o.ventures.active).toBe(1);
    expect(o.ventures.reportedMonthlyRevenueUsd).toBe(1200);
    expect(o.evidence).toEqual({ total: 2, verified: 1 });
    expect(o.agents.runsThisMonth).toBe(2);
    expect(o.costs.monthSpendUsd).toBeCloseTo(60.6, 6);
    expect(o.recentActivity.length).toBeGreaterThan(0);
  });

  it("a fresh organization shows zeros and null revenue", async () => {
    const fresh = await createUserWithOrg("Empty Studio");
    const o = await getOverview(fresh);
    expect(o.opportunities.total).toBe(0);
    expect(o.ventures.reportedMonthlyRevenueUsd).toBeNull();
    expect(o.costs.monthSpendUsd).toBe(0);
  });
});

function stripEvidence(e: Awaited<ReturnType<typeof getEvidence>>) {
  return {
    opportunityId: e.opportunityId, title: e.title, description: e.description ?? undefined, sourceUrl: e.sourceUrl ?? undefined,
    sourceName: e.sourceName ?? undefined, category: e.category, evidenceStatus: e.evidenceStatus, collectedAt: e.collectedAt,
    customerSegment: e.customerSegment ?? undefined, painPoint: e.painPoint ?? undefined, observation: e.observation ?? undefined,
    confidence: e.confidence, notes: e.notes ?? undefined,
  };
}
