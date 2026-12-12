import type { AuthContext } from "@/lib/auth/types";
import { UNDER_RESEARCH_STAGES, VENTURE_ACTIVE_STATUSES, VENTURE_DEVELOPMENT_STATUSES } from "@/lib/domain/constants";
import { asUser, authorize, monthStartUtc } from "./base";
import { getBudgetStatus, type BudgetStatus } from "./finance";

export interface Overview {
  opportunities: {
    total: number;
    underResearch: number;
    awaitingValidation: number;
    awaitingApproval: number;
    approved: number;
    rejected: number;
    archived: number;
    byStage: { stage: string; count: number }[];
  };
  ventures: {
    total: number;
    inDevelopment: number;
    active: number;
    byStatus: { status: string; count: number }[];
    /** Sum of reported monthly revenue; null when no venture has reported revenue. */
    reportedMonthlyRevenueUsd: number | null;
    revenueReportingCount: number;
    reportedMonthlyOperatingCostUsd: number | null;
  };
  evidence: { total: number; verified: number };
  approvals: { pending: number; highRiskPending: number };
  costs: { monthSpendUsd: number; aiSpendUsd: number; budget: BudgetStatus };
  agents: { registered: number; enabled: number; implemented: number; runsThisMonth: number; failedRunsThisMonth: number };
  recentOpportunities: { id: string; title: string; stage: string; updatedAt: Date }[];
  recentRuns: { id: string; agentName: string; status: string; mode: string; createdAt: Date }[];
  recentActivity: { id: string; summary: string; action: string; actorName: string | null; createdAt: Date }[];
  pendingApprovals: { id: string; title: string; approvalType: string; riskLevel: string; createdAt: Date }[];
}

/** Every metric is computed from stored records — nothing is estimated or invented. */
export async function getOverview(ctx: AuthContext): Promise<Overview> {
  authorize(ctx, "workspace.read");
  const since = monthStartUtc();
  return asUser(ctx, async (tx) => {
    const org = [ctx.orgId];
    const byStage = await tx.query<{ stage: string; count: number }>(`select stage, count(*)::int as count from public.opportunities where organization_id = $1 group by 1`, org);
    const count = (stages: string[]) => byStage.filter((s) => stages.includes(s.stage)).reduce((a, s) => a + s.count, 0);
    const byStatus = await tx.query<{ status: string; count: number }>(`select status, count(*)::int as count from public.ventures where organization_id = $1 group by 1`, org);
    const vcount = (st: string[]) => byStatus.filter((s) => st.includes(s.status)).reduce((a, s) => a + s.count, 0);
    const vfin = (await tx.query<{ rev: number | null; n: number; cost: number | null }>(
      `select sum(monthly_revenue_usd)::float8 as rev, count(monthly_revenue_usd)::int as n, sum(monthly_operating_cost_usd)::float8 as cost
         from public.ventures where organization_id = $1 and status <> 'closed'`, org))[0];
    const ev = (await tx.query<{ total: number; verified: number }>(
      `select count(*)::int as total, count(*) filter (where evidence_status = 'verified_fact')::int as verified from public.opportunity_evidence where organization_id = $1`, org))[0];
    const ap = (await tx.query<{ pending: number; high: number }>(
      `select count(*) filter (where status = 'pending')::int as pending, count(*) filter (where status = 'pending' and risk_level in ('high','critical'))::int as high
         from public.approvals where organization_id = $1`, org))[0];
    const spend = (await tx.query<{ total: number; ai: number }>(
      `select coalesce(sum(cost_usd), 0)::float8 as total, coalesce(sum(cost_usd) filter (where cost_category = 'ai_model'), 0)::float8 as ai
         from public.cost_events where organization_id = $1 and occurred_at >= $2`, [ctx.orgId, since]))[0];
    const ag = (await tx.query<{ registered: number; enabled: number; implemented: number }>(
      `select count(*)::int as registered, count(*) filter (where enabled)::int as enabled, count(*) filter (where implementation_status = 'implemented')::int as implemented
         from public.agents where organization_id = $1`, org))[0];
    const runs = (await tx.query<{ n: number; failed: number }>(
      `select count(*)::int as n, count(*) filter (where status = 'failed')::int as failed from public.agent_runs where organization_id = $1 and created_at >= $2`, [ctx.orgId, since]))[0];
    return {
      opportunities: {
        total: byStage.filter((s) => s.stage !== "archived").reduce((a, s) => a + s.count, 0),
        underResearch: count(UNDER_RESEARCH_STAGES),
        awaitingValidation: count(["opportunity_scored"]),
        awaitingApproval: count(["awaiting_approval"]),
        approved: count(["approved", "venture_creation"]),
        rejected: count(["rejected"]),
        archived: count(["archived"]),
        byStage,
      },
      ventures: {
        total: byStatus.reduce((a, s) => a + s.count, 0),
        inDevelopment: vcount(VENTURE_DEVELOPMENT_STATUSES),
        active: vcount(VENTURE_ACTIVE_STATUSES),
        byStatus,
        reportedMonthlyRevenueUsd: vfin.n > 0 ? vfin.rev : null,
        revenueReportingCount: vfin.n,
        reportedMonthlyOperatingCostUsd: vfin.cost,
      },
      evidence: ev,
      approvals: { pending: ap.pending, highRiskPending: ap.high },
      costs: { monthSpendUsd: spend.total, aiSpendUsd: spend.ai, budget: await getBudgetStatus(tx, ctx.orgId) },
      agents: { ...ag, runsThisMonth: runs.n, failedRunsThisMonth: runs.failed },
      recentOpportunities: await tx.query(
        `select id, title, stage, updated_at as "updatedAt" from public.opportunities where organization_id = $1 and stage <> 'archived' order by updated_at desc limit 6`, org),
      recentRuns: await tx.query(
        `select r.id, a.name as "agentName", r.status, r.mode, r.created_at as "createdAt" from public.agent_runs r join public.agents a on a.id = r.agent_id
          where r.organization_id = $1 order by r.created_at desc limit 6`, org),
      recentActivity: await tx.query(
        `select l.id, l.summary, l.action, coalesce(u.full_name, u.email) as "actorName", l.created_at as "createdAt"
           from public.audit_logs l left join public.users u on u.id = l.actor_id where l.organization_id = $1 order by l.created_at desc limit 8`, org),
      pendingApprovals: await tx.query(
        `select id, title, approval_type as "approvalType", risk_level as "riskLevel", created_at as "createdAt" from public.approvals
          where organization_id = $1 and status = 'pending'
          order by case risk_level when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end, created_at limit 5`, org),
    };
  });
}
