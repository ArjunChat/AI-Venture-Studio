/**
 * GTM & Revenue Intelligence: GTM plans, channel assessments, partners,
 * revenue models, growth experiments, approval enforcement (service AND
 * database), rule-based GTM agents, portfolio view and organization isolation.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { PGliteDatabase } from "@/lib/db/pglite";
import type { AuthContext } from "@/lib/auth/types";
import { addCompetitor, createOpportunity } from "@/lib/services/opportunities";
import { createEvidence } from "@/lib/services/evidence";
import { createVenture } from "@/lib/services/ventures";
import { decideApproval, requestApproval } from "@/lib/services/approvals";
import { getRun, listAgents } from "@/lib/services/agents";
import {
  createGrowthExperiment, createPartner, draftOpportunityGtm, getPortfolioGrowth, getVentureGtm, requestGtmApproval, runGtmAgent,
  saveChannelAssessment, saveGtmPlan, saveRevenueModel, updateChannelStatus, updateGrowthExperiment, updatePartnerStatus,
} from "@/lib/services/gtm";
import { growthTemplate } from "@/lib/gtm/growth";
import { addMember, createUserWithOrg, setupTestDb } from "../helpers/db";

let db: PGliteDatabase;
let owner: AuthContext;
let analyst: AuthContext;
let viewer: AuthContext;
let outsider: AuthContext;
let oppId: string;
let ventureId: string;

const asRaw = (ctx: AuthContext, sql: string, params: unknown[] = []) => db.withUser({ userId: ctx.userId }, (tx) => tx.query(sql, params));
const subscriptionInputs = { pricePerMonth: 49, startingCustomers: 0, newCustomersPerMonth: 15, monthlyChurnPct: 4, grossMarginPct: 82, cacUsd: 150, fixedCostsPerMonth: 1500 };

beforeAll(async () => {
  db = (await setupTestDb()) as PGliteDatabase;
  owner = await createUserWithOrg("GTM");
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
  const oppApproval = (await requestApproval(analyst, {
    approvalType: "opportunity_approval", title: "Approve receipt chasing", proposedAction: "Advance to venture creation", opportunityId: oppId,
  })).id;
  await decideApproval(owner, oppApproval, { decision: "approved", comment: "Go" });
  ventureId = (await createVenture(owner, { name: "ReceiptChaser", opportunityId: oppId, targetCustomer: "Independent bookkeepers" })).id;
});

describe("agent registry", () => {
  it("seeds the three new GTM agents for new organizations (11 total, all disabled and not implemented)", async () => {
    const agents = await listAgents(owner);
    expect(agents.map((a) => a.key)).toEqual(expect.arrayContaining(["customer_intelligence", "gtm_strategy", "growth_experiments", "gtm_research", "financial_analysis"]));
    expect(agents).toHaveLength(11);
    expect(agents.every((a) => !a.enabled && a.implementationStatus === "not_implemented")).toBe(true);
  });
});

describe("rule-based GTM agents", () => {
  it("customer intelligence drafts empty sections only, cites sourced evidence, invents no prices", async () => {
    await saveGtmPlan(analyst, ventureId, { businessModel: "micro_saas" });
    const r = await runGtmAgent(analyst, ventureId, "customer_intelligence");
    expect(r.output.kind).toBe("rule_based_gtm");
    expect(r.output.disclaimer).toMatch(/No AI model was called/);
    const g = await getVentureGtm(analyst, ventureId);
    expect(g.businessModel).toBe("micro_saas");
    expect(g.customer.icp?.description).toBe("Independent bookkeepers");
    expect(g.customer.pains[0].basis).toBe("research_backed");
    expect(g.customer.pains[0].sources?.length).toBe(1);
    expect(g.customer.wtp).toEqual([]);
    const run = await getRun(analyst, r.runId);
    expect(run.run).toMatchObject({ mode: "dry_run", status: "succeeded", ventureId });
    expect(Number(run.run.estimatedCostUsd)).toBe(0);
    expect(run.events.some((e: { message: string }) => /No AI model is called/.test(e.message))).toBe(true);
  });

  it("never overwrites human content", async () => {
    await saveGtmPlan(analyst, ventureId, { customer: { pains: [{ text: "Written by a person after 5 calls", basis: "assumption" }] } });
    await runGtmAgent(analyst, ventureId, "customer_intelligence");
    const g = await getVentureGtm(analyst, ventureId);
    expect(g.customer.pains).toEqual([{ text: "Written by a person after 5 calls", basis: "assumption", sources: [], detail: null }]);
  });

  it("strategy, distribution, revenue and growth agents write only drafts", async () => {
    await runGtmAgent(analyst, ventureId, "gtm_strategy");
    let g = await getVentureGtm(analyst, ventureId);
    expect(g.strategy.sections.positioning?.text).toBeTruthy();
    expect(g.strategy.pricingApproach).toBe("flat_subscription");
    expect(g.funnel.kind).toBe("product_led");

    const d = await runGtmAgent(analyst, ventureId, "gtm_research");
    expect((d.output.suggested as string[]).length).toBeGreaterThan(0);
    g = await getVentureGtm(analyst, ventureId);
    expect(g.channels.every((c) => c.status === "idea" && c.result.score === null && c.source === "rule_based")).toBe(true);

    const f = await runGtmAgent(analyst, ventureId, "financial_analysis");
    expect(f.summary).toMatch(/No revenue model yet/);

    const x = await runGtmAgent(analyst, ventureId, "growth_experiments");
    expect((x.output.created as string[]).length).toBeGreaterThan(0);
    g = await getVentureGtm(analyst, ventureId);
    expect(g.growth.every((e) => e.status === "planned" && e.results == null && e.source === "rule_based")).toBe(true);
    expect(g.lastRuns.length).toBe(5);
    // A second run never re-proposes a channel that already has an open experiment.
    const open = new Set<string | null>(g.growth.map((e) => e.channel));
    const again = await runGtmAgent(analyst, ventureId, "growth_experiments", { persist: false });
    expect((again.output.proposals as { channel: string }[]).every((p) => !open.has(p.channel))).toBe(true);
  });

  it("viewers cannot run agents or write", async () => {
    await expect(runGtmAgent(viewer, ventureId, "gtm_strategy")).rejects.toMatchObject({ code: "forbidden" });
    await expect(saveGtmPlan(viewer, ventureId, { kpis: [] })).rejects.toMatchObject({ code: "forbidden" });
    await expect(runGtmAgent(analyst, ventureId, "market_research")).rejects.toMatchObject({ code: "validation" });
  });
});

describe("revenue models", () => {
  it("computes projections from entered inputs and lists missing ones", async () => {
    const partial = await saveRevenueModel(analyst, ventureId, { name: "Draft pricing", modelType: "subscription", horizonMonths: 24, scenarios: { base: { pricePerMonth: 49 } } });
    let g = await getVentureGtm(analyst, ventureId);
    const m = g.revenueModels.find((r) => r.id === partial.id)!;
    expect(m.isPrimary).toBe(true); // first model becomes primary
    expect(m.analysis.missingInputs).toContain("monthlyChurnPct");
    expect(m.analysis.scenarios[1].projection).toEqual([]);

    await saveRevenueModel(analyst, ventureId, { name: "Draft pricing", modelType: "subscription", horizonMonths: 24, scenarios: { base: subscriptionInputs, conservative: { monthlyChurnPct: 7 } } }, partial.id);
    g = await getVentureGtm(analyst, ventureId);
    expect(g.primary?.analysis.missingInputs).toEqual([]);
    expect(g.primary?.analysis.label).toMatch(/not actual results/);
    expect(g.primary?.analysis.scenarios[0].inheritedFromBase).toContain("pricePerMonth");
    const stored = await asRaw(analyst, `select jsonb_typeof(inputs) as t, jsonb_typeof(inputs->'base') as b from public.revenue_models where id = $1`, [partial.id]);
    expect(stored[0]).toMatchObject({ t: "object", b: "object" });
  });

  it("keeps a single primary model", async () => {
    await saveRevenueModel(analyst, ventureId, { name: "Annual plan", modelType: "subscription", horizonMonths: 12, scenarios: { base: { ...subscriptionInputs, pricePerMonth: 40 } }, isPrimary: true });
    const g = await getVentureGtm(analyst, ventureId);
    expect(g.revenueModels.filter((r) => r.isPrimary)).toHaveLength(1);
    expect(g.primary?.name).toBe("Annual plan");
  });
});

describe("channels and approval enforcement", () => {
  let channelId: string;
  it("scores channels and flags paid ones", async () => {
    channelId = (await saveChannelAssessment(analyst, ventureId, {
      channel: "paid_advertising", scores: { reach: 4, relevance: 3, acquisition_cost: 2, conversion: 3, time_to_results: 5 }, estimatedCacUsd: 120,
    })).id;
    const g = await getVentureGtm(analyst, ventureId);
    const c = g.channels.find((x) => x.id === channelId)!;
    expect(c.result.score).not.toBeNull();
    expect(c.result.flags.some((f) => f.includes("approved budget"))).toBe(true);
  });

  it("cannot activate a channel without an approved approval (service and database)", async () => {
    await updateChannelStatus(analyst, channelId, { status: "shortlisted" });
    await expect(updateChannelStatus(analyst, channelId, { status: "approved" })).rejects.toThrow(/APPROVED approval/);
    await expect(asRaw(analyst, `update public.channel_assessments set status = 'active' where id = $1`, [channelId])).rejects.toThrow(/APPROVED approval/);
    const { approvalId } = await requestGtmApproval(analyst, "channel", channelId);
    const [a] = await asRaw(analyst, `select approval_type, venture_id, status from public.approvals where id = $1`, [approvalId]);
    expect(a).toMatchObject({ approval_type: "budget_allocation", venture_id: ventureId, status: "pending" });
    await expect(updateChannelStatus(analyst, channelId, { status: "approved" })).rejects.toThrow(/APPROVED approval/);
    await expect(requestGtmApproval(analyst, "channel", channelId)).rejects.toThrow(/already open/);
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Budget $300" });
    await updateChannelStatus(analyst, channelId, { status: "approved" });
    await updateChannelStatus(analyst, channelId, { status: "active" });
  });

  it("an approval for another venture does not count", async () => {
    const other = (await createVenture(owner, { name: "Other venture" })).id;
    const c = (await saveChannelAssessment(analyst, other, { channel: "seo_content", scores: {}, status: "shortlisted" })).id;
    const [a] = await asRaw(owner, `select id from public.approvals where venture_id = $1 and status = 'approved' limit 1`, [ventureId]);
    await expect(updateChannelStatus(analyst, c, { status: "approved", approvalId: a.id as string })).rejects.toThrow(/APPROVED approval/);
  });
});

describe("partners and commissions", () => {
  it("drafts a non-binding proposal and gates contact and agreement", async () => {
    const { id } = await createPartner(analyst, ventureId, {
      name: "Bookkeeping Weekly", partnerType: "affiliate", channel: "affiliate", website: "https://bookkeeping-weekly.example",
      compensation: { type: "percentage", ratePct: 20, durationMonths: 12 },
    });
    let g = await getVentureGtm(analyst, ventureId);
    let p = g.partners.find((x) => x.id === id)!;
    expect(p.status).toBe("proposal_drafted");
    expect(p.proposal).toMatch(/NOT AN OFFER/);
    expect(p.commission?.payoutPerCustomerUsd).toBeGreaterThan(0);

    await expect(updatePartnerStatus(analyst, id, { status: "approved_to_contact" })).rejects.toThrow(/APPROVED approval/);
    const contact = await requestGtmApproval(analyst, "partner", id);
    await decideApproval(owner, contact.approvalId, { decision: "approved", comment: "OK to email" });
    await updatePartnerStatus(analyst, id, { status: "approved_to_contact" });
    await updatePartnerStatus(analyst, id, { status: "in_discussion" });
    // The contact approval is not an agreement approval.
    await expect(updatePartnerStatus(analyst, id, { status: "agreement_signed_externally" })).rejects.toThrow(/contract_commitment/);
    const agreement = await requestGtmApproval(analyst, "partner_agreement", id);
    const [a] = await asRaw(analyst, `select approval_type from public.approvals where id = $1`, [agreement.approvalId]);
    expect(a.approval_type).toBe("contract_commitment");
    await expect(updatePartnerStatus(analyst, id, { status: "agreement_signed_externally" })).rejects.toThrow(/contract_commitment/);
    await decideApproval(owner, agreement.approvalId, { decision: "approved", comment: "Contract reviewed" });
    await updatePartnerStatus(analyst, id, { status: "agreement_signed_externally" });
    g = await getVentureGtm(analyst, ventureId);
    p = g.partners.find((x) => x.id === id)!;
    expect(p.status).toBe("agreement_signed_externally");
  });

  it("cannot insert a partner already in discussion directly", async () => {
    await expect(asRaw(analyst,
      `insert into public.distribution_partners (organization_id, venture_id, name, partner_type, status) values ($1,$2,'Sneaky','affiliate','in_discussion')`,
      [owner.orgId, ventureId])).rejects.toThrow(/APPROVED approval/);
  });
});

describe("growth experiments", () => {
  it("requires approval for paid/external execution and a person for results", async () => {
    const { id } = await createGrowthExperiment(analyst, ventureId, { ...growthTemplate("paid_advertising", "Bookkeepers"), successMetrics: "30 sign-ups" });
    await expect(updateGrowthExperiment(analyst, id, { status: "running" })).rejects.toThrow(/APPROVED approval/);
    await expect(asRaw(analyst, `insert into public.growth_experiments (organization_id, venture_id, title, hypothesis, target_segment, design, expected_outcome, failure_criteria, measurement_days, next_decision, status)
      values ($1,$2,'Ran it already','This already happened, trust me','x','A design that ran','x','x',7,'x','completed')`, [owner.orgId, ventureId])).rejects.toThrow(/start as planned/);
    const { approvalId } = await requestGtmApproval(analyst, "growth", id);
    const [a] = await asRaw(analyst, `select approval_type, estimated_financial_impact_usd::float8 as amt from public.approvals where id = $1`, [approvalId]);
    expect(a).toMatchObject({ approval_type: "external_spending", amt: 300 });
    await decideApproval(owner, approvalId, { decision: "approved", comment: "Cap $300" });
    await updateGrowthExperiment(analyst, id, { status: "running" });
    await expect(updateGrowthExperiment(analyst, id, { status: "completed", outcome: "supported" })).rejects.toMatchObject({ code: "validation" });
    await updateGrowthExperiment(analyst, id, { status: "completed", outcome: "refuted", results: "Spent $280; 9 sign-ups, 0 paid. CAC far above target." });
    const g = await getVentureGtm(analyst, ventureId);
    const x = g.growth.find((e) => e.id === id)!;
    expect(x).toMatchObject({ status: "completed", outcome: "refuted" });
    expect(x.resultsRecordedByName).toBeTruthy();
    expect(g.profile.dimensions.find((d) => d.key === "experiment_results")?.score).toBe(0);
  });

  it("internal $0 experiments need no approval", async () => {
    const { id } = await createGrowthExperiment(analyst, ventureId, { ...growthTemplate("product_led_growth", "Bookkeepers"), successMetrics: "40% activation" });
    await expect(requestGtmApproval(analyst, "growth", id)).rejects.toThrow(/needs no approval/);
    await updateGrowthExperiment(analyst, id, { status: "running" });
  });
});

describe("portfolio and opportunity drafts", () => {
  it("compares ventures with labelled projections", async () => {
    const rows = await getPortfolioGrowth(viewer);
    const r = rows.find((x) => x.ventureId === ventureId)!;
    expect(r.priorityScore).not.toBeNull();
    expect(r.dimensions.find((d) => d.key === "revenue_potential")?.basis).toBe("projection");
    expect(rows.find((x) => x.name === "Other venture")?.priorityScore).toBeNull();
  });

  it("drafts a GTM strategy for an opportunity without saving anything", async () => {
    const before = await asRaw(owner, `select count(*)::int as n from public.gtm_plans`);
    const d = await draftOpportunityGtm(viewer, oppId);
    expect(d.kind).toBe("rule_based_gtm_draft");
    expect(d.customer.pains[0].basis).toBe("research_backed");
    expect(d.channels.length).toBeGreaterThan(0);
    const after = await asRaw(owner, `select count(*)::int as n from public.gtm_plans`);
    expect(after[0].n).toBe(before[0].n);
  });
});

describe("organization isolation and grants", () => {
  it("outsiders can neither read nor write another organization's GTM data", async () => {
    await expect(getVentureGtm(outsider, ventureId)).rejects.toMatchObject({ code: "not_found" });
    await expect(saveGtmPlan(outsider, ventureId, { kpis: [] })).rejects.toMatchObject({ code: "not_found" });
    await expect(runGtmAgent(outsider, ventureId, "gtm_strategy")).rejects.toMatchObject({ code: "not_found" });
    for (const t of ["gtm_plans", "channel_assessments", "distribution_partners", "revenue_models", "growth_experiments"]) {
      const rows = await asRaw(outsider, `select count(*)::int as n from public.${t}`);
      expect(rows[0].n, t).toBe(0);
    }
    await expect(asRaw(outsider, `insert into public.revenue_models (organization_id, venture_id, name, model_type) values ($1,$2,'x1','subscription')`, [owner.orgId, ventureId])).rejects.toThrow();
    expect((await getPortfolioGrowth(outsider)).length).toBe(0);
  });

  it("anon has no access and RLS is on", async () => {
    const grants = await db.withService((tx) => tx.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants where grantee = 'anon'
         and table_name in ('gtm_plans', 'channel_assessments', 'distribution_partners', 'revenue_models', 'growth_experiments')`));
    expect(grants[0].n).toBe(0);
    const rls = await db.withService((tx) => tx.query<{ n: number }>(
      `select count(*)::int as n from pg_class c join pg_namespace s on s.oid = c.relnamespace
        where s.nspname = 'public' and c.relname in ('gtm_plans', 'channel_assessments', 'distribution_partners', 'revenue_models', 'growth_experiments') and c.relrowsecurity`));
    expect(rls[0].n).toBe(5);
  });

  it("end users cannot record model-generated content", async () => {
    await expect(asRaw(analyst, `update public.gtm_plans set source = 'agent_live' where venture_id = $1`, [ventureId])).rejects.toThrow(/agent runtime/);
  });
});
