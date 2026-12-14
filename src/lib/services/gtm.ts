/**
 * GTM & Revenue Intelligence — services.
 *
 * Persists each venture's GTM workspace (customer profile, strategy, funnel,
 * KPIs), channel assessments, distribution partners, revenue models and
 * growth experiments, and computes everything else on read with the pure
 * modules in src/lib/gtm.
 *
 * Nothing here contacts anyone, publishes, advertises or spends money.
 * Activating channels, contacting partners and running external or paid
 * experiments need APPROVED approvals (database-enforced). The GTM agents run
 * only in their rule-based mode: agent_runs.mode = 'dry_run',
 * output.kind = 'rule_based_gtm', zero tokens, $0.
 */
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { isBusinessModel, type BusinessModel } from "@/lib/intelligence/business-models";
import { summarizeBasis } from "@/lib/gtm/basis";
import {
  allFindings, draftCustomerProfile, EMPTY_PROFILE, mergeDraft, reviewCustomerProfile, type CustomerProfile, type ProfileReview,
} from "@/lib/gtm/customer";
import {
  defaultFunnel, defaultKpis, draftGtmStrategy, EMPTY_STRATEGY, funnelRequirements, mergeStrategy, validateGtmStrategy,
  type Funnel, type GtmStrategy, type Kpi, type StrategyReview,
} from "@/lib/gtm/strategy";
import { channelFit, channelLabel, channelMeta, rankChannels, scoreChannel, suggestedChannels, type Channel, type ChannelScore } from "@/lib/gtm/channels";
import { calculateCommission, draftCommissionProposal, type CommissionResult, type Compensation } from "@/lib/gtm/commissions";
import { analyzeRevenueModel, baseMetric, type InputValues, type RevenueAnalysis, type RevenueModelType } from "@/lib/gtm/revenue";
import {
  growthApprovalRequirement, growthExperimentSchema, growthUpdateSchema, GROWTH_TRANSITIONS, planGrowthExperiments, prioritizeExperiment,
  type ApprovalRequirement, type GrowthExperimentInput, type GrowthPriority, type GrowthStatus,
} from "@/lib/gtm/growth";
import { comparePortfolio, ventureGrowthProfile, type VentureGrowthInput, type VentureGrowthProfile } from "@/lib/gtm/portfolio";
import { GTM_RUN_DISCLAIMER, gtmAgent, isGtmAgentKey, type GtmAgentKey } from "@/lib/gtm/agents";
import {
  channelAssessmentSchema, channelStatusSchema, customerProfileSchema, funnelSchema, kpisSchema, partnerSchema, partnerStatusSchema,
  revenueModelSaveSchema, strategySchema,
} from "@/lib/gtm/schemas";
import { z } from "zod";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------
export interface ChannelRow {
  id: string;
  channel: Channel;
  scores: Record<string, number | null>;
  rationale: string | null;
  estimatedCacUsd: number | null;
  compensation: Compensation | null;
  status: string;
  approvalId: string | null;
  approvalStatus: string | null;
  source: string;
  result: ChannelScore;
  commission: CommissionResult | null;
}
export interface PartnerRow {
  id: string;
  name: string;
  partnerType: string;
  channel: Channel | null;
  website: string | null;
  audienceNotes: string | null;
  compensation: Compensation | null;
  status: string;
  approvalId: string | null;
  approvalStatus: string | null;
  notes: string | null;
  commission: CommissionResult | null;
  proposal: string | null;
}
export interface RevenueModelRow {
  id: string;
  name: string;
  modelType: RevenueModelType;
  horizonMonths: number;
  inputs: { base: InputValues; conservative?: InputValues; optimistic?: InputValues };
  isPrimary: boolean;
  notes: string | null;
  updatedAt: Date;
  analysis: RevenueAnalysis;
}
export interface GrowthRow extends GrowthExperimentInput {
  id: string;
  status: GrowthStatus;
  approvalId: string | null;
  approvalStatus: string | null;
  outcome: string | null;
  results: string | null;
  resultsRecordedByName: string | null;
  resultsRecordedAt: Date | null;
  source: string;
  createdAt: Date;
  priority: GrowthPriority;
  approval: ApprovalRequirement;
}
export interface VentureGtm {
  venture: { id: string; name: string; status: string; opportunityId: string | null; businessModelText: string | null; targetCustomer: string | null };
  businessModel: BusinessModel | null;
  businessModelSource: "plan" | "evaluation" | null;
  planId: string | null;
  planUpdatedAt: Date | null;
  customer: CustomerProfile;
  customerReview: ProfileReview;
  strategy: GtmStrategy;
  strategyReview: StrategyReview;
  funnel: Funnel;
  funnelRequirements: ReturnType<typeof funnelRequirements>;
  kpis: Kpi[];
  channels: ChannelRow[];
  unassessedSuggestions: { channel: Channel; label: string; fit: string; note: string | null }[];
  partners: PartnerRow[];
  revenueModels: RevenueModelRow[];
  primary: RevenueModelRow | null;
  growth: GrowthRow[];
  growthSuggestions: ReturnType<typeof planGrowthExperiments>;
  profile: VentureGrowthProfile;
  lastRuns: { id: string; agentKey: string; status: string; createdAt: Date }[];
}

interface VentureCore {
  id: string; name: string; status: string; opportunityId: string | null; businessModelText: string | null; targetCustomer: string | null;
  monthlyRevenueUsd: number | null;
}

async function loadVenture(tx: Queryable, ctx: AuthContext, ventureId: string): Promise<VentureCore> {
  const v = await one<VentureCore>(
    tx,
    `select id, name, status, opportunity_id as "opportunityId", business_model as "businessModelText", target_customer as "targetCustomer",
            monthly_revenue_usd::float8 as "monthlyRevenueUsd"
       from public.ventures where id = $1 and organization_id = $2`,
    [ventureId, ctx.orgId],
  );
  if (!v) throw notFound("Venture");
  return v;
}

interface PlanRow { id: string; businessModel: string | null; customer: Partial<CustomerProfile>; strategy: Partial<GtmStrategy>; funnel: Funnel | null; kpis: Kpi[]; updatedAt: Date; source: string }

async function loadPlan(tx: Queryable, ctx: AuthContext, ventureId: string) {
  return one<PlanRow>(
    tx,
    `select id, business_model as "businessModel", customer, strategy, funnel, kpis, updated_at as "updatedAt", source
       from public.gtm_plans where venture_id = $1 and organization_id = $2`,
    [ventureId, ctx.orgId],
  );
}

async function evaluationModel(tx: Queryable, ctx: AuthContext, opportunityId: string | null): Promise<BusinessModel | null> {
  if (!opportunityId) return null;
  const r = await one<{ m: string }>(tx, `select business_model as m from public.opportunity_evaluations where opportunity_id = $1 and organization_id = $2 order by version desc limit 1`, [opportunityId, ctx.orgId]);
  return r && isBusinessModel(r.m) ? r.m : null;
}

const asProfile = (c: Partial<CustomerProfile> | null | undefined): CustomerProfile => ({ ...EMPTY_PROFILE, ...(c ?? {}) });
const asStrategy = (s: Partial<GtmStrategy> | null | undefined): GtmStrategy => ({ ...EMPTY_STRATEGY, ...(s ?? {}), sections: { ...(s?.sections ?? {}) } });

const GROWTH_COLUMNS = `
  g.id, g.title, g.hypothesis, g.target_segment as "targetSegment", g.channel, g.design, g.budget_usd_min::float8 as "budgetUsdMin",
  g.budget_usd_max::float8 as "budgetUsdMax", g.expected_outcome as "expectedOutcome", g.success_metrics as "successMetrics",
  g.failure_criteria as "failureCriteria", g.measurement_days as "measurementDays", g.next_decision as "nextDecision", g.impact,
  g.needs_external_execution as "needsExternalExecution", g.needs_spending as "needsSpending", g.status, g.approval_id as "approvalId",
  a.status as "approvalStatus", g.outcome, g.results, coalesce(ru.full_name, ru.email) as "resultsRecordedByName",
  g.results_recorded_at as "resultsRecordedAt", g.source, g.created_at as "createdAt"`;

function unitEconomics(primary: RevenueModelRow | null) {
  if (!primary) return null;
  const base = primary.analysis.scenarios.find((s) => s.scenario === "base")!;
  const arpa = base.metrics.find((m) => m.key === "arpa")?.value ?? null;
  const perCustomer = base.metrics.find((m) => m.key === "revenuePerCustomer")?.value ?? null;
  const lifetime = base.metrics.find((m) => m.key === "lifetime")?.value ?? null;
  const gm = base.metrics.find((m) => m.key === "grossMargin")?.value ?? null;
  const ltv = base.metrics.find((m) => m.key === "ltv")?.value ?? null;
  // One-time: model the sale as one "month" of revenue.
  const revenue = arpa ?? perCustomer;
  const retention = arpa != null ? (lifetime != null ? Math.max(1, Math.round(lifetime)) : primary.analysis.horizonMonths) : 1;
  return { revenue, retention, gm, ltv };
}

function commissionFor(c: Compensation | null, econ: ReturnType<typeof unitEconomics>): CommissionResult | null {
  if (!c || !econ || econ.revenue == null) return null;
  return calculateCommission(c, { revenuePerCustomerPerMonthUsd: econ.revenue, retentionMonths: econ.retention, customers: 1, grossMarginPct: econ.gm });
}

async function build(tx: Queryable, ctx: AuthContext, ventureId: string): Promise<VentureGtm> {
  const v = await loadVenture(tx, ctx, ventureId);
  const plan = await loadPlan(tx, ctx, ventureId);
  const evalModel = await evaluationModel(tx, ctx, v.opportunityId);
  const businessModel = plan?.businessModel && isBusinessModel(plan.businessModel) ? plan.businessModel : evalModel;
  const businessModelSource = plan?.businessModel ? "plan" : evalModel ? "evaluation" : null;

  const revenueRows = await tx.query<Omit<RevenueModelRow, "analysis">>(
    `select id, name, model_type as "modelType", horizon_months as "horizonMonths", inputs, is_primary as "isPrimary", notes, updated_at as "updatedAt"
       from public.revenue_models where venture_id = $1 and organization_id = $2 order by is_primary desc, updated_at desc`,
    [ventureId, ctx.orgId],
  );
  const revenueModels: RevenueModelRow[] = revenueRows.map((r) => ({
    ...r, analysis: analyzeRevenueModel({ modelType: r.modelType, horizonMonths: r.horizonMonths, scenarios: { base: r.inputs?.base ?? {}, conservative: r.inputs?.conservative, optimistic: r.inputs?.optimistic } }),
  }));
  const primary = revenueModels.find((r) => r.isPrimary) ?? revenueModels[0] ?? null;
  const econ = unitEconomics(primary);

  const channelRows = await tx.query<Omit<ChannelRow, "result" | "commission">>(
    `select c.id, c.channel, c.scores, c.rationale, c.estimated_cac_usd::float8 as "estimatedCacUsd", c.compensation, c.status,
            c.approval_id as "approvalId", a.status as "approvalStatus", c.source
       from public.channel_assessments c left join public.approvals a on a.id = c.approval_id
      where c.venture_id = $1 and c.organization_id = $2`,
    [ventureId, ctx.orgId],
  );
  const channels: ChannelRow[] = channelRows
    .map((c) => {
      const commission = commissionFor(c.compensation, econ);
      return {
        ...c, commission,
        result: scoreChannel({ channel: c.channel, scores: c.scores, estimatedCacUsd: c.estimatedCacUsd }, businessModel, {
          grossProfitPerCustomerUsd: econ?.ltv ?? null, commissionPerCustomerUsd: commission?.payoutPerCustomerUsd ?? null,
        }),
      };
    })
    .sort((a, b) => (b.result.score ?? -1) - (a.result.score ?? -1));
  const assessed = new Set(channels.map((c) => c.channel));

  const partnerRows = await tx.query<Omit<PartnerRow, "commission" | "proposal">>(
    `select p.id, p.name, p.partner_type as "partnerType", p.channel, p.website, p.audience_notes as "audienceNotes",
            p.proposed_compensation as compensation, p.status, p.approval_id as "approvalId", a.status as "approvalStatus", p.notes
       from public.distribution_partners p left join public.approvals a on a.id = p.approval_id
      where p.venture_id = $1 and p.organization_id = $2 order by p.created_at`,
    [ventureId, ctx.orgId],
  );
  const partners: PartnerRow[] = partnerRows.map((p) => {
    const commission = commissionFor(p.compensation, econ);
    return { ...p, commission, proposal: p.compensation ? draftCommissionProposal({ partnerName: p.name, ventureName: v.name, compensation: p.compensation, result: commission }) : null };
  });

  const growthRows = await tx.query<Omit<GrowthRow, "priority" | "approval">>(
    `select ${GROWTH_COLUMNS}
       from public.growth_experiments g
       left join public.approvals a on a.id = g.approval_id
       left join public.users ru on ru.id = g.results_recorded_by
      where g.venture_id = $1 and g.organization_id = $2
      order by case g.status when 'running' then 0 when 'approved' then 1 when 'planned' then 2 when 'completed' then 3 else 4 end, g.created_at`,
    [ventureId, ctx.orgId],
  );
  const growth: GrowthRow[] = growthRows.map((g) => ({ ...g, priority: prioritizeExperiment(g), approval: growthApprovalRequirement(g) }));

  const customer = asProfile(plan?.customer);
  const strategy = asStrategy(plan?.strategy);
  const funnel = plan?.funnel ?? defaultFunnel(businessModel);
  const kpis = plan?.kpis?.length ? plan.kpis : defaultKpis(businessModel);
  const ranked = channels.filter((c) => c.result.score != null).map((c) => c.channel);
  const segment = customer.segments[0]?.name ?? customer.icp?.description ?? v.targetCustomer ?? null;

  const lastRuns = await tx.query<{ id: string; agentKey: string; status: string; createdAt: Date }>(
    `select distinct on (ag.key) r.id, ag.key as "agentKey", r.status, r.created_at as "createdAt"
       from public.agent_runs r join public.agents ag on ag.id = r.agent_id
      where r.venture_id = $1 and r.organization_id = $2 and r.output->>'kind' = 'rule_based_gtm'
      order by ag.key, r.created_at desc`,
    [ventureId, ctx.orgId],
  );

  return {
    venture: { id: v.id, name: v.name, status: v.status, opportunityId: v.opportunityId, businessModelText: v.businessModelText, targetCustomer: v.targetCustomer },
    businessModel, businessModelSource, planId: plan?.id ?? null, planUpdatedAt: plan?.updatedAt ?? null,
    customer, customerReview: reviewCustomerProfile(customer, businessModel),
    strategy, strategyReview: validateGtmStrategy(strategy, businessModel, { assessedChannels: [...assessed] }),
    funnel, funnelRequirements: funnelRequirements(funnel), kpis,
    channels,
    unassessedSuggestions: suggestedChannels(businessModel, 6).filter((c) => !assessed.has(c)).map((c) => ({ channel: c, label: channelLabel(c), ...channelFit(c, businessModel) })),
    partners, revenueModels, primary,
    growth,
    growthSuggestions: planGrowthExperiments({ businessModel, rankedChannels: ranked, segment, activeChannels: growth.filter((g) => g.status !== "cancelled" && g.channel).map((g) => g.channel!) }),
    profile: ventureGrowthProfile(toGrowthInput(v, primary, channels, partners, growth, customer)),
    lastRuns,
  };
}

function toGrowthInput(v: VentureCore, primary: RevenueModelRow | null, channels: ChannelRow[], partners: { status: string }[], growth: { status: string; outcome: string | null }[], customer: CustomerProfile): VentureGrowthInput {
  return {
    ventureId: v.id, name: v.name, status: v.status, revenue: primary?.analysis ?? null,
    channels: channels.map((c) => ({ ...c.result, status: c.status })),
    partnerStatuses: partners.map((p) => p.status),
    growthExperiments: growth.map((g) => ({ status: g.status, outcome: g.outcome })),
    customerResearchBackedShare: summarizeBasis(allFindings(customer)).researchBackedShare,
    reportedMonthlyRevenueUsd: v.monthlyRevenueUsd,
  };
}

export async function getVentureGtm(ctx: AuthContext, ventureId: string): Promise<VentureGtm> {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  return asUser(ctx, (tx) => build(tx, ctx, ventureId));
}

// ---------------------------------------------------------------------------
// GTM plan
// ---------------------------------------------------------------------------
const planUpdateSchema = z.object({
  businessModel: z.union([z.enum(["micro_saas", "b2b_saas", "workflow_automation", "vertical_software", "ai_enabled_service", "service_business", "marketplace", "other"]), z.literal(""), z.null()]).optional(),
  customer: customerProfileSchema.optional(),
  strategy: strategySchema.optional(),
  funnel: funnelSchema.optional(),
  kpis: kpisSchema.optional(),
});

async function upsertPlan(tx: Queryable, ctx: AuthContext, ventureId: string, patch: { businessModel?: string | null; customer?: unknown; strategy?: unknown; funnel?: unknown; kpis?: unknown }, source: "human" | "rule_based") {
  const existing = await loadPlan(tx, ctx, ventureId);
  if (!existing) {
    const row = await one<{ id: string }>(
      tx,
      `insert into public.gtm_plans (organization_id, venture_id, business_model, customer, strategy, funnel, kpis, source, updated_by)
       values ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9) returning id`,
      [ctx.orgId, ventureId, patch.businessModel ?? null, JSON.stringify(patch.customer ?? {}), JSON.stringify(patch.strategy ?? {}),
        patch.funnel === undefined ? null : JSON.stringify(patch.funnel), JSON.stringify(patch.kpis ?? []), source, ctx.userId],
    );
    return row!.id;
  }
  await tx.query(
    `update public.gtm_plans set
        business_model = case when $3 then $4 else business_model end,
        customer = coalesce($5::jsonb, customer), strategy = coalesce($6::jsonb, strategy),
        funnel = coalesce($7::jsonb, funnel), kpis = coalesce($8::jsonb, kpis), updated_by = $9
      where id = $1 and organization_id = $2`,
    [existing.id, ctx.orgId, patch.businessModel !== undefined, patch.businessModel ?? null,
      patch.customer === undefined ? null : JSON.stringify(patch.customer), patch.strategy === undefined ? null : JSON.stringify(patch.strategy),
      patch.funnel === undefined ? null : JSON.stringify(patch.funnel), patch.kpis === undefined ? null : JSON.stringify(patch.kpis), ctx.userId],
  );
  return existing.id;
}

/** Saves any subset of the GTM plan (customer profile, strategy, funnel, KPIs, business model). */
export async function saveGtmPlan(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(planUpdateSchema, input);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const id = await upsertPlan(tx, ctx, ventureId, { ...d, businessModel: d.businessModel === undefined ? undefined : d.businessModel || null }, "human");
    const parts = (["businessModel", "customer", "strategy", "funnel", "kpis"] as const).filter((k) => d[k] !== undefined);
    await audit(tx, ctx, { action: "gtm_plan.updated", entityType: "venture", entityId: ventureId, summary: `Updated GTM plan for "${v.name}" (${parts.join(", ")})`, metadata: { planId: id, parts } });
    return { id };
  });
}

// ---------------------------------------------------------------------------
// Channels
// ---------------------------------------------------------------------------
export async function saveChannelAssessment(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(channelAssessmentSchema, input);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const existing = await one<{ id: string; status: string }>(tx, `select id, status from public.channel_assessments where venture_id = $1 and channel = $2 and organization_id = $3`, [ventureId, d.channel, ctx.orgId]);
    // Re-scoring an activated channel keeps its status; it never silently deactivates it.
    const status = existing && ["approved", "active"].includes(existing.status) ? existing.status : d.status;
    const values = [JSON.stringify(d.scores), d.rationale, d.estimatedCacUsd, d.compensation ? JSON.stringify(d.compensation) : null, status, ctx.userId];
    const row = existing
      ? await one<{ id: string }>(tx,
        `update public.channel_assessments set scores = $3::jsonb, rationale = $4, estimated_cac_usd = $5, compensation = $6::jsonb, status = $7, source = 'human', updated_by = $8
          where id = $1 and organization_id = $2 returning id`,
        [existing.id, ctx.orgId, ...values])
      : await one<{ id: string }>(tx,
        `insert into public.channel_assessments (organization_id, venture_id, channel, scores, rationale, estimated_cac_usd, compensation, status, source, updated_by)
         values ($1, $2, $3, $4::jsonb, $5, $6, $7::jsonb, $8, 'human', $9) returning id`,
        [ctx.orgId, ventureId, d.channel, ...values]);
    await audit(tx, ctx, { action: `channel.${existing ? "assessed" : "added"}`, entityType: "channel_assessment", entityId: row!.id, summary: `${existing ? "Updated" : "Added"} ${channelLabel(d.channel)} assessment for "${v.name}"` });
    return { id: row!.id };
  });
}

export const CHANNEL_TRANSITIONS: Record<string, string[]> = {
  idea: ["assessing", "shortlisted", "rejected"],
  assessing: ["idea", "shortlisted", "rejected"],
  shortlisted: ["assessing", "approved", "rejected"],
  approved: ["active", "paused", "rejected"],
  active: ["paused", "rejected"],
  paused: ["active", "rejected", "shortlisted"],
  rejected: ["idea", "assessing"],
};

export async function updateChannelStatus(ctx: AuthContext, assessmentId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, assessmentId);
  const d = parse(channelStatusSchema, input);
  return asUser(ctx, async (tx) => {
    const c = await one<{ status: string; channel: Channel; approvalId: string | null }>(tx, `select status, channel, approval_id as "approvalId" from public.channel_assessments where id = $1 and organization_id = $2`, [assessmentId, ctx.orgId]);
    if (!c) throw notFound("Channel assessment");
    if (d.status !== c.status && !CHANNEL_TRANSITIONS[c.status]?.includes(d.status)) throw validationError(`A channel cannot move from ${c.status} to ${d.status}.`);
    const approvalId = d.approvalId === undefined ? c.approvalId : d.approvalId;
    // Reactivating a paused channel needs the same approval check as activating it.
    await tx.query(`update public.channel_assessments set status = $3, approval_id = $4, updated_by = $5 where id = $1 and organization_id = $2`, [assessmentId, ctx.orgId, d.status, approvalId, ctx.userId]);
    await audit(tx, ctx, { action: `channel.${d.status}`, entityType: "channel_assessment", entityId: assessmentId, summary: `${channelLabel(c.channel)}: ${c.status} → ${d.status}`, changes: { status: { from: c.status, to: d.status } } });
  });
}

// ---------------------------------------------------------------------------
// Partners
// ---------------------------------------------------------------------------
export async function createPartner(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(partnerSchema, input);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const row = await one<{ id: string }>(
      tx,
      `insert into public.distribution_partners (organization_id, venture_id, name, partner_type, channel, website, audience_notes, proposed_compensation, status, notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11) returning id`,
      [ctx.orgId, ventureId, d.name, d.partnerType, d.channel, d.website, d.audienceNotes, d.compensation ? JSON.stringify(d.compensation) : null,
        d.compensation ? "proposal_drafted" : "identified", d.notes, ctx.userId],
    );
    await audit(tx, ctx, { action: "partner.added", entityType: "distribution_partner", entityId: row!.id, summary: `Added candidate partner "${d.name}" for "${v.name}" (not contacted)` });
    return { id: row!.id };
  });
}

export const PARTNER_TRANSITIONS: Record<string, string[]> = {
  identified: ["researching", "proposal_drafted", "declined", "inactive"],
  researching: ["identified", "proposal_drafted", "declined", "inactive"],
  proposal_drafted: ["researching", "approved_to_contact", "declined", "inactive"],
  approved_to_contact: ["in_discussion", "declined", "inactive"],
  in_discussion: ["agreement_signed_externally", "declined", "inactive"],
  agreement_signed_externally: ["inactive"],
  declined: ["identified"],
  inactive: ["identified"],
};

export async function updatePartnerStatus(ctx: AuthContext, partnerId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, partnerId);
  const d = parse(partnerStatusSchema, input);
  return asUser(ctx, async (tx) => {
    const p = await one<{ status: string; name: string; approvalId: string | null }>(tx, `select status, name, approval_id as "approvalId" from public.distribution_partners where id = $1 and organization_id = $2`, [partnerId, ctx.orgId]);
    if (!p) throw notFound("Partner");
    if (d.status !== p.status && !PARTNER_TRANSITIONS[p.status]?.includes(d.status)) throw validationError(`A partner cannot move from ${p.status} to ${d.status}.`);
    const approvalId = d.approvalId === undefined ? p.approvalId : d.approvalId;
    await tx.query(`update public.distribution_partners set status = $3, approval_id = $4 where id = $1 and organization_id = $2`, [partnerId, ctx.orgId, d.status, approvalId]);
    await audit(tx, ctx, { action: `partner.${d.status}`, entityType: "distribution_partner", entityId: partnerId, summary: `Partner "${p.name}": ${p.status} → ${d.status}`, changes: { status: { from: p.status, to: d.status } } });
  });
}

// ---------------------------------------------------------------------------
// Revenue models
// ---------------------------------------------------------------------------
export async function saveRevenueModel(ctx: AuthContext, ventureId: string, input: unknown, modelId?: string): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  if (modelId) parse(uuid, modelId);
  const d = parse(revenueModelSaveSchema, input);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const count = await one<{ n: number }>(tx, `select count(*)::int as n from public.revenue_models where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    const isPrimary = d.isPrimary || (count?.n ?? 0) === 0 || false;
    if (isPrimary) await tx.query(`update public.revenue_models set is_primary = false where venture_id = $1 and organization_id = $2 and is_primary and id is distinct from $3`, [ventureId, ctx.orgId, modelId ?? null]);
    const inputs = JSON.stringify(d.scenarios);
    const row = modelId
      ? await one<{ id: string }>(tx,
        `update public.revenue_models set name = $3, model_type = $4, horizon_months = $5, inputs = $6::jsonb, is_primary = $7 or is_primary, notes = $8, updated_by = $9
          where id = $1 and organization_id = $2 and venture_id = $10 returning id`,
        [modelId, ctx.orgId, d.name, d.modelType, d.horizonMonths, inputs, isPrimary, d.notes, ctx.userId, ventureId])
      : await one<{ id: string }>(tx,
        `insert into public.revenue_models (organization_id, venture_id, name, model_type, horizon_months, inputs, is_primary, notes, updated_by)
         values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) returning id`,
        [ctx.orgId, ventureId, d.name, d.modelType, d.horizonMonths, inputs, isPrimary, d.notes, ctx.userId]);
    if (!row) throw notFound("Revenue model");
    const missing = analyzeRevenueModel(d).missingInputs.length;
    await audit(tx, ctx, {
      action: `revenue_model.${modelId ? "updated" : "created"}`, entityType: "revenue_model", entityId: row.id,
      summary: `${modelId ? "Updated" : "Created"} revenue model "${d.name}" for "${v.name}"${missing ? ` (${missing} input(s) missing)` : ""}`,
    });
    return { id: row.id };
  });
}

// ---------------------------------------------------------------------------
// Growth experiments
// ---------------------------------------------------------------------------
async function insertGrowth(tx: Queryable, ctx: AuthContext, ventureId: string, d: GrowthExperimentInput, source: "human" | "rule_based", runId: string | null) {
  return one<{ id: string }>(
    tx,
    `insert into public.growth_experiments (organization_id, venture_id, title, hypothesis, target_segment, channel, design, budget_usd_min, budget_usd_max,
            expected_outcome, success_metrics, failure_criteria, measurement_days, next_decision, impact, needs_external_execution, needs_spending,
            status, source, agent_run_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15,$16,$17,'planned',$18,$19,$20) returning id`,
    [ctx.orgId, ventureId, d.title, d.hypothesis, d.targetSegment, d.channel, d.design, d.budgetUsdMin, d.budgetUsdMax, d.expectedOutcome,
      JSON.stringify(d.successMetrics), d.failureCriteria, d.measurementDays, d.nextDecision, d.impact, d.needsExternalExecution, d.needsSpending,
      source, runId, ctx.userId],
  );
}

export async function createGrowthExperiment(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(growthExperimentSchema, input);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const row = await insertGrowth(tx, ctx, ventureId, d, "human", null);
    await audit(tx, ctx, { action: "growth_experiment.planned", entityType: "growth_experiment", entityId: row!.id, summary: `Planned growth experiment "${d.title}" for "${v.name}"` });
    return { id: row!.id };
  });
}

export async function updateGrowthExperiment(ctx: AuthContext, experimentId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, experimentId);
  const d = parse(growthUpdateSchema, input);
  return asUser(ctx, async (tx) => {
    const x = await one<{ status: GrowthStatus; title: string; approvalId: string | null }>(tx, `select status, title, approval_id as "approvalId" from public.growth_experiments where id = $1 and organization_id = $2`, [experimentId, ctx.orgId]);
    if (!x) throw notFound("Growth experiment");
    if (d.status !== x.status && !GROWTH_TRANSITIONS[x.status].includes(d.status)) throw validationError(`An experiment cannot move from ${x.status} to ${d.status}.`);
    if (d.status === "completed" && (!d.outcome || !d.results)) {
      throw validationError("Record the outcome and what actually happened to complete an experiment.", {
        ...(d.outcome ? {} : { outcome: ["Required"] }), ...(d.results ? {} : { results: ["Required"] }),
      });
    }
    if (d.results && !["running", "completed"].includes(d.status)) throw validationError("Results can only be recorded once the experiment is running.");
    const approvalId = d.approvalId === undefined ? x.approvalId : d.approvalId;
    if (approvalId && !(await one(tx, `select 1 from public.approvals where id = $1 and organization_id = $2`, [approvalId, ctx.orgId]))) throw notFound("Approval");
    const recording = d.results != null || d.outcome != null;
    await tx.query(
      `update public.growth_experiments set status = $3, approval_id = $4,
              outcome = case when $3 = 'completed' then $5 else null end,
              results = coalesce($6, results),
              results_recorded_by = case when $7 then $8::uuid else results_recorded_by end,
              results_recorded_at = case when $7 then now() else results_recorded_at end,
              started_at = case when $3 = 'running' and started_at is null then now() else started_at end,
              completed_at = case when $3 = 'completed' then now() else completed_at end
        where id = $1 and organization_id = $2`,
      [experimentId, ctx.orgId, d.status, approvalId, d.outcome ?? null, d.results ?? null, recording, ctx.userId],
    );
    await audit(tx, ctx, {
      action: `growth_experiment.${d.status === x.status ? "updated" : d.status}`, entityType: "growth_experiment", entityId: experimentId,
      summary: `Growth experiment "${x.title}": ${x.status} → ${d.status}${d.outcome ? ` (${d.outcome})` : ""}`,
      changes: d.status !== x.status ? { status: { from: x.status, to: d.status } } : null,
    });
  });
}

// ---------------------------------------------------------------------------
// Approval requests (channel activation, partner contact, growth execution)
// ---------------------------------------------------------------------------
export type GtmApprovalKind = "channel" | "partner" | "partner_agreement" | "growth";

export async function requestGtmApproval(ctx: AuthContext, kind: GtmApprovalKind, id: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, id);
  if (!["channel", "partner", "partner_agreement", "growth"].includes(kind)) throw validationError("Unknown approval kind.");
  return asUser(ctx, async (tx) => {
    let ventureId: string;
    let type: string;
    let title: string;
    let action: string;
    let rationale: string | null = null;
    let amount: number | null = null;
    let table: string;
    let currentApproval: string | null;
    if (kind === "channel") {
      const c = await one<{ ventureId: string; channel: Channel; status: string; approvalId: string | null; cac: number | null; compensation: Compensation | null }>(tx,
        `select venture_id as "ventureId", channel, status, approval_id as "approvalId", estimated_cac_usd::float8 as cac, compensation from public.channel_assessments where id = $1 and organization_id = $2`, [id, ctx.orgId]);
      if (!c) throw notFound("Channel assessment");
      if (c.status !== "shortlisted") throw validationError("Shortlist a channel before requesting approval to activate it.");
      ventureId = c.ventureId; table = "channel_assessments"; currentApproval = c.approvalId;
      const paid = channelMeta(c.channel).typicallyPaid || (c.cac ?? 0) > 0;
      type = paid ? "budget_allocation" : c.compensation ? "contract_commitment" : "other";
      title = `Activate channel: ${channelLabel(c.channel)}`;
      action = `Start acquiring customers through ${channelLabel(c.channel)}.${c.compensation ? " Includes a proposed performance-based compensation structure (see the GTM workspace)." : ""}${paid ? " This channel usually requires spending; set the budget in the decision." : ""}`;
    } else if (kind === "partner" || kind === "partner_agreement") {
      const p = await one<{ ventureId: string; name: string; status: string; approvalId: string | null; compensation: Compensation | null }>(tx,
        `select venture_id as "ventureId", name, status, approval_id as "approvalId", proposed_compensation as compensation from public.distribution_partners where id = $1 and organization_id = $2`, [id, ctx.orgId]);
      if (!p) throw notFound("Partner");
      ventureId = p.ventureId; table = "distribution_partners"; currentApproval = p.approvalId;
      if (kind === "partner") {
        if (!["identified", "researching", "proposal_drafted"].includes(p.status)) throw validationError("This partner is already past the contact stage.");
        // Contact only: the agreement itself needs a separate contract_commitment approval.
        type = "other";
        title = `Contact partner: ${p.name}`;
        action = `Contact ${p.name} about a distribution partnership${p.compensation ? " and share the drafted terms" : ""}. No agreement is made by contacting them.`;
      } else {
        if (p.status !== "in_discussion") throw validationError("Only partners in discussion can have an agreement approved.");
        type = "contract_commitment";
        title = `Partner agreement: ${p.name}`;
        action = `Sign a partnership agreement with ${p.name}. The contract is signed outside VentureOS by an authorised person.`;
        currentApproval = null; // a separate, stronger approval
      }
    } else {
      const g = await one<{ ventureId: string; title: string; hypothesis: string; status: string; approvalId: string | null; needsSpending: boolean; needsExternalExecution: boolean; max: number; channel: Channel | null }>(tx,
        `select venture_id as "ventureId", title, hypothesis, status, approval_id as "approvalId", needs_spending as "needsSpending",
                needs_external_execution as "needsExternalExecution", budget_usd_max::float8 as max, channel
           from public.growth_experiments where id = $1 and organization_id = $2`, [id, ctx.orgId]);
      if (!g) throw notFound("Growth experiment");
      const req = growthApprovalRequirement({ needsExternalExecution: g.needsExternalExecution, needsSpending: g.needsSpending, budgetUsdMax: g.max, channel: g.channel });
      if (!req.required) throw validationError("This experiment needs no approval: it is internal and spends nothing.");
      if (g.status !== "planned") throw validationError("Only planned experiments can be submitted for approval.");
      ventureId = g.ventureId; table = "growth_experiments"; currentApproval = g.approvalId;
      type = req.acceptedTypes.includes("contract_commitment") && g.channel && ["affiliate", "creator_partnerships", "influencer_partnerships", "strategic_partnerships", "agencies_resellers", "sales_reps"].includes(g.channel) && !g.needsSpending
        ? "contract_commitment" : g.needsSpending ? "external_spending" : "other";
      title = `Run growth experiment: ${g.title}`;
      action = `Run the growth experiment "${g.title}", which ${req.reasons.join(" and ")}.`;
      rationale = `Hypothesis: ${g.hypothesis}`;
      amount = g.needsSpending ? g.max : null;
    }
    if (currentApproval) {
      const open = await one(tx, `select 1 from public.approvals where id = $1 and status in ('pending', 'changes_requested', 'approved')`, [currentApproval]);
      if (open) throw validationError("An approval request is already open for this item.");
    }
    const a = await one<{ id: string }>(
      tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, estimated_financial_impact_usd, venture_id, requested_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [ctx.orgId, type, title.slice(0, 200), action.slice(0, 10000), rationale, amount != null && amount >= 500 ? "high" : amount ? "medium" : type === "contract_commitment" ? "medium" : "low", amount, ventureId, ctx.userId],
    );
    await tx.query(`insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`,
      [ctx.orgId, a!.id, `Requested from the GTM workspace (${kind}).`, ctx.userId]);
    await tx.query(`update public.${table} set approval_id = $3 where id = $1 and organization_id = $2`, [id, ctx.orgId, a!.id]);
    await audit(tx, ctx, { action: "approval.requested", entityType: "approval", entityId: a!.id, summary: `Requested approval: ${title}`, metadata: { kind, itemId: id, ventureId } });
    return { approvalId: a!.id };
  });
}

// ---------------------------------------------------------------------------
// Rule-based GTM agent runs
// ---------------------------------------------------------------------------
export interface GtmRunResult {
  runId: string;
  agentKey: GtmAgentKey;
  summary: string;
  output: Record<string, unknown>;
}

async function runEvent(tx: Queryable, ctx: AuthContext, runId: string, level: "info" | "warn", message: string, data: Record<string, unknown> = {}) {
  await tx.query(`insert into public.agent_run_events (organization_id, run_id, level, message, data, created_at) values ($1,$2,$3,$4,$5::jsonb, clock_timestamp())`,
    [ctx.orgId, runId, level, message, JSON.stringify(data)]);
}

async function opportunityContext(tx: Queryable, ctx: AuthContext, opportunityId: string | null) {
  if (!opportunityId) return { opp: null, evidence: [], competitors: [] };
  const opp = await one<{ title: string; problemStatement: string | null; proposedSolution: string | null; targetCustomer: string | null; customerSegments: string | null }>(tx,
    `select title, problem_statement as "problemStatement", proposed_solution as "proposedSolution", target_customer as "targetCustomer", customer_segments as "customerSegments"
       from public.opportunities where id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
  const evidence = await tx.query<{ id: string; category: string; status: string; sourceUrl: string | null; title: string }>(
    `select id, category, evidence_status as status, source_url as "sourceUrl", title from public.opportunity_evidence where opportunity_id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
  const competitors = await tx.query<{ name: string; type: string; weaknesses: string | null; website: string | null }>(
    `select name, competitor_type as type, weaknesses, website from public.competitors where opportunity_id = $1 and organization_id = $2 order by created_at`, [opportunityId, ctx.orgId]);
  return { opp, evidence, competitors };
}

/**
 * Runs one GTM agent deterministically on a venture. It writes only into
 * empty slots (customer/strategy sections), as unscored 'idea' channel
 * assessments, or as 'planned' growth experiments — always for human review.
 */
export async function runGtmAgent(ctx: AuthContext, ventureId: string, agentKey: string, opts: { persist?: boolean } = {}): Promise<GtmRunResult> {
  authorize(ctx, "agent.run");
  parse(uuid, ventureId);
  if (!isGtmAgentKey(agentKey)) throw validationError("Unknown GTM agent.");
  const persist = opts.persist ?? true;
  if (persist) authorize(ctx, "research.write");
  const spec = gtmAgent(agentKey);
  return asUser(ctx, async (tx) => {
    const agent = await one<{ id: string; name: string }>(tx, `select id, name from public.agents where organization_id = $1 and key = $2`, [ctx.orgId, agentKey]);
    if (!agent) throw notFound(`${spec.name} (agent registry row)`);
    const state = await build(tx, ctx, ventureId);
    const run = await one<{ id: string }>(
      tx,
      `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, venture_id, input, started_at, metadata, created_by)
       values ($1,$2,'running','dry_run','manual',$3,$4::jsonb, clock_timestamp(), $5::jsonb, $6) returning id`,
      [ctx.orgId, agent.id, ventureId, JSON.stringify({ reasoner: "rule_based", persist, businessModel: state.businessModel }),
        JSON.stringify({ agentVersion: spec.version, execution: "rule_based", modelCalled: false, webResearch: false, externalActions: false }), ctx.userId],
    );
    const runId = run!.id;
    await runEvent(tx, ctx, runId, "info", `Rule-based ${spec.name} run started. No AI model is called, no web research is performed and nothing is sent outside VentureOS.`);
    if (!state.businessModel) await runEvent(tx, ctx, runId, "warn", "No business model chosen: generic playbook used. Set it in the GTM workspace.");

    let output: Record<string, unknown> = {};
    let summary = "";
    if (agentKey === "customer_intelligence") {
      const { opp, evidence, competitors } = await opportunityContext(tx, ctx, state.venture.opportunityId);
      const draft = draftCustomerProfile({
        businessModel: state.businessModel, targetCustomer: state.venture.targetCustomer ?? opp?.targetCustomer ?? null,
        customerSegments: opp?.customerSegments ?? null, problemStatement: opp?.problemStatement ?? null, evidence, competitors,
      });
      const { profile, filled } = mergeDraft(state.customer, draft);
      if (persist && filled.length) await upsertPlan(tx, ctx, ventureId, { customer: profile }, "rule_based");
      const review = reviewCustomerProfile(profile, state.businessModel);
      output = { filled: persist ? filled : [], wouldFill: filled, gaps: review.gaps, warnings: review.warnings, basis: review.basis, sourcesUsed: { evidence: evidence.length, competitors: competitors.length } };
      summary = filled.length ? `Drafted ${filled.length} empty customer section(s): ${filled.join(", ")}` : "No empty customer sections to draft";
    } else if (agentKey === "gtm_strategy") {
      const { opp } = await opportunityContext(tx, ctx, state.venture.opportunityId);
      const ranked = state.channels.filter((c) => c.result.score != null).map((c) => c.channel);
      const draft = draftGtmStrategy({ businessModel: state.businessModel, name: state.venture.name, problemStatement: opp?.problemStatement ?? null, proposedSolution: opp?.proposedSolution ?? null, customer: state.customer, rankedChannels: ranked });
      const { strategy, filled } = mergeStrategy(state.strategy, draft);
      const patch: Record<string, unknown> = {};
      if (filled.length) patch.strategy = strategy;
      if (!state.planId || !(await loadPlan(tx, ctx, ventureId))?.funnel) patch.funnel = state.funnel;
      if (persist && Object.keys(patch).length) await upsertPlan(tx, ctx, ventureId, { ...patch, kpis: state.kpis }, "rule_based");
      const review = validateGtmStrategy(strategy, state.businessModel, { assessedChannels: state.channels.map((c) => c.channel) });
      output = { filled: persist ? filled : [], wouldFill: filled, motion: review.playbook.motion, errors: review.errors, warnings: review.warnings };
      summary = filled.length ? `Drafted ${filled.length} empty strategy item(s)` : "No empty strategy sections to draft";
    } else if (agentKey === "gtm_research") {
      const added: Channel[] = [];
      for (const s of state.unassessedSuggestions.slice(0, 5)) {
        if (persist) {
          await tx.query(
            `insert into public.channel_assessments (organization_id, venture_id, channel, scores, status, source, updated_by, rationale)
             values ($1,$2,$3,'{}'::jsonb,'idea','rule_based',$4,$5) on conflict (venture_id, channel) do nothing`,
            [ctx.orgId, ventureId, s.channel, ctx.userId, `Suggested by business-model fit (${s.fit}). Not scored: assess with real data before shortlisting.${s.note ? ` ${s.note}` : ""}`],
          );
        }
        added.push(s.channel);
      }
      output = { suggested: added, fit: state.unassessedSuggestions, ranked: rankChannels(state.channels.map((c) => ({ channel: c.channel, scores: c.scores })), state.businessModel).map((r) => ({ channel: r.channel, score: r.score })) };
      summary = added.length ? `Suggested ${added.length} channel(s) to assess: ${added.map(channelLabel).join(", ")}` : "All suggested channels already have assessments";
    } else if (agentKey === "financial_analysis") {
      output = {
        models: state.revenueModels.map((m) => ({
          id: m.id, name: m.name, modelType: m.modelType, missingInputs: m.analysis.missingInputs,
          ltvToCac: baseMetric(m.analysis, "ltvToCac"), payback: baseMetric(m.analysis, "payback"), breakEvenMonth: baseMetric(m.analysis, "breakEvenMonth"),
          warnings: m.analysis.scenarios.find((s) => s.scenario === "base")?.warnings ?? [],
        })),
        label: "Projections from entered inputs; nothing was filled in or estimated.",
      };
      summary = state.revenueModels.length
        ? `Reviewed ${state.revenueModels.length} revenue model(s); ${state.revenueModels.reduce((s, m) => s + m.analysis.missingInputs.length, 0)} input(s) still missing`
        : "No revenue model yet: create one and enter its inputs";
    } else {
      const created: string[] = [];
      for (const g of state.growthSuggestions) {
        if (persist) {
          await insertGrowth(tx, ctx, ventureId, g, "rule_based", runId);
          created.push(g.title);
        }
      }
      output = { proposals: state.growthSuggestions.map((g) => ({ title: g.title, channel: g.channel, priority: g.priority.score, approval: growthApprovalRequirement(g) })), created };
      summary = state.growthSuggestions.length ? `Proposed ${state.growthSuggestions.length} growth experiment(s)${persist ? " (saved as planned)" : ""}` : "Every suggested channel already has an open experiment";
    }

    await runEvent(tx, ctx, runId, "info", summary);
    for (const c of spec.capabilities.filter((c) => c.mode !== "rule_based")) await runEvent(tx, ctx, runId, "warn", `Not run: ${c.label} (${c.mode === "requires_model" ? "needs a model; paid AI budget is $0" : "needs an authorized research source"})`);
    const fullOutput = { kind: "rule_based_gtm", agentKey, disclaimer: GTM_RUN_DISCLAIMER, summary, ...output };
    await tx.query(
      `update public.agent_runs set status = 'succeeded', output = $2::jsonb, input_tokens = 0, output_tokens = 0, estimated_cost_usd = 0, completed_at = clock_timestamp() where id = $1`,
      [runId, JSON.stringify(fullOutput)],
    );
    await audit(tx, ctx, { action: "agent.run_executed", entityType: "agent_run", entityId: runId, summary: `Ran ${agent.name} (rule-based, no model) on "${state.venture.name}": ${summary}`, metadata: { ventureId, agentKey, cost: 0 } });
    return { runId, agentKey, summary, output: fullOutput };
  });
}

// ---------------------------------------------------------------------------
// Opportunity-level GTM draft (not persisted)
// ---------------------------------------------------------------------------
export async function draftOpportunityGtm(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, opportunityId);
  return asUser(ctx, async (tx) => {
    const { opp, evidence, competitors } = await opportunityContext(tx, ctx, opportunityId);
    if (!opp) throw notFound("Opportunity");
    const businessModel = await evaluationModel(tx, ctx, opportunityId);
    const customer = draftCustomerProfile({ businessModel, targetCustomer: opp.targetCustomer, customerSegments: opp.customerSegments, problemStatement: opp.problemStatement, evidence, competitors });
    const strategy = draftGtmStrategy({ businessModel, name: opp.title, problemStatement: opp.problemStatement, proposedSolution: opp.proposedSolution, customer, rankedChannels: [] });
    return {
      kind: "rule_based_gtm_draft", disclaimer: GTM_RUN_DISCLAIMER, businessModel,
      customer, customerReview: reviewCustomerProfile(customer, businessModel),
      strategy, strategyReview: validateGtmStrategy(strategy, businessModel),
      channels: suggestedChannels(businessModel, 6).map((c) => ({ channel: c, label: channelLabel(c), ...channelFit(c, businessModel) })),
      growth: planGrowthExperiments({ businessModel, rankedChannels: [], segment: customer.segments[0]?.name ?? opp.targetCustomer }),
      funnel: defaultFunnel(businessModel), kpis: defaultKpis(businessModel),
    };
  });
}

// ---------------------------------------------------------------------------
// Portfolio growth intelligence
// ---------------------------------------------------------------------------
export async function getPortfolioGrowth(ctx: AuthContext): Promise<VentureGrowthProfile[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const ventures = await tx.query<{ id: string }>(`select id from public.ventures where organization_id = $1 and status <> 'closed' order by name`, [ctx.orgId]);
    const inputs: VentureGrowthInput[] = [];
    for (const { id } of ventures) {
      const s = await build(tx, ctx, id);
      const v = await loadVenture(tx, ctx, id);
      inputs.push(toGrowthInput(v, s.primary, s.channels, s.partners, s.growth, s.customer));
    }
    return comparePortfolio(inputs);
  });
}

