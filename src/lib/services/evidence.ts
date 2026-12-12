import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { EVIDENCE_STATUSES, optionLabel, type EvidenceStatus } from "@/lib/domain/constants";
import { evidenceFiltersSchema, evidenceSchema, researchDocumentSchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, diff, one, parse } from "./base";

export interface Evidence {
  id: string;
  opportunityId: string;
  opportunityTitle: string;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  sourceName: string | null;
  category: string;
  evidenceStatus: EvidenceStatus;
  collectedAt: string;
  customerSegment: string | null;
  painPoint: string | null;
  observation: string | null;
  confidence: "low" | "medium" | "high";
  notes: string | null;
  verifiedByName: string | null;
  verifiedAt: Date | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
  linkedScoreCount: number;
}

const COLUMNS = `
  e.id, e.opportunity_id as "opportunityId", o.title as "opportunityTitle", e.title, e.description,
  e.source_url as "sourceUrl", e.source_name as "sourceName", e.category, e.evidence_status as "evidenceStatus",
  to_char(e.collected_at, 'YYYY-MM-DD') as "collectedAt", e.customer_segment as "customerSegment",
  e.pain_point as "painPoint", e.observation, e.confidence, e.notes,
  coalesce(vu.full_name, vu.email) as "verifiedByName", e.verified_at as "verifiedAt",
  coalesce(cu.full_name, cu.email) as "createdByName", e.created_at as "createdAt", e.updated_at as "updatedAt",
  (select count(*)::int from public.opportunity_score_evidence se where se.evidence_id = e.id) as "linkedScoreCount"`;

const FROM = `
  from public.opportunity_evidence e
  join public.opportunities o on o.id = e.opportunity_id
  left join public.users vu on vu.id = e.verified_by
  left join public.users cu on cu.id = e.created_by`;

export async function listEvidence(ctx: AuthContext, rawFilters: Record<string, unknown> = {}): Promise<Evidence[]> {
  authorize(ctx, "workspace.read");
  const f = parse(evidenceFiltersSchema, rawFilters);
  const params: unknown[] = [ctx.orgId];
  const where = ["e.organization_id = $1"];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  if (f.category) where.push(`e.category = ${p(f.category)}`);
  if (f.status) where.push(`e.evidence_status = ${p(f.status)}`);
  if (f.opportunityId) where.push(`e.opportunity_id = ${p(f.opportunityId)}`);
  if (f.q) {
    const like = p(`%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    where.push(`(e.title ilike ${like} or e.description ilike ${like} or e.source_name ilike ${like} or e.pain_point ilike ${like} or e.observation ilike ${like})`);
  }
  return asUser(ctx, (tx) => tx.query<Evidence>(`select ${COLUMNS} ${FROM} where ${where.join(" and ")} order by e.created_at desc limit 500`, params));
}

export async function getEvidence(ctx: AuthContext, id: string): Promise<Evidence> {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  const row = await asUser(ctx, (tx) => one<Evidence>(tx, `select ${COLUMNS} ${FROM} where e.id = $1 and e.organization_id = $2`, [id, ctx.orgId]));
  if (!row) throw notFound("Evidence");
  return row;
}

/**
 * Creates evidence. Marking evidence a "verified fact" records the current
 * user as verifier — it is an explicit human attestation, never automatic.
 */
export async function createEvidence(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "evidence.write");
  const d = parse(evidenceSchema, input);
  if (d.evidenceStatus === "verified_fact") authorize(ctx, "evidence.verify");
  return asUser(ctx, async (tx) => {
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    const verified = d.evidenceStatus === "verified_fact";
    const row = await one<{ id: string }>(
      tx,
      `insert into public.opportunity_evidence
         (organization_id, opportunity_id, title, description, source_url, source_name, category, evidence_status,
          collected_at, customer_segment, pain_point, observation, confidence, notes, verified_by, verified_at, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8, coalesce($9::date, current_date), $10,$11,$12,$13,$14,
               case when $15 then $16::uuid end, case when $15 then now() end, $16)
       returning id`,
      [ctx.orgId, d.opportunityId, d.title, d.description, d.sourceUrl, d.sourceName, d.category, d.evidenceStatus,
        d.collectedAt, d.customerSegment, d.painPoint, d.observation, d.confidence, d.notes, verified, ctx.userId],
    );
    await audit(tx, ctx, {
      action: "evidence.created", entityType: "evidence", entityId: row!.id,
      summary: `Added ${optionLabel(EVIDENCE_STATUSES, d.evidenceStatus).toLowerCase()} "${d.title}" to "${o.title}"`,
      metadata: { opportunityId: d.opportunityId, category: d.category, evidenceStatus: d.evidenceStatus },
    });
    return row!;
  });
}

export async function updateEvidence(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "evidence.write");
  parse(uuid, id);
  const d = parse(evidenceSchema, input);
  await asUser(ctx, async (tx) => {
    const before = await one<Evidence>(tx, `select ${COLUMNS} ${FROM} where e.id = $1 and e.organization_id = $2`, [id, ctx.orgId]);
    if (!before) throw notFound("Evidence");
    if (before.opportunityId !== d.opportunityId) {
      const o = await one(tx, `select 1 from public.opportunities where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId]);
      if (!o) throw notFound("Opportunity");
    }
    const becomesVerified = d.evidenceStatus === "verified_fact" && before.evidenceStatus !== "verified_fact";
    const staysVerified = d.evidenceStatus === "verified_fact" && before.evidenceStatus === "verified_fact";
    if (staysVerified && d.sourceUrl !== before.sourceUrl) {
      throw validationError("Changing the source of verified evidence requires re-verification: set it to 'Unverified claim' first.");
    }
    await tx.query(
      `update public.opportunity_evidence set
         opportunity_id=$3, title=$4, description=$5, source_url=$6, source_name=$7, category=$8, evidence_status=$9,
         collected_at=coalesce($10::date, collected_at), customer_segment=$11, pain_point=$12, observation=$13,
         confidence=$14, notes=$15,
         verified_by = case when $9 = 'verified_fact' then (case when $16 then $17::uuid else verified_by end) else null end,
         verified_at = case when $9 = 'verified_fact' then (case when $16 then now() else verified_at end) else null end
       where id=$1 and organization_id=$2`,
      [id, ctx.orgId, d.opportunityId, d.title, d.description, d.sourceUrl, d.sourceName, d.category, d.evidenceStatus,
        d.collectedAt, d.customerSegment, d.painPoint, d.observation, d.confidence, d.notes, becomesVerified, ctx.userId],
    );
    const after = await one<Evidence>(tx, `select ${COLUMNS} ${FROM} where e.id = $1`, [id]);
    const changes = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, [
      "opportunityId", "title", "description", "sourceUrl", "sourceName", "category", "evidenceStatus", "collectedAt",
      "customerSegment", "painPoint", "observation", "confidence", "notes",
    ]);
    if (Object.keys(changes).length) {
      await audit(tx, ctx, {
        action: becomesVerified ? "evidence.verified" : "evidence.updated", entityType: "evidence", entityId: id,
        summary: becomesVerified ? `Verified evidence "${d.title}"` : `Updated evidence "${d.title}" (${Object.keys(changes).join(", ")})`,
        changes,
      });
    }
  });
}

/** Evidence counts by status for an opportunity (used by validation summaries). */
export async function evidenceStats(ctx: AuthContext, opportunityId?: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<{ status: EvidenceStatus; count: number }>(
      `select evidence_status as status, count(*)::int as count from public.opportunity_evidence
        where organization_id = $1 and ($2::uuid is null or opportunity_id = $2) group by 1`,
      [ctx.orgId, opportunityId ?? null],
    ),
  );
}

// ---------------------------------------------------------------------------
// Research documents
// ---------------------------------------------------------------------------
export interface ResearchDocument {
  id: string;
  title: string;
  opportunityId: string | null;
  opportunityTitle: string | null;
  docType: string;
  status: string;
  content: string;
  authorName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const DOC_COLUMNS = `d.id, d.title, d.opportunity_id as "opportunityId", o.title as "opportunityTitle", d.doc_type as "docType",
  d.status, d.content, coalesce(u.full_name, u.email) as "authorName", d.created_at as "createdAt", d.updated_at as "updatedAt"`;
const DOC_FROM = `from public.research_documents d left join public.opportunities o on o.id = d.opportunity_id left join public.users u on u.id = d.author_id`;

export async function listResearchDocuments(ctx: AuthContext, opportunityId?: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<ResearchDocument>(
      `select ${DOC_COLUMNS} ${DOC_FROM} where d.organization_id = $1 and ($2::uuid is null or d.opportunity_id = $2) order by d.updated_at desc limit 300`,
      [ctx.orgId, opportunityId ?? null],
    ),
  );
}

export async function getResearchDocument(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  const row = await asUser(ctx, (tx) => one<ResearchDocument>(tx, `select ${DOC_COLUMNS} ${DOC_FROM} where d.id = $1 and d.organization_id = $2`, [id, ctx.orgId]));
  if (!row) throw notFound("Research document");
  return row;
}

export async function saveResearchDocument(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(researchDocumentSchema, input);
  return asUser(ctx, async (tx) => {
    if (d.opportunityId) {
      const o = await one(tx, `select 1 from public.opportunities where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId]);
      if (!o) throw notFound("Opportunity");
    }
    if (id) {
      parse(uuid, id);
      const before = await one<{ status: string }>(tx, `select status from public.research_documents where id = $1 and organization_id = $2`, [id, ctx.orgId]);
      if (!before) throw notFound("Research document");
      await tx.query(
        `update public.research_documents set title=$3, opportunity_id=$4, doc_type=$5, status=$6, content=$7 where id=$1 and organization_id=$2`,
        [id, ctx.orgId, d.title, d.opportunityId, d.docType, d.status, d.content],
      );
      await audit(tx, ctx, {
        action: "research_document.updated", entityType: "research_document", entityId: id, summary: `Updated research document "${d.title}"`,
        changes: before.status !== d.status ? { status: { from: before.status, to: d.status } } : null,
      });
      return { id };
    }
    const row = await one<{ id: string }>(
      tx,
      `insert into public.research_documents (organization_id, opportunity_id, title, doc_type, status, content, author_id)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [ctx.orgId, d.opportunityId, d.title, d.docType, d.status, d.content, ctx.userId],
    );
    await audit(tx, ctx, { action: "research_document.created", entityType: "research_document", entityId: row!.id, summary: `Created research document "${d.title}"` });
    return row!;
  });
}
