import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { optionLabel, OPPORTUNITY_STAGES, RESEARCH_STAGES, type OpportunityStage } from "@/lib/domain/constants";
import {
  assumptionSchema, competitorSchema, noteSchema, opportunityFiltersSchema, opportunitySchema,
  stageChangeSchema, uuid, type OpportunityFilters, type OpportunityInput,
} from "@/lib/validation/schemas";
import { asUser, audit, authorize, diff, one, parse, type Queryable } from "./base";

export interface OpportunityListItem {
  id: string;
  title: string;
  summary: string | null;
  stage: OpportunityStage;
  categoryId: string | null;
  categoryName: string | null;
  tags: string[];
  source: string;
  discoveredAt: string;
  updatedAt: Date;
  createdAt: Date;
  evidenceCount: number;
  verifiedEvidenceCount: number;
  weightedScore: number | null;
  scoredCount: number;
  activeDimensionCount: number;
  archivedAt: Date | null;
}

export interface Opportunity extends OpportunityListItem {
  problemStatement: string | null;
  targetCustomer: string | null;
  customerSegments: string | null;
  painPoints: string | null;
  proposedSolution: string | null;
  monetizationModel: string | null;
  marketSizeAssumptions: string | null;
  estimatedTamUsd: number | null;
  researchNotes: string | null;
  stageChangedAt: Date;
  ownerId: string | null;
  createdBy: string | null;
  createdByName: string | null;
}

const LIST_COLUMNS = `
  o.id, o.title, o.summary, o.stage, o.category_id as "categoryId", c.name as "categoryName",
  coalesce((select array_agg(t.name order by t.name) from public.opportunity_tag_links l
             join public.opportunity_tags t on t.id = l.tag_id where l.opportunity_id = o.id), '{}') as tags,
  o.source, to_char(o.discovered_at, 'YYYY-MM-DD') as "discoveredAt", o.updated_at as "updatedAt",
  o.created_at as "createdAt", o.archived_at as "archivedAt",
  (select count(*)::int from public.opportunity_evidence e where e.opportunity_id = o.id) as "evidenceCount",
  (select count(*)::int from public.opportunity_evidence e where e.opportunity_id = o.id and e.evidence_status = 'verified_fact') as "verifiedEvidenceCount",
  sc.weighted_score as "weightedScore", coalesce(sc.scored_count, 0) as "scoredCount",
  (select count(*)::int from public.opportunity_score_dimensions d where d.organization_id = o.organization_id and d.is_active) as "activeDimensionCount"`;

const SCORE_JOIN = `
  left join lateral (
    select coalesce(round(sum(s.score * d.weight) / nullif(sum(d.weight), 0), 1), round(avg(s.score), 1))::float8 as weighted_score,
           count(*)::int as scored_count
      from public.opportunity_scores s
      join public.opportunity_score_dimensions d on d.id = s.dimension_id and d.is_active
     where s.opportunity_id = o.id
  ) sc on true`;

export async function listOpportunities(ctx: AuthContext, rawFilters: Partial<OpportunityFilters> = {}): Promise<OpportunityListItem[]> {
  authorize(ctx, "workspace.read");
  const f = parse(opportunityFiltersSchema, rawFilters);
  const where: string[] = ["o.organization_id = $1"];
  const params: unknown[] = [ctx.orgId];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.stage) where.push(`o.stage = ${p(f.stage)}`);
  else if (!f.includeArchived) where.push(`o.stage <> 'archived'`);
  if (f.categoryId) where.push(`o.category_id = ${p(f.categoryId)}`);
  if (f.tag) where.push(`exists (select 1 from public.opportunity_tag_links l join public.opportunity_tags t on t.id = l.tag_id where l.opportunity_id = o.id and lower(t.name) = lower(${p(f.tag)}))`);
  if (f.q) {
    const ph = p(f.q);
    const like = p(`%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    where.push(`(o.search_vector @@ websearch_to_tsquery('english', ${ph}) or o.title ilike ${like})`);
  }
  const order =
    f.sort === "title" ? "o.title asc" : f.sort === "created" ? "o.created_at desc" : f.sort === "score" ? "sc.weighted_score desc nulls last, o.updated_at desc" : "o.updated_at desc";
  return asUser(ctx, (tx) =>
    tx.query<OpportunityListItem>(
      `select ${LIST_COLUMNS}
         from public.opportunities o
         left join public.opportunity_categories c on c.id = o.category_id
         ${SCORE_JOIN}
        where ${where.join(" and ")}
        order by ${order}
        limit 500`,
      params,
    ),
  );
}

export async function getOpportunity(ctx: AuthContext, id: string): Promise<Opportunity> {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  const row = await asUser(ctx, (tx) => fetchOpportunity(tx, ctx, id));
  if (!row) throw notFound("Opportunity");
  return row;
}

async function fetchOpportunity(tx: Queryable, ctx: AuthContext, id: string) {
  return one<Opportunity>(
    tx,
    `select ${LIST_COLUMNS},
            o.problem_statement as "problemStatement", o.target_customer as "targetCustomer",
            o.customer_segments as "customerSegments", o.pain_points as "painPoints",
            o.proposed_solution as "proposedSolution", o.monetization_model as "monetizationModel",
            o.market_size_assumptions as "marketSizeAssumptions", o.estimated_tam_usd::float8 as "estimatedTamUsd",
            o.research_notes as "researchNotes", o.stage_changed_at as "stageChangedAt", o.owner_id as "ownerId",
            o.created_by as "createdBy", u.full_name as "createdByName"
       from public.opportunities o
       left join public.opportunity_categories c on c.id = o.category_id
       left join public.users u on u.id = o.created_by
       ${SCORE_JOIN}
      where o.id = $1 and o.organization_id = $2`,
    [id, ctx.orgId],
  );
}

async function resolveCategory(tx: Queryable, ctx: AuthContext, name: string | null): Promise<string | null> {
  if (!name) return null;
  const existing = await one<{ id: string }>(tx, `select id from public.opportunity_categories where organization_id = $1 and lower(name) = lower($2)`, [ctx.orgId, name]);
  if (existing) return existing.id;
  const created = await one<{ id: string }>(tx, `insert into public.opportunity_categories (organization_id, name) values ($1, $2) returning id`, [ctx.orgId, name]);
  return created!.id;
}

async function setTags(tx: Queryable, ctx: AuthContext, opportunityId: string, tags: string[]) {
  await tx.query(`delete from public.opportunity_tag_links where opportunity_id = $1`, [opportunityId]);
  for (const name of tags) {
    let tag = await one<{ id: string }>(tx, `select id from public.opportunity_tags where organization_id = $1 and lower(name) = lower($2)`, [ctx.orgId, name]);
    if (!tag) tag = await one<{ id: string }>(tx, `insert into public.opportunity_tags (organization_id, name) values ($1, $2) returning id`, [ctx.orgId, name]);
    await tx.query(`insert into public.opportunity_tag_links (organization_id, opportunity_id, tag_id) values ($1, $2, $3) on conflict do nothing`, [ctx.orgId, opportunityId, tag!.id]);
  }
}

function columnValues(d: OpportunityInput, categoryId: string | null) {
  return [
    d.title, d.summary, d.problemStatement, d.targetCustomer, d.customerSegments, d.painPoints,
    d.proposedSolution, d.monetizationModel, d.marketSizeAssumptions, d.estimatedTamUsd, d.researchNotes, categoryId,
  ];
}

export async function createOpportunity(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "opportunity.write");
  const d = parse(opportunitySchema, input);
  return asUser(ctx, async (tx) => {
    const categoryId = await resolveCategory(tx, ctx, d.categoryName);
    const row = await one<{ id: string }>(
      tx,
      `insert into public.opportunities
         (organization_id, title, summary, problem_statement, target_customer, customer_segments, pain_points,
          proposed_solution, monetization_model, market_size_assumptions, estimated_tam_usd, research_notes, category_id,
          stage, source, discovered_at, owner_id, created_by, updated_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, coalesce($16::date, current_date), $17, $17, $17)
       returning id`,
      [ctx.orgId, ...columnValues(d, categoryId), d.stage, d.source, d.discoveredAt, ctx.userId],
    );
    await setTags(tx, ctx, row!.id, d.tags);
    await audit(tx, ctx, {
      action: "opportunity.created",
      entityType: "opportunity",
      entityId: row!.id,
      summary: `Created opportunity "${d.title}"`,
      metadata: { stage: d.stage, source: d.source },
    });
    return row!;
  });
}

export async function updateOpportunity(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "opportunity.write");
  parse(uuid, id);
  const d = parse(opportunitySchema, input);
  await asUser(ctx, async (tx) => {
    const before = await fetchOpportunity(tx, ctx, id);
    if (!before) throw notFound("Opportunity");
    if (before.stage === "archived") throw validationError("Restore the opportunity before editing it.");
    // Stages beyond research are controlled by the approval workflow.
    const stage = RESEARCH_STAGES.includes(before.stage) ? d.stage : before.stage;
    const categoryId = await resolveCategory(tx, ctx, d.categoryName);
    await tx.query(
      `update public.opportunities set
         title=$3, summary=$4, problem_statement=$5, target_customer=$6, customer_segments=$7, pain_points=$8,
         proposed_solution=$9, monetization_model=$10, market_size_assumptions=$11, estimated_tam_usd=$12,
         research_notes=$13, category_id=$14, stage=$15, source=$16,
         discovered_at=coalesce($17::date, discovered_at), updated_by=$18,
         stage_changed_at = case when stage <> $15 then now() else stage_changed_at end
       where id=$1 and organization_id=$2`,
      [id, ctx.orgId, ...columnValues(d, categoryId), stage, d.source, d.discoveredAt, ctx.userId],
    );
    await setTags(tx, ctx, id, d.tags);
    const after = await fetchOpportunity(tx, ctx, id);
    const changes = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, [
      "title", "summary", "problemStatement", "targetCustomer", "customerSegments", "painPoints", "proposedSolution",
      "monetizationModel", "marketSizeAssumptions", "estimatedTamUsd", "researchNotes", "categoryName", "tags", "stage",
      "source", "discoveredAt",
    ]);
    if (Object.keys(changes).length) {
      await audit(tx, ctx, {
        action: changes.stage ? "opportunity.stage_changed" : "opportunity.updated",
        entityType: "opportunity",
        entityId: id,
        summary: changes.stage
          ? `Moved "${d.title}" from ${optionLabel(OPPORTUNITY_STAGES, before.stage)} to ${optionLabel(OPPORTUNITY_STAGES, stage)}`
          : `Updated opportunity "${d.title}" (${Object.keys(changes).join(", ")})`,
        changes,
      });
    }
  });
}

/** Quick stage moves within the research workflow (or rejection). */
export async function changeOpportunityStage(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "opportunity.write");
  parse(uuid, id);
  const { stage } = parse(stageChangeSchema, input);
  await asUser(ctx, async (tx) => {
    const before = await one<{ stage: OpportunityStage; title: string }>(tx, `select stage, title from public.opportunities where id=$1 and organization_id=$2`, [id, ctx.orgId]);
    if (!before) throw notFound("Opportunity");
    if (before.stage === stage) return;
    if (!RESEARCH_STAGES.includes(before.stage) && before.stage !== "rejected" && stage !== "rejected") {
      throw validationError(`"${optionLabel(OPPORTUNITY_STAGES, before.stage)}" is controlled by the approval workflow.`);
    }
    if (before.stage === "archived") throw validationError("Restore the opportunity first.");
    await tx.query(`update public.opportunities set stage=$3, stage_changed_at=now(), updated_by=$4 where id=$1 and organization_id=$2`, [id, ctx.orgId, stage, ctx.userId]);
    await audit(tx, ctx, {
      action: "opportunity.stage_changed",
      entityType: "opportunity",
      entityId: id,
      summary: `Moved "${before.title}" from ${optionLabel(OPPORTUNITY_STAGES, before.stage)} to ${optionLabel(OPPORTUNITY_STAGES, stage)}`,
      changes: { stage: { from: before.stage, to: stage } },
    });
  });
}

export async function archiveOpportunity(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "opportunity.write");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const o = await one<{ stage: string; title: string }>(tx, `select stage, title from public.opportunities where id=$1 and organization_id=$2`, [id, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    if (o.stage === "archived") return;
    await tx.query(
      `update public.opportunities set stage='archived', stage_before_archive=stage, archived_at=now(), stage_changed_at=now(), updated_by=$3 where id=$1 and organization_id=$2`,
      [id, ctx.orgId, ctx.userId],
    );
    await audit(tx, ctx, { action: "opportunity.archived", entityType: "opportunity", entityId: id, summary: `Archived opportunity "${o.title}"`, changes: { stage: { from: o.stage, to: "archived" } } });
  });
}

export async function restoreOpportunity(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "opportunity.write");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const o = await one<{ stage: string; title: string; prev: string | null }>(tx, `select stage, title, stage_before_archive as prev from public.opportunities where id=$1 and organization_id=$2`, [id, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    if (o.stage !== "archived") return;
    // Restoring never re-enters an approval-gated stage without the gate.
    const target = o.prev && (RESEARCH_STAGES as string[]).concat(["rejected", "awaiting_approval"]).includes(o.prev) ? o.prev : "inbox";
    await tx.query(
      `update public.opportunities set stage=$3, archived_at=null, stage_before_archive=null, stage_changed_at=now(), updated_by=$4 where id=$1 and organization_id=$2`,
      [id, ctx.orgId, target, ctx.userId],
    );
    await audit(tx, ctx, { action: "opportunity.restored", entityType: "opportunity", entityId: id, summary: `Restored opportunity "${o.title}"`, changes: { stage: { from: "archived", to: target } } });
  });
}

// ---------------------------------------------------------------------------
// Categories / tags
// ---------------------------------------------------------------------------
export async function listCategories(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<{ id: string; name: string; count: number }>(
      `select c.id, c.name, (select count(*)::int from public.opportunities o where o.category_id = c.id and o.stage <> 'archived') as count
         from public.opportunity_categories c where c.organization_id = $1 order by c.name`,
      [ctx.orgId],
    ),
  );
}

export async function listTags(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<{ id: string; name: string }>(`select id, name from public.opportunity_tags where organization_id = $1 order by name`, [ctx.orgId]),
  );
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------
export interface OpportunityNote {
  id: string;
  body: string;
  authorId: string | null;
  authorName: string | null;
  createdAt: Date;
}

export async function listNotes(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<OpportunityNote>(
      `select n.id, n.body, n.author_id as "authorId", coalesce(u.full_name, u.email) as "authorName", n.created_at as "createdAt"
         from public.opportunity_notes n left join public.users u on u.id = n.author_id
        where n.opportunity_id = $1 and n.organization_id = $2 order by n.created_at desc`,
      [opportunityId, ctx.orgId],
    ),
  );
}

export async function addNote(ctx: AuthContext, opportunityId: string, input: unknown) {
  authorize(ctx, "opportunity.write");
  parse(uuid, opportunityId);
  const { body } = parse(noteSchema, input);
  await asUser(ctx, async (tx) => {
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id=$1 and organization_id=$2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    const n = await one<{ id: string }>(tx, `insert into public.opportunity_notes (organization_id, opportunity_id, body, author_id) values ($1,$2,$3,$4) returning id`, [ctx.orgId, opportunityId, body, ctx.userId]);
    await audit(tx, ctx, { action: "opportunity.note_added", entityType: "opportunity", entityId: opportunityId, summary: `Added a note to "${o.title}"`, metadata: { noteId: n!.id } });
  });
}

// ---------------------------------------------------------------------------
// Assumptions & hypotheses
// ---------------------------------------------------------------------------
export interface Assumption {
  id: string;
  statement: string;
  kind: "assumption" | "hypothesis";
  topic: string;
  status: "untested" | "testing" | "validated" | "invalidated";
  validationMethod: string | null;
  resultNotes: string | null;
  updatedAt: Date;
}

export async function listAssumptions(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<Assumption>(
      `select id, statement, kind, topic, status, validation_method as "validationMethod", result_notes as "resultNotes", updated_at as "updatedAt"
         from public.opportunity_assumptions where opportunity_id = $1 and organization_id = $2 order by created_at`,
      [opportunityId, ctx.orgId],
    ),
  );
}

export async function saveAssumption(ctx: AuthContext, opportunityId: string, assumptionId: string | null, input: unknown) {
  authorize(ctx, "research.write");
  parse(uuid, opportunityId);
  const d = parse(assumptionSchema, input);
  await asUser(ctx, async (tx) => {
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id=$1 and organization_id=$2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    if (assumptionId) {
      parse(uuid, assumptionId);
      const before = await one<Record<string, unknown>>(tx, `select status from public.opportunity_assumptions where id=$1 and opportunity_id=$2`, [assumptionId, opportunityId]);
      if (!before) throw notFound("Assumption");
      await tx.query(
        `update public.opportunity_assumptions set statement=$3, kind=$4, topic=$5, status=$6, validation_method=$7, result_notes=$8 where id=$1 and opportunity_id=$2`,
        [assumptionId, opportunityId, d.statement, d.kind, d.topic, d.status, d.validationMethod, d.resultNotes],
      );
      await audit(tx, ctx, {
        action: "assumption.updated", entityType: "opportunity", entityId: opportunityId,
        summary: `Updated ${d.kind} on "${o.title}"${before.status !== d.status ? ` (${before.status} → ${d.status})` : ""}`,
        changes: before.status !== d.status ? { status: { from: before.status, to: d.status } } : null,
        metadata: { assumptionId },
      });
    } else {
      const a = await one<{ id: string }>(
        tx,
        `insert into public.opportunity_assumptions (organization_id, opportunity_id, statement, kind, topic, status, validation_method, result_notes, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
        [ctx.orgId, opportunityId, d.statement, d.kind, d.topic, d.status, d.validationMethod, d.resultNotes, ctx.userId],
      );
      await audit(tx, ctx, { action: "assumption.created", entityType: "opportunity", entityId: opportunityId, summary: `Recorded ${d.kind} on "${o.title}"`, metadata: { assumptionId: a!.id } });
    }
  });
}

export async function deleteAssumption(ctx: AuthContext, opportunityId: string, assumptionId: string) {
  authorize(ctx, "research.write");
  parse(uuid, assumptionId);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ statement: string }>(`delete from public.opportunity_assumptions where id=$1 and opportunity_id=$2 and organization_id=$3 returning statement`, [assumptionId, opportunityId, ctx.orgId]);
    if (!rows.length) throw notFound("Assumption");
    await audit(tx, ctx, { action: "assumption.deleted", entityType: "opportunity", entityId: opportunityId, summary: `Deleted assumption: "${rows[0].statement.slice(0, 120)}"` });
  });
}

// ---------------------------------------------------------------------------
// Competitors
// ---------------------------------------------------------------------------
export interface Competitor {
  id: string;
  name: string;
  website: string | null;
  competitorType: string;
  description: string | null;
  pricingNotes: string | null;
  strengths: string | null;
  weaknesses: string | null;
}

export async function listCompetitors(ctx: AuthContext, opportunityId: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<Competitor>(
      `select id, name, website, competitor_type as "competitorType", description, pricing_notes as "pricingNotes", strengths, weaknesses
         from public.competitors where opportunity_id = $1 and organization_id = $2 order by name`,
      [opportunityId, ctx.orgId],
    ),
  );
}

export async function addCompetitor(ctx: AuthContext, opportunityId: string, input: unknown) {
  authorize(ctx, "research.write");
  parse(uuid, opportunityId);
  const d = parse(competitorSchema, input);
  await asUser(ctx, async (tx) => {
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id=$1 and organization_id=$2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    await tx.query(
      `insert into public.competitors (organization_id, opportunity_id, name, website, competitor_type, description, pricing_notes, strengths, weaknesses, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [ctx.orgId, opportunityId, d.name, d.website, d.competitorType, d.description, d.pricingNotes, d.strengths, d.weaknesses, ctx.userId],
    );
    await audit(tx, ctx, { action: "competitor.added", entityType: "opportunity", entityId: opportunityId, summary: `Added competitor "${d.name}" to "${o.title}"` });
  });
}

export async function deleteCompetitor(ctx: AuthContext, opportunityId: string, competitorId: string) {
  authorize(ctx, "research.write");
  parse(uuid, competitorId);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ name: string }>(`delete from public.competitors where id=$1 and opportunity_id=$2 and organization_id=$3 returning name`, [competitorId, opportunityId, ctx.orgId]);
    if (!rows.length) throw notFound("Competitor");
    await audit(tx, ctx, { action: "competitor.removed", entityType: "opportunity", entityId: opportunityId, summary: `Removed competitor "${rows[0].name}"` });
  });
}
