import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { summarizeScores, type ScoreSummary } from "@/lib/domain/scoring";
import { dimensionCreateSchema, dimensionUpdateSchema, scoreSheetSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";
import { z } from "zod";

export interface Dimension {
  id: string;
  key: string;
  name: string;
  description: string | null;
  scoringGuidance: string | null;
  weight: number;
  sortOrder: number;
  isActive: boolean;
}

export interface ScoreRow {
  id: string;
  dimensionId: string;
  score: number;
  rationale: string | null;
  confidence: "low" | "medium" | "high";
  scoredByName: string | null;
  updatedAt: Date;
  evidenceIds: string[];
  verifiedEvidenceCount: number;
}

export interface ScoreSheet {
  dimensions: Dimension[];
  scores: ScoreRow[];
  summary: ScoreSummary;
  evidence: { id: string; title: string; evidenceStatus: string; category: string }[];
}

async function fetchDimensions(tx: Queryable, orgId: string, activeOnly = false) {
  return tx.query<Dimension>(
    `select id, key, name, description, scoring_guidance as "scoringGuidance", weight::float8 as weight, sort_order as "sortOrder", is_active as "isActive"
       from public.opportunity_score_dimensions where organization_id = $1 ${activeOnly ? "and is_active" : ""} order by sort_order, name`,
    [orgId],
  );
}

export async function listDimensions(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => fetchDimensions(tx, ctx.orgId));
}

async function fetchScores(tx: Queryable, orgId: string, opportunityId: string) {
  return tx.query<ScoreRow>(
    `select s.id, s.dimension_id as "dimensionId", s.score, s.rationale, s.confidence,
            coalesce(u.full_name, u.email) as "scoredByName", s.updated_at as "updatedAt",
            coalesce((select array_agg(se.evidence_id) from public.opportunity_score_evidence se where se.score_id = s.id), '{}') as "evidenceIds",
            (select count(*)::int from public.opportunity_score_evidence se join public.opportunity_evidence e on e.id = se.evidence_id
              where se.score_id = s.id and e.evidence_status = 'verified_fact') as "verifiedEvidenceCount"
       from public.opportunity_scores s left join public.users u on u.id = s.scored_by
      where s.opportunity_id = $1 and s.organization_id = $2`,
    [opportunityId, orgId],
  );
}

export function buildSummary(dimensions: Dimension[], scores: ScoreRow[]) {
  return summarizeScores(
    dimensions.map((d) => ({ id: d.id, key: d.key, name: d.name, weight: d.weight, isActive: d.isActive })),
    scores.map((s) => ({
      dimensionId: s.dimensionId,
      score: s.score,
      confidence: s.confidence,
      evidenceCount: s.evidenceIds.length,
      verifiedEvidenceCount: s.verifiedEvidenceCount,
    })),
  );
}

export async function getScoreSheet(ctx: AuthContext, opportunityId: string): Promise<ScoreSheet> {
  authorize(ctx, "workspace.read");
  parse(uuid, opportunityId);
  return asUser(ctx, async (tx) => {
    const o = await one(tx, `select 1 from public.opportunities where id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    const dimensions = await fetchDimensions(tx, ctx.orgId);
    const scores = await fetchScores(tx, ctx.orgId, opportunityId);
    const evidence = await tx.query<{ id: string; title: string; evidenceStatus: string; category: string }>(
      `select id, title, evidence_status as "evidenceStatus", category from public.opportunity_evidence
        where opportunity_id = $1 and organization_id = $2 order by created_at desc`,
      [opportunityId, ctx.orgId],
    );
    return { dimensions, scores, evidence, summary: buildSummary(dimensions, scores) };
  });
}

/**
 * Upserts scores for the given dimensions and replaces their evidence links.
 * Evidence must belong to the same opportunity.
 */
export async function saveScores(ctx: AuthContext, opportunityId: string, input: unknown): Promise<ScoreSummary> {
  authorize(ctx, "score.write");
  parse(uuid, opportunityId);
  const { entries } = parse(scoreSheetSchema, input);
  return asUser(ctx, async (tx) => {
    const o = await one<{ title: string; stage: string }>(tx, `select title, stage from public.opportunities where id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    if (o.stage === "archived") throw validationError("Archived opportunities cannot be scored.");
    const dims = new Map((await fetchDimensions(tx, ctx.orgId)).map((d) => [d.id, d]));
    const oppEvidence = new Set(
      (await tx.query<{ id: string }>(`select id from public.opportunity_evidence where opportunity_id = $1`, [opportunityId])).map((r) => r.id),
    );
    const before = new Map((await fetchScores(tx, ctx.orgId, opportunityId)).map((s) => [s.dimensionId, s]));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const e of entries) {
      const dim = dims.get(e.dimensionId);
      if (!dim) throw validationError("Unknown scoring dimension.");
      for (const evId of e.evidenceIds) if (!oppEvidence.has(evId)) throw validationError("Linked evidence must belong to this opportunity.");
      const row = await one<{ id: string }>(
        tx,
        `insert into public.opportunity_scores (organization_id, opportunity_id, dimension_id, score, rationale, confidence, scored_by)
         values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (opportunity_id, dimension_id) do update
           set score = excluded.score, rationale = excluded.rationale, confidence = excluded.confidence, scored_by = excluded.scored_by
         returning id`,
        [ctx.orgId, opportunityId, e.dimensionId, e.score, e.rationale, e.confidence, ctx.userId],
      );
      await tx.query(`delete from public.opportunity_score_evidence where score_id = $1`, [row!.id]);
      for (const evId of e.evidenceIds) {
        await tx.query(`insert into public.opportunity_score_evidence (organization_id, score_id, evidence_id) values ($1,$2,$3)`, [ctx.orgId, row!.id, evId]);
      }
      const prev = before.get(e.dimensionId);
      if (!prev || prev.score !== e.score) changes[dim.key] = { from: prev?.score ?? null, to: e.score };
    }
    const dimensions = [...dims.values()];
    const summary = buildSummary(dimensions, await fetchScores(tx, ctx.orgId, opportunityId));
    await audit(tx, ctx, {
      action: "opportunity.scored", entityType: "opportunity", entityId: opportunityId,
      summary: `Scored "${o.title}": ${summary.weightedScore ?? "—"}/10 weighted (${summary.scoredCount}/${summary.activeCount} dimensions)`,
      changes: Object.keys(changes).length ? changes : null,
      metadata: { weightedScore: summary.weightedScore, unweightedScore: summary.unweightedScore, completeness: summary.completeness },
    });
    return summary;
  });
}

export interface ComparisonRow {
  id: string;
  title: string;
  stage: string;
  scores: Record<string, number>;
  summary: ScoreSummary;
  evidenceCount: number;
}

/** Score matrix for all active (non-archived) opportunities. */
export async function compareOpportunities(ctx: AuthContext, ids?: string[]): Promise<{ dimensions: Dimension[]; rows: ComparisonRow[] }> {
  authorize(ctx, "workspace.read");
  if (ids) parse(z.array(uuid).max(50), ids);
  return asUser(ctx, async (tx) => {
    const dimensions = await fetchDimensions(tx, ctx.orgId);
    const opps = await tx.query<{ id: string; title: string; stage: string; evidenceCount: number }>(
      `select o.id, o.title, o.stage, (select count(*)::int from public.opportunity_evidence e where e.opportunity_id = o.id) as "evidenceCount"
         from public.opportunities o
        where o.organization_id = $1 and o.stage <> 'archived' and ($2::uuid[] is null or o.id = any($2::uuid[]))
        order by o.updated_at desc limit 200`,
      [ctx.orgId, ids ?? null],
    );
    const rows: ComparisonRow[] = [];
    for (const o of opps) {
      const scores = await fetchScores(tx, ctx.orgId, o.id);
      rows.push({
        ...o,
        scores: Object.fromEntries(scores.map((s) => [s.dimensionId, s.score])),
        summary: buildSummary(dimensions, scores),
      });
    }
    rows.sort((a, b) => (b.summary.weightedScore ?? -1) - (a.summary.weightedScore ?? -1));
    return { dimensions, rows };
  });
}

export async function updateDimensions(ctx: AuthContext, input: unknown) {
  authorize(ctx, "scoring.configure");
  const updates = parse(z.array(dimensionUpdateSchema).min(1).max(50), input);
  await asUser(ctx, async (tx) => {
    const before = new Map((await fetchDimensions(tx, ctx.orgId)).map((d) => [d.id, d]));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const u of updates) {
      const b = before.get(u.id);
      if (!b) throw notFound("Dimension");
      if (b.weight !== u.weight || b.isActive !== u.isActive) {
        await tx.query(`update public.opportunity_score_dimensions set weight = $3, is_active = $4 where id = $1 and organization_id = $2`, [u.id, ctx.orgId, u.weight, u.isActive]);
        changes[b.key] = { from: { weight: b.weight, active: b.isActive }, to: { weight: u.weight, active: u.isActive } };
      }
    }
    const active = updates.filter((u) => u.isActive);
    if (active.length === 0) throw validationError("At least one dimension must remain active.");
    if (Object.keys(changes).length) {
      await audit(tx, ctx, { action: "scoring.weights_changed", entityType: "scoring_framework", summary: `Updated scoring weights for ${Object.keys(changes).length} dimension(s)`, changes });
    }
  });
}

export async function createDimension(ctx: AuthContext, input: unknown) {
  authorize(ctx, "scoring.configure");
  const d = parse(dimensionCreateSchema, input);
  const key = d.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "dimension";
  await asUser(ctx, async (tx) => {
    const next = await one<{ n: number }>(tx, `select coalesce(max(sort_order), 0) + 10 as n from public.opportunity_score_dimensions where organization_id = $1`, [ctx.orgId]);
    await tx.query(
      `insert into public.opportunity_score_dimensions (organization_id, key, name, description, scoring_guidance, weight, sort_order) values ($1,$2,$3,$4,$5,$6,$7)`,
      [ctx.orgId, /^[a-z]/.test(key) ? key : `d_${key}`, d.name, d.description, d.scoringGuidance, d.weight, next!.n],
    );
    await audit(tx, ctx, { action: "scoring.dimension_created", entityType: "scoring_framework", summary: `Added scoring dimension "${d.name}" (weight ${d.weight})` });
  });
}
