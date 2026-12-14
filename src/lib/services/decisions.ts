/**
 * Venture decision engine, portfolio intelligence and institutional
 * learning — services.
 *
 * Recommendations are rule-based drafts with full explanations. They change
 * nothing: accepting one records a person's decision (and, for advance /
 * build MVP / pivot / abandon, needs an APPROVED approval first). Nothing
 * here approves, spends, signs, contacts anyone or launches anything.
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { DECISION_LABELS, recommendDecision, type DecisionInput, type DecisionResult } from "@/lib/intelligence/decision";
import type { Evaluation } from "@/lib/intelligence/evaluation";
import { allocationSuggestions, portfolioRow, type PortfolioRow } from "@/lib/intelligence/portfolio-intel";
import { applicableInsights, canGeneralise, INSIGHT_KINDS, insightFromExperiment, type Insight } from "@/lib/intelligence/learning";
import { opportunityBasis } from "./intelligence";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

export type Subject = { type: "opportunity" | "venture"; id: string };
const subjectSchema = z.object({ type: z.enum(["opportunity", "venture"]), id: uuid });

const outcomeOf = (o: string | null) => (o === "supported" ? "validated" : o === "refuted" ? "invalidated" : o === "inconclusive" ? "inconclusive" : null);

/** Builds the decision input for a subject inside the caller's transaction (request or worker). */
export async function decisionInput(tx: Queryable, orgId: string, s: Subject): Promise<{ input: DecisionInput; title: string; evaluation: Evaluation | null }> {
  let opportunityId: string | null = s.type === "opportunity" ? s.id : null;
  let title = "";
  let stage: string | null = null;
  if (s.type === "venture") {
    const v = await one<{ name: string; status: string; opportunityId: string | null }>(tx,
      `select name, status, opportunity_id as "opportunityId" from public.ventures where id = $1 and organization_id = $2`, [s.id, orgId]);
    if (!v) throw notFound("Venture");
    title = v.name; stage = v.status; opportunityId = v.opportunityId;
  }
  const basis = opportunityId ? await opportunityBasis(tx, { orgId }, opportunityId) : null;
  if (basis && s.type === "opportunity") { title = basis.opportunity.title; stage = basis.opportunity.stage; }
  const contra = new Set((await tx.query<{ title: string }>(
    `select e.title from public.opportunity_evidence e join public.research_findings f on f.promoted_evidence_id = e.id
      where e.organization_id = $1 and e.opportunity_id = $2 and f.stance = 'contradicting'`, [orgId, opportunityId])).map((r) => r.title));
  const findings = opportunityId ? await tx.query<{ statement: string; stance: "supporting" | "contradicting" | "neutral"; classification: "claim" | "assumption" | "hypothesis"; sourceUrl: string | null; simulated: boolean }>(
    `select statement, stance, classification, source_url as "sourceUrl", simulated from public.research_findings
      where organization_id = $1 and opportunity_id = $2 and promoted_evidence_id is null order by created_at desc limit 300`, [orgId, opportunityId]) : [];
  const problems = await one<{ n: number }>(tx,
    `select count(*)::int as n from public.customer_problem_links where organization_id = $1 and (opportunity_id = $2 or venture_id = $3)`, [orgId, opportunityId, s.type === "venture" ? s.id : null]);
  const competitors = await one<{ n: number }>(tx,
    `select count(distinct competitor_id)::int as n from public.competitor_links where organization_id = $1 and (opportunity_id = $2 or venture_id = $3)`, [orgId, opportunityId, s.type === "venture" ? s.id : null]);
  const insightRows = await tx.query<InsightRow>(`${INSIGHT_SELECT} where i.organization_id = $1 and i.status = 'validated'`, [orgId]);
  const tags = basis ? [basis.opportunity.targetCustomer, basis.opportunity.customerSegments].filter(Boolean).flatMap((t) => t!.toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 3)) : [];
  const insights = applicableInsights(insightRows.map(toInsight), { ventureId: s.type === "venture" ? s.id : null, opportunityId, tags });
  const input: DecisionInput = {
    subject: s.type,
    title,
    stage,
    evaluation: basis?.latest ? basis.evaluation : null,
    evidence: (basis?.evidence ?? []).map((e) => ({ statement: e.title, status: e.status as DecisionInput["evidence"][number]["status"], sourceUrl: e.sourceUrl, stance: contra.has(e.title) ? "contradicting" : "supporting" })),
    findings,
    assumptions: (basis?.assumptions ?? []).map((a) => ({ statement: a.statement, validated: a.status === "validated" ? true : a.status === "invalidated" ? false : null })),
    experiments: (basis?.experiments ?? []).map((x) => ({ title: x.title, status: x.status, outcome: outcomeOf(x.outcome), requiresContact: x.needsExternalContact })),
    competitorCount: Math.max(competitors?.n ?? 0, basis?.competitorCount ?? 0),
    problemCount: problems?.n ?? 0,
    insights: insights.map((i) => ({ title: i.title, kind: i.kind, effect: i.effect })),
  };
  return { input, title, evaluation: input.evaluation };
}

/** Inserts a new pending recommendation, superseding the subject's previous pending one. */
export async function storeRecommendation(tx: Queryable, orgId: string, s: Subject, r: DecisionResult, createdBy: string | null, researchRunId: string | null = null): Promise<string> {
  await tx.query(`update public.decision_recommendations set status = 'superseded' where organization_id = $1 and coalesce(opportunity_id, venture_id) = $2 and status = 'pending_review'`, [orgId, s.id]);
  const row = await one<{ id: string }>(tx,
    `insert into public.decision_recommendations (organization_id, subject_type, opportunity_id, venture_id, decision, confidence, requires_approval, explanation, basis, source, research_run_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,'rule_based',$10,$11) returning id`,
    [orgId, s.type, s.type === "opportunity" ? s.id : null, s.type === "venture" ? s.id : null, r.decision, r.confidence, r.requiresApproval,
      JSON.stringify(r.explanation), JSON.stringify(r.basis), researchRunId, createdBy]);
  return row!.id;
}

export async function generateRecommendation(ctx: AuthContext, input: unknown): Promise<{ id: string; result: DecisionResult }> {
  authorize(ctx, "research.write");
  const s = parse(subjectSchema, input);
  return asUser(ctx, async (tx) => {
    const { input: di, title } = await decisionInput(tx, ctx.orgId, s);
    const result = recommendDecision(di);
    const id = await storeRecommendation(tx, ctx.orgId, s, result, ctx.userId);
    await audit(tx, ctx, { action: "recommendation.generated", entityType: s.type, entityId: s.id, summary: `Rule-based recommendation for ${title}: ${DECISION_LABELS[result.decision]} (pending review)`, metadata: { recommendationId: id } });
    return { id, result };
  });
}

const REC_SELECT = `select r.id, r.subject_type as "subjectType", r.opportunity_id as "opportunityId", r.venture_id as "ventureId",
  coalesce(o.title, v.name) as "subjectTitle", r.decision, r.confidence, r.requires_approval as "requiresApproval", r.explanation, r.basis, r.source,
  r.status, r.approval_id as "approvalId", a.status as "approvalStatus", r.research_run_id as "researchRunId", coalesce(ru.full_name, ru.email) as "reviewedByName",
  r.reviewed_at as "reviewedAt", r.review_note as "reviewNote", r.created_at as "createdAt"
  from public.decision_recommendations r left join public.opportunities o on o.id = r.opportunity_id left join public.ventures v on v.id = r.venture_id
  left join public.approvals a on a.id = r.approval_id left join public.users ru on ru.id = r.reviewed_by`;
export interface RecommendationRow {
  id: string; subjectType: "opportunity" | "venture"; opportunityId: string | null; ventureId: string | null; subjectTitle: string | null;
  decision: DecisionResult["decision"]; confidence: string; requiresApproval: boolean; explanation: DecisionResult["explanation"]; basis: DecisionResult["basis"];
  source: string; status: string; approvalId: string | null; approvalStatus: string | null; researchRunId: string | null; reviewedByName: string | null;
  reviewedAt: Date | null; reviewNote: string | null; createdAt: Date;
}

export async function listRecommendations(ctx: AuthContext, filter: { status?: string; subjectId?: string } = {}): Promise<RecommendationRow[]> {
  authorize(ctx, "workspace.read");
  if (filter.subjectId) parse(uuid, filter.subjectId);
  return asUser(ctx, (tx) => tx.query<RecommendationRow>(
    `${REC_SELECT} where r.organization_id = $1 and ($2::text is null or r.status = $2) and ($3::uuid is null or coalesce(r.opportunity_id, r.venture_id) = $3)
      order by r.created_at desc limit 200`, [ctx.orgId, filter.status ?? null, filter.subjectId ?? null]));
}

export async function getRecommendation(ctx: AuthContext, id: string): Promise<RecommendationRow> {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  const r = await asUser(ctx, (tx) => one<RecommendationRow>(tx, `${REC_SELECT} where r.id = $1 and r.organization_id = $2`, [id, ctx.orgId]));
  if (!r) throw notFound("Recommendation");
  return r;
}

/** Opens the approval a consequential recommendation needs before a person can accept it. */
export async function requestRecommendationApproval(ctx: AuthContext, id: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  const r = await getRecommendation(ctx, id);
  if (!r.requiresApproval) throw validationError("This recommendation does not need an approval.");
  if (r.status !== "pending_review") throw validationError("This recommendation was already decided.");
  return asUser(ctx, async (tx) => {
    // "other": approving the recommendation must not trigger the opportunity-approval workflow (stage changes) by itself.
    const type = "other";
    const row = await one<{ id: string }>(tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, opportunity_id, venture_id, requested_by)
       values ($1,$2,$3,$4,$5,'medium',$6,$7,$8) returning id`,
      [ctx.orgId, type, `${DECISION_LABELS[r.decision]}: ${r.subjectTitle ?? "subject"}`.slice(0, 200),
        `Record the decision "${DECISION_LABELS[r.decision]}" for ${r.subjectTitle}. Recording it executes nothing: no spending, contact, contract or launch.`,
        `${r.explanation.summary}\nNext action: ${r.explanation.nextAction}`.slice(0, 10000), r.opportunityId, r.ventureId, ctx.userId]);
    await tx.query(`update public.decision_recommendations set approval_id = $2 where id = $1 and organization_id = $3`, [id, row!.id, ctx.orgId]);
    await audit(tx, ctx, { action: "recommendation.approval_requested", entityType: "decision_recommendation", entityId: id, summary: `Requested approval for ${DECISION_LABELS[r.decision]}`, metadata: { approvalId: row!.id } });
    return { approvalId: row!.id };
  });
}

const reviewSchema = z.object({ decision: z.enum(["accepted", "rejected"]), note: z.string().trim().max(2000).optional().transform((v) => v || null) });

export async function reviewRecommendation(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "approval.decide");
  const d = parse(reviewSchema, input);
  const r = await getRecommendation(ctx, id);
  if (r.status !== "pending_review") throw validationError("This recommendation was already decided.");
  if (d.decision === "accepted" && r.requiresApproval && r.approvalStatus !== "approved")
    throw validationError(`Accepting "${DECISION_LABELS[r.decision]}" needs an approved approval first. Request one, then accept.`);
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.decision_recommendations set status = $2, reviewed_by = $3, reviewed_at = now(), review_note = $4 where id = $1 and organization_id = $5`,
      [id, d.decision, ctx.userId, d.note, ctx.orgId]);
    await audit(tx, ctx, { action: `recommendation.${d.decision}`, entityType: "decision_recommendation", entityId: id,
      summary: `${d.decision === "accepted" ? "Accepted" : "Rejected"} "${DECISION_LABELS[r.decision]}" for ${r.subjectTitle} (decision recorded; nothing executed)`, metadata: { note: d.note } });
  });
}

// ---------------------------------------------------------------------------
// Portfolio intelligence
// ---------------------------------------------------------------------------
export async function getPortfolioIntelligence(ctx: AuthContext): Promise<{ rows: PortfolioRow[]; suggestions: ReturnType<typeof allocationSuggestions>; caveat: string }> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const subjects = await tx.query<{ id: string; kind: "opportunity" | "venture"; title: string; stage: string; opportunityId: string | null }>(
      `select id, 'opportunity' as kind, title, stage, id as "opportunityId" from public.opportunities where organization_id = $1 and archived_at is null and stage not in ('rejected')
       union all
       select id, 'venture' as kind, name as title, status as stage, opportunity_id as "opportunityId" from public.ventures where organization_id = $1 and status <> 'closed'
       order by kind, title limit 200`, [ctx.orgId]);
    const fits = await tx.query<{ subject: string; fit: number | null }>(`select coalesce(opportunity_id, venture_id) as subject, strategic_fit as fit from public.portfolio_inputs where organization_id = $1`, [ctx.orgId]);
    const decisions = await tx.query<{ subject: string; decision: string; status: string }>(
      `select distinct on (coalesce(opportunity_id, venture_id)) coalesce(opportunity_id, venture_id) as subject, decision, status
         from public.decision_recommendations where organization_id = $1 and status <> 'superseded' order by coalesce(opportunity_id, venture_id), created_at desc`, [ctx.orgId]);
    const rows: PortfolioRow[] = [];
    for (const s of subjects) {
      const b = s.opportunityId ? await opportunityBasis(tx, ctx, s.opportunityId) : null;
      const d = decisions.find((x) => x.subject === s.id);
      rows.push(portfolioRow({
        id: s.id, kind: s.kind, title: s.title, stage: s.stage,
        evaluation: b?.latest ? b.evaluation : null,
        strategicFit: fits.find((f) => f.subject === s.id)?.fit ?? null,
        experiments: (b?.experiments ?? []).map((x) => ({ outcome: outcomeOf(x.outcome) })),
        verifiedEvidence: (b?.evidence ?? []).filter((e) => e.status === "verified_fact").length,
        latestDecision: d ? `${DECISION_LABELS[d.decision as DecisionResult["decision"]]} (${d.status.replace(/_/g, " ")})` : null,
      }));
    }
    return {
      rows, suggestions: allocationSuggestions(rows),
      caveat: "Dimensions come from the 14-criteria evaluations people recorded. Missing data stays missing. Allocation suggestions are advisory and execute nothing.",
    };
  });
}

const fitSchema = z.object({ type: z.enum(["opportunity", "venture"]), id: uuid, strategicFit: z.coerce.number().int().min(1).max(10).nullable(), rationale: z.string().trim().max(2000).optional().transform((v) => v || null) });

export async function setStrategicFit(ctx: AuthContext, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  const d = parse(fitSchema, input);
  await asUser(ctx, async (tx) => {
    const col = d.type === "opportunity" ? "opportunity_id" : "venture_id";
    await tx.query(`delete from public.portfolio_inputs where organization_id = $1 and ${col} = $2`, [ctx.orgId, d.id]);
    await tx.query(`insert into public.portfolio_inputs (organization_id, ${col}, strategic_fit, rationale, updated_by) values ($1,$2,$3,$4,$5)`, [ctx.orgId, d.id, d.strategicFit, d.rationale, ctx.userId]);
    await audit(tx, ctx, { action: "portfolio.strategic_fit", entityType: d.type, entityId: d.id, summary: `Set strategic fit to ${d.strategicFit ?? "unknown"}` });
  });
}

// ---------------------------------------------------------------------------
// Institutional knowledge
// ---------------------------------------------------------------------------
const INSIGHT_SELECT = `select i.id, i.kind, i.title, i.body, i.effect, i.scope, i.status, i.cases, i.tags, i.opportunity_id as "opportunityId", i.venture_id as "ventureId",
  i.experiment_id as "experimentId", i.source_url as "sourceUrl", coalesce(vu.full_name, vu.email) as "validatedByName", i.validated_at as "validatedAt", i.created_at as "createdAt"
  from public.knowledge_insights i left join public.users vu on vu.id = i.validated_by`;
export interface InsightRow {
  id: string; kind: Insight["kind"]; title: string; body: string | null; effect: Insight["effect"]; scope: Insight["scope"]; status: Insight["status"]; cases: number; tags: string[];
  opportunityId: string | null; ventureId: string | null; experimentId: string | null; sourceUrl: string | null; validatedByName: string | null; validatedAt: Date | null; createdAt: Date;
}
const toInsight = (r: InsightRow): Insight => ({ id: r.id, kind: r.kind, title: r.title, scope: r.scope, status: r.status, cases: r.cases, tags: r.tags, ventureId: r.ventureId, opportunityId: r.opportunityId, effect: r.effect });

export async function listInsights(ctx: AuthContext): Promise<InsightRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<InsightRow>(`${INSIGHT_SELECT} where i.organization_id = $1 order by i.status = 'validated' desc, i.created_at desc limit 300`, [ctx.orgId]));
}

const insightSchema = z.object({
  kind: z.enum(INSIGHT_KINDS),
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().max(5000).optional().transform((v) => v || null),
  effect: z.enum(["supports", "warns"]).default("supports"),
  tags: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 20)),
  opportunityId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  ventureId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  sourceUrl: z.string().trim().url().regex(/^https?:\/\//i).optional().or(z.literal("")).transform((v) => v || null),
});

export async function createInsight(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(insightSchema, input);
  const scope = d.opportunityId || d.ventureId ? "this_venture_only" : "similar_context";
  return asUser(ctx, async (tx) => {
    const row = await one<{ id: string }>(tx,
      `insert into public.knowledge_insights (organization_id, kind, title, body, effect, scope, tags, opportunity_id, venture_id, source_url, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
      [ctx.orgId, d.kind, d.title, d.body, d.effect, scope, d.tags, d.opportunityId, d.ventureId, d.sourceUrl, ctx.userId]);
    await audit(tx, ctx, { action: "insight.recorded", entityType: "knowledge_insight", entityId: row!.id, summary: `Recorded draft lesson: ${d.title}` });
    return { id: row!.id };
  });
}

const insightUpdateSchema = z.object({
  status: z.enum(["draft", "validated", "retired"]).optional(),
  scope: z.enum(["this_venture_only", "similar_context", "general"]).optional(),
  cases: z.coerce.number().int().min(1).max(1000).optional(),
});

export async function updateInsight(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  const d = parse(insightUpdateSchema, input);
  await asUser(ctx, async (tx) => {
    const cur = await one<InsightRow>(tx, `${INSIGHT_SELECT} where i.id = $1 and i.organization_id = $2`, [id, ctx.orgId]);
    if (!cur) throw notFound("Lesson");
    const next = { status: d.status ?? cur.status, scope: d.scope ?? cur.scope, cases: d.cases ?? cur.cases };
    if (next.scope === "general") {
      const g = canGeneralise(next);
      if (!g.ok) throw validationError(g.reason);
    }
    if (next.scope === "this_venture_only" && !cur.opportunityId && !cur.ventureId) throw validationError("This lesson is not tied to an opportunity or venture.");
    const validating = next.status === "validated" && cur.status !== "validated";
    await tx.query(
      `update public.knowledge_insights set status = $2, scope = $3, cases = $4,
              validated_by = case when $2 = 'validated' then coalesce(case when $5 then $6::uuid end, validated_by) else null end,
              validated_at = case when $2 = 'validated' then coalesce(case when $5 then now() end, validated_at) else null end
        where id = $1 and organization_id = $7`, [id, next.status, next.scope, next.cases, validating, ctx.userId, ctx.orgId]);
    await audit(tx, ctx, { action: "insight.updated", entityType: "knowledge_insight", entityId: id, summary: `Lesson "${cur.title}": ${next.status}, ${next.scope.replace(/_/g, " ")}, ${next.cases} case(s)` });
  });
}

/** Drafts lessons from finished experiments that have none yet. Drafts only; a person validates. */
export async function harvestExperimentLessons(ctx: AuthContext): Promise<{ created: number }> {
  authorize(ctx, "research.write");
  return asUser(ctx, async (tx) => {
    const xs = await tx.query<{ id: string; title: string; hypothesis: string; outcome: string; results: string | null; opportunityId: string }>(
      `select x.id, x.title, x.hypothesis, x.outcome, x.results, x.opportunity_id as "opportunityId" from public.validation_experiments x
        where x.organization_id = $1 and x.status = 'completed' and x.outcome in ('supported', 'refuted')
          and not exists (select 1 from public.knowledge_insights i where i.experiment_id = x.id)`, [ctx.orgId]);
    let created = 0;
    for (const x of xs) {
      const d = insightFromExperiment({ id: x.id, title: x.title, hypothesis: x.hypothesis, outcome: outcomeOf(x.outcome) as "validated" | "invalidated", learnings: x.results });
      if (!d) continue;
      await tx.query(`insert into public.knowledge_insights (organization_id, kind, title, body, effect, scope, opportunity_id, experiment_id, created_by)
                      values ($1,$2,$3,$4,$5,'this_venture_only',$6,$7,$8)`, [ctx.orgId, d.kind, d.title, d.body, d.effect, x.opportunityId, x.id, ctx.userId]);
      created++;
    }
    if (created) await audit(tx, ctx, { action: "insight.harvested", entityType: "knowledge_insight", summary: `Drafted ${created} lesson(s) from finished experiments` });
    return { created };
  });
}

