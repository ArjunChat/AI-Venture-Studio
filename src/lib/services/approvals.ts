import type { AuthContext } from "@/lib/auth/types";
import { forbidden, notFound, validationError } from "@/lib/errors";
import { APPROVAL_STATUSES, APPROVAL_TYPES, optionLabel, RESEARCH_STAGES, type ApprovalStatus } from "@/lib/domain/constants";
import { can } from "@/lib/auth/permissions";
import { approvalCommentSchema, approvalDecisionSchema, approvalRequestSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

export interface Approval {
  id: string;
  approvalType: string;
  title: string;
  proposedAction: string;
  rationale: string | null;
  status: ApprovalStatus;
  riskLevel: string;
  estimatedFinancialImpactUsd: number | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
  ventureId: string | null;
  ventureName: string | null;
  agentRunId: string | null;
  requestedBy: string | null;
  requestedByName: string | null;
  decidedByName: string | null;
  decidedAt: Date | null;
  decisionComment: string | null;
  dueAt: string | null;
  createdAt: Date;
  updatedAt: Date;
  evidenceCount: number;
}

export interface ApprovalHistoryEntry {
  id: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  comment: string | null;
  actorName: string | null;
  createdAt: Date;
}

const COLUMNS = `
  a.id, a.approval_type as "approvalType", a.title, a.proposed_action as "proposedAction", a.rationale, a.status,
  a.risk_level as "riskLevel", a.estimated_financial_impact_usd::float8 as "estimatedFinancialImpactUsd",
  a.opportunity_id as "opportunityId", o.title as "opportunityTitle", a.venture_id as "ventureId", v.name as "ventureName",
  a.agent_run_id as "agentRunId", a.requested_by as "requestedBy", coalesce(ru.full_name, ru.email) as "requestedByName",
  coalesce(du.full_name, du.email) as "decidedByName", a.decided_at as "decidedAt", a.decision_comment as "decisionComment",
  to_char(a.due_at, 'YYYY-MM-DD') as "dueAt", a.created_at as "createdAt", a.updated_at as "updatedAt",
  (select count(*)::int from public.approval_evidence ae where ae.approval_id = a.id) as "evidenceCount"`;
const FROM = `
  from public.approvals a
  left join public.opportunities o on o.id = a.opportunity_id
  left join public.ventures v on v.id = a.venture_id
  left join public.users ru on ru.id = a.requested_by
  left join public.users du on du.id = a.decided_by`;

export async function listApprovals(ctx: AuthContext, filter: { status?: string; opportunityId?: string; ventureId?: string } = {}) {
  authorize(ctx, "workspace.read");
  const params: unknown[] = [ctx.orgId];
  const where = ["a.organization_id = $1"];
  if (filter.status && APPROVAL_STATUSES.some((s) => s.value === filter.status)) {
    params.push(filter.status);
    where.push(`a.status = $${params.length}`);
  }
  if (filter.opportunityId) {
    parse(uuid, filter.opportunityId);
    params.push(filter.opportunityId);
    where.push(`a.opportunity_id = $${params.length}`);
  }
  if (filter.ventureId) {
    parse(uuid, filter.ventureId);
    params.push(filter.ventureId);
    where.push(`a.venture_id = $${params.length}`);
  }
  return asUser(ctx, (tx) =>
    tx.query<Approval>(
      `select ${COLUMNS} ${FROM} where ${where.join(" and ")}
        order by case a.status when 'pending' then 0 when 'changes_requested' then 1 else 2 end,
                 case a.risk_level when 'critical' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
                 a.created_at desc
        limit 300`,
      params,
    ),
  );
}

export async function getApproval(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const approval = await one<Approval>(tx, `select ${COLUMNS} ${FROM} where a.id = $1 and a.organization_id = $2`, [id, ctx.orgId]);
    if (!approval) throw notFound("Approval");
    const history = await tx.query<ApprovalHistoryEntry>(
      `select h.id, h.action, h.from_status as "fromStatus", h.to_status as "toStatus", h.comment,
              coalesce(u.full_name, u.email) as "actorName", h.created_at as "createdAt"
         from public.approval_history h left join public.users u on u.id = h.actor_id
        where h.approval_id = $1 order by h.created_at, h.id`,
      [id],
    );
    const evidence = await tx.query<{ id: string; title: string; evidenceStatus: string; sourceUrl: string | null; confidence: string }>(
      `select e.id, e.title, e.evidence_status as "evidenceStatus", e.source_url as "sourceUrl", e.confidence
         from public.approval_evidence ae join public.opportunity_evidence e on e.id = ae.evidence_id
        where ae.approval_id = $1 order by e.created_at`,
      [id],
    );
    return { approval, history, evidence };
  });
}

async function history(tx: Queryable, ctx: AuthContext, approvalId: string, action: string, from: string | null, to: string | null, comment: string | null) {
  await tx.query(
    `insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,$3,$4,$5,$6,$7)`,
    [ctx.orgId, approvalId, action, from, to, comment, ctx.userId],
  );
}

export async function requestApproval(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "approval.request");
  const d = parse(approvalRequestSchema, input);
  if (d.approvalType === "opportunity_approval" && !d.opportunityId) throw validationError("Select the opportunity to approve.", { opportunityId: ["Required for opportunity approvals"] });
  return asUser(ctx, async (tx) => {
    let opp: { title: string; stage: string } | null = null;
    if (d.opportunityId) {
      opp = await one(tx, `select title, stage from public.opportunities where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId]);
      if (!opp) throw notFound("Opportunity");
      if (opp.stage === "archived") throw validationError("Archived opportunities cannot be submitted for approval.");
    }
    if (d.ventureId) {
      const v = await one(tx, `select 1 from public.ventures where id = $1 and organization_id = $2`, [d.ventureId, ctx.orgId]);
      if (!v) throw notFound("Venture");
    }
    if (d.approvalType === "opportunity_approval") {
      const open = await one(tx, `select 1 from public.approvals where opportunity_id = $1 and approval_type = 'opportunity_approval' and status in ('pending', 'changes_requested')`, [d.opportunityId]);
      if (open) throw validationError("This opportunity already has an open approval request.");
    }
    if (d.evidenceIds.length) {
      const ok = await tx.query<{ id: string }>(`select id from public.opportunity_evidence where organization_id = $1 and id = any($2::uuid[])`, [ctx.orgId, d.evidenceIds]);
      if (ok.length !== new Set(d.evidenceIds).size) throw validationError("Some selected evidence could not be found.");
    }
    const row = await one<{ id: string }>(
      tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level,
         estimated_financial_impact_usd, opportunity_id, venture_id, requested_by, due_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::date) returning id`,
      [ctx.orgId, d.approvalType, d.title, d.proposedAction, d.rationale, d.riskLevel, d.estimatedFinancialImpactUsd, d.opportunityId, d.ventureId, ctx.userId, d.dueAt],
    );
    for (const evId of new Set(d.evidenceIds)) {
      await tx.query(`insert into public.approval_evidence (organization_id, approval_id, evidence_id) values ($1,$2,$3)`, [ctx.orgId, row!.id, evId]);
    }
    await history(tx, ctx, row!.id, "submitted", null, "pending", null);
    if (d.approvalType === "opportunity_approval" && opp && (RESEARCH_STAGES as string[]).concat("rejected").includes(opp.stage)) {
      await tx.query(`update public.opportunities set stage = 'awaiting_approval', stage_changed_at = now(), updated_by = $3 where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId, ctx.userId]);
      await audit(tx, ctx, { action: "opportunity.stage_changed", entityType: "opportunity", entityId: d.opportunityId, summary: `"${opp.title}" submitted for approval`, changes: { stage: { from: opp.stage, to: "awaiting_approval" } } });
    }
    await audit(tx, ctx, {
      action: "approval.requested", entityType: "approval", entityId: row!.id,
      summary: `Requested ${optionLabel(APPROVAL_TYPES, d.approvalType).toLowerCase()}: "${d.title}"`,
      metadata: { riskLevel: d.riskLevel, estimatedFinancialImpactUsd: d.estimatedFinancialImpactUsd },
    });
    return row!;
  });
}

async function selfApprovalAllowed(tx: Queryable, orgId: string) {
  const s = await one<{ value: unknown }>(tx, `select value from public.system_settings where organization_id = $1 and key = 'approvals.allow_self_approval'`, [orgId]);
  return s ? s.value !== false && s.value !== "false" : true;
}

/**
 * Records a human decision. Side effects (all in one transaction):
 *  - opportunity_approval approved  -> opportunity stage "approved"
 *  - opportunity_approval rejected  -> opportunity stage "rejected"
 *  - opportunity_approval changes   -> opportunity back to "opportunity_scored"
 *  - venture_creation approved      -> linked proposed venture becomes "approved"
 * No external action (payment, contract, filing) is ever executed.
 */
export async function decideApproval(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "approval.decide");
  parse(uuid, id);
  const d = parse(approvalDecisionSchema, input);
  await asUser(ctx, async (tx) => {
    const a = await one<Approval>(tx, `select ${COLUMNS} ${FROM} where a.id = $1 and a.organization_id = $2 for update of a`, [id, ctx.orgId]);
    if (!a) throw notFound("Approval");
    if (a.status !== "pending") throw validationError(`Only pending approvals can be decided (current status: ${a.status}).`);
    if (a.requestedBy === ctx.userId && !(await selfApprovalAllowed(tx, ctx.orgId))) {
      throw forbidden("Self-approval is disabled for this organization. Another admin must decide.");
    }
    await tx.query(
      `update public.approvals set status = $3, decided_by = $4, decided_at = now(), decision_comment = $5 where id = $1 and organization_id = $2`,
      [id, ctx.orgId, d.decision, ctx.userId, d.comment],
    );
    await history(tx, ctx, id, d.decision, "pending", d.decision, d.comment);

    if (a.approvalType === "opportunity_approval" && a.opportunityId) {
      const target = d.decision === "approved" ? "approved" : d.decision === "rejected" ? "rejected" : "opportunity_scored";
      const o = await one<{ stage: string }>(tx, `select stage from public.opportunities where id = $1`, [a.opportunityId]);
      if (o && o.stage !== "archived" && o.stage !== target && !(o.stage === "venture_creation" && target === "approved")) {
        await tx.query(`update public.opportunities set stage = $3, stage_changed_at = now(), updated_by = $4 where id = $1 and organization_id = $2`, [a.opportunityId, ctx.orgId, target, ctx.userId]);
        await audit(tx, ctx, {
          action: "opportunity.stage_changed", entityType: "opportunity", entityId: a.opportunityId,
          summary: `"${a.opportunityTitle}" moved to ${target.replace(/_/g, " ")} by approval decision`,
          changes: { stage: { from: o.stage, to: target } }, metadata: { approvalId: id },
        });
      }
    }
    if (a.approvalType === "venture_creation" && a.ventureId && d.decision === "approved") {
      const v = await one<{ status: string }>(tx, `select status from public.ventures where id = $1`, [a.ventureId]);
      if (v?.status === "proposed") {
        await tx.query(`update public.ventures set status = 'approved' where id = $1 and organization_id = $2`, [a.ventureId, ctx.orgId]);
        await audit(tx, ctx, { action: "venture.status_changed", entityType: "venture", entityId: a.ventureId, summary: `Venture "${a.ventureName}" approved via approval decision`, changes: { status: { from: "proposed", to: "approved" } } });
      }
    }
    await audit(tx, ctx, {
      action: `approval.${d.decision}`, entityType: "approval", entityId: id,
      summary: `${optionLabel(APPROVAL_STATUSES, d.decision)}: "${a.title}"${d.comment ? ` — ${d.comment.slice(0, 200)}` : ""}`,
      changes: { status: { from: "pending", to: d.decision } },
      metadata: { approvalType: a.approvalType, riskLevel: a.riskLevel, estimatedFinancialImpactUsd: a.estimatedFinancialImpactUsd },
    });
  });
}

/** Requester (or admin) resubmits after changes were requested. */
export async function resubmitApproval(ctx: AuthContext, id: string, input: unknown) {
  authorize(ctx, "approval.request");
  parse(uuid, id);
  const { comment } = parse(approvalCommentSchema, input);
  await asUser(ctx, async (tx) => {
    const a = await one<{ status: string; title: string; requested_by: string | null; approval_type: string; opportunity_id: string | null }>(
      tx, `select status, title, requested_by, approval_type, opportunity_id from public.approvals where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!a) throw notFound("Approval");
    if (a.status !== "changes_requested") throw validationError("Only requests with changes requested can be resubmitted.");
    if (a.requested_by !== ctx.userId && !can(ctx.role, "approval.decide")) throw forbidden("Only the requester or an admin can resubmit.");
    await tx.query(`update public.approvals set status = 'pending', decided_by = null, decided_at = null, decision_comment = null where id = $1`, [id]);
    await history(tx, ctx, id, "resubmitted", "changes_requested", "pending", comment);
    if (a.approval_type === "opportunity_approval" && a.opportunity_id) {
      await tx.query(`update public.opportunities set stage = 'awaiting_approval', stage_changed_at = now() where id = $1 and stage = 'opportunity_scored'`, [a.opportunity_id]);
    }
    await audit(tx, ctx, { action: "approval.resubmitted", entityType: "approval", entityId: id, summary: `Resubmitted "${a.title}"` });
  });
}

export async function withdrawApproval(ctx: AuthContext, id: string) {
  authorize(ctx, "approval.request");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const a = await one<{ status: string; title: string; requested_by: string | null; approval_type: string; opportunity_id: string | null }>(
      tx, `select status, title, requested_by, approval_type, opportunity_id from public.approvals where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!a) throw notFound("Approval");
    if (!["pending", "changes_requested"].includes(a.status)) throw validationError("Only open requests can be withdrawn.");
    if (a.requested_by !== ctx.userId && !can(ctx.role, "approval.decide")) throw forbidden("Only the requester or an admin can withdraw.");
    await tx.query(`update public.approvals set status = 'withdrawn' where id = $1`, [id]);
    await history(tx, ctx, id, "withdrawn", a.status, "withdrawn", null);
    if (a.approval_type === "opportunity_approval" && a.opportunity_id) {
      await tx.query(`update public.opportunities set stage = 'opportunity_scored', stage_changed_at = now() where id = $1 and stage = 'awaiting_approval'`, [a.opportunity_id]);
    }
    await audit(tx, ctx, { action: "approval.withdrawn", entityType: "approval", entityId: id, summary: `Withdrew "${a.title}"` });
  });
}

export async function commentOnApproval(ctx: AuthContext, id: string, input: unknown) {
  authorize(ctx, "approval.request");
  parse(uuid, id);
  const { comment } = parse(approvalCommentSchema, input);
  await asUser(ctx, async (tx) => {
    const a = await one<{ status: string; title: string }>(tx, `select status, title from public.approvals where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!a) throw notFound("Approval");
    await history(tx, ctx, id, "commented", a.status, a.status, comment);
    await audit(tx, ctx, { action: "approval.commented", entityType: "approval", entityId: id, summary: `Commented on "${a.title}"` });
  });
}
