import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { optionLabel, VENTURE_STATUSES, type VentureStatus } from "@/lib/domain/constants";
import { documentSchema, uuid, ventureSchema, type VentureInput } from "@/lib/validation/schemas";
import { asUser, audit, authorize, diff, monthStartUtc, one, parse, type Queryable } from "./base";

export interface Venture {
  id: string;
  name: string;
  description: string | null;
  opportunityId: string | null;
  opportunityTitle: string | null;
  businessModel: string | null;
  targetCustomer: string | null;
  industry: string | null;
  status: VentureStatus;
  productStage: string;
  website: string | null;
  monthlyRevenueUsd: number | null;
  monthlyOperatingCostUsd: number | null;
  customerCount: number | null;
  metricsAsOf: string | null;
  launchedAt: string | null;
  notes: string | null;
  legalEntityId: string | null;
  legalEntityName: string | null;
  ownershipNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  /** Recorded cost events attributed to this venture in the current month. */
  trackedCostThisMonthUsd: number;
}

/** Monthly profit when both sides are reported; null otherwise (never assumed). */
export function monthlyProfit(v: Pick<Venture, "monthlyRevenueUsd" | "monthlyOperatingCostUsd">): number | null {
  if (v.monthlyRevenueUsd == null || v.monthlyOperatingCostUsd == null) return null;
  return v.monthlyRevenueUsd - v.monthlyOperatingCostUsd;
}

const COLUMNS = `
  v.id, v.name, v.description, v.opportunity_id as "opportunityId", o.title as "opportunityTitle",
  v.business_model as "businessModel", v.target_customer as "targetCustomer", v.industry, v.status,
  v.product_stage as "productStage", v.website, v.monthly_revenue_usd::float8 as "monthlyRevenueUsd",
  v.monthly_operating_cost_usd::float8 as "monthlyOperatingCostUsd", v.customer_count as "customerCount",
  to_char(v.metrics_as_of, 'YYYY-MM-DD') as "metricsAsOf", to_char(v.launched_at, 'YYYY-MM-DD') as "launchedAt",
  v.notes, v.legal_entity_id as "legalEntityId", le.name as "legalEntityName", v.ownership_notes as "ownershipNotes", v.created_at as "createdAt", v.updated_at as "updatedAt",
  coalesce((select sum(c.cost_usd)::float8 from public.cost_events c where c.venture_id = v.id and c.occurred_at >= $2), 0) as "trackedCostThisMonthUsd"`;
const FROM = `from public.ventures v left join public.opportunities o on o.id = v.opportunity_id left join public.legal_entities le on le.id = v.legal_entity_id`;

export async function listVentures(ctx: AuthContext, status?: string): Promise<Venture[]> {
  authorize(ctx, "workspace.read");
  const valid = status && VENTURE_STATUSES.some((s) => s.value === status) ? status : null;
  return asUser(ctx, (tx) =>
    tx.query<Venture>(
      `select ${COLUMNS} ${FROM} where v.organization_id = $1 and ($3::text is null or v.status = $3)
        order by case v.status when 'closed' then 2 when 'paused' then 1 else 0 end, v.updated_at desc`,
      [ctx.orgId, monthStartUtc(), valid],
    ),
  );
}

async function fetchVenture(tx: Queryable, ctx: AuthContext, id: string) {
  return one<Venture>(tx, `select ${COLUMNS} ${FROM} where v.id = $1 and v.organization_id = $3`, [id, monthStartUtc(), ctx.orgId]);
}

export async function getVenture(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const venture = await fetchVenture(tx, ctx, id);
    if (!venture) throw notFound("Venture");
    const documents = await tx.query<{ id: string; title: string; docType: string; url: string | null; description: string | null; createdAt: Date }>(
      `select id, title, doc_type as "docType", url, description, created_at as "createdAt" from public.documents where venture_id = $1 order by created_at desc`,
      [id],
    );
    return { venture, documents };
  });
}

async function assertOpportunityEligible(tx: Queryable, ctx: AuthContext, opportunityId: string, ventureId?: string) {
  const o = await one<{ stage: string; title: string }>(tx, `select stage, title from public.opportunities where id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
  if (!o) throw notFound("Opportunity");
  if (!["approved", "venture_creation"].includes(o.stage)) {
    throw validationError("Only approved opportunities can become ventures. Submit the opportunity for approval first.", { opportunityId: ["Opportunity is not approved"] });
  }
  const taken = await one(tx, `select 1 from public.ventures where opportunity_id = $1 and ($2::uuid is null or id <> $2)`, [opportunityId, ventureId ?? null]);
  if (taken) throw validationError("This opportunity is already linked to a venture.");
  return o;
}

function values(d: VentureInput) {
  return [
    d.name, d.description, d.opportunityId, d.businessModel, d.targetCustomer, d.industry, d.status, d.productStage,
    d.website, d.monthlyRevenueUsd, d.monthlyOperatingCostUsd, d.customerCount, d.metricsAsOf, d.launchedAt, d.notes,
    d.legalEntityId, d.ownershipNotes,
  ];
}

export async function createVenture(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "venture.write");
  const d = parse(ventureSchema, input);
  return asUser(ctx, async (tx) => {
    let oppStage: string | null = null;
    if (d.opportunityId) oppStage = (await assertOpportunityEligible(tx, ctx, d.opportunityId)).stage;
    const row = await one<{ id: string }>(
      tx,
      `insert into public.ventures (organization_id, name, description, opportunity_id, business_model, target_customer, industry,
         status, product_stage, website, monthly_revenue_usd, monthly_operating_cost_usd, customer_count, metrics_as_of, launched_at, notes, legal_entity_id, ownership_notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::date,$15::date,$16,$17,$18,$19) returning id`,
      [ctx.orgId, ...values(d), ctx.userId],
    );
    if (d.opportunityId && oppStage === "approved") {
      await tx.query(`update public.opportunities set stage = 'venture_creation', stage_changed_at = now(), updated_by = $3 where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId, ctx.userId]);
      await audit(tx, ctx, { action: "opportunity.stage_changed", entityType: "opportunity", entityId: d.opportunityId, summary: `Opportunity moved to venture creation ("${d.name}")`, changes: { stage: { from: "approved", to: "venture_creation" } } });
    }
    await audit(tx, ctx, { action: "venture.created", entityType: "venture", entityId: row!.id, summary: `Created venture "${d.name}" (${optionLabel(VENTURE_STATUSES, d.status)})`, metadata: { opportunityId: d.opportunityId } });
    return row!;
  });
}

export async function updateVenture(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "venture.write");
  parse(uuid, id);
  const d = parse(ventureSchema, input);
  await asUser(ctx, async (tx) => {
    const before = await fetchVenture(tx, ctx, id);
    if (!before) throw notFound("Venture");
    if (d.opportunityId && d.opportunityId !== before.opportunityId) await assertOpportunityEligible(tx, ctx, d.opportunityId, id);
    await tx.query(
      `update public.ventures set name=$3, description=$4, opportunity_id=$5, business_model=$6, target_customer=$7, industry=$8,
         status=$9, product_stage=$10, website=$11, monthly_revenue_usd=$12, monthly_operating_cost_usd=$13, customer_count=$14,
         metrics_as_of=$15::date, launched_at=$16::date, notes=$17, legal_entity_id=$18, ownership_notes=$19
       where id=$1 and organization_id=$2`,
      [id, ctx.orgId, ...values(d)],
    );
    const after = await fetchVenture(tx, ctx, id);
    const changes = diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, [
      "name", "description", "opportunityId", "businessModel", "targetCustomer", "industry", "status", "productStage", "website",
      "monthlyRevenueUsd", "monthlyOperatingCostUsd", "customerCount", "metricsAsOf", "launchedAt", "notes",
      "legalEntityId", "ownershipNotes",
    ]);
    if (Object.keys(changes).length) {
      await audit(tx, ctx, {
        action: changes.status ? "venture.status_changed" : "venture.updated", entityType: "venture", entityId: id,
        summary: changes.status
          ? `Venture "${d.name}" status ${optionLabel(VENTURE_STATUSES, before.status)} → ${optionLabel(VENTURE_STATUSES, d.status)}`
          : `Updated venture "${d.name}" (${Object.keys(changes).join(", ")})`,
        changes,
      });
    }
  });
}

export async function addDocument(ctx: AuthContext, input: unknown) {
  authorize(ctx, "research.write");
  const d = parse(documentSchema, input);
  if (!d.ventureId && !d.opportunityId) throw validationError("Attach the document to a venture or opportunity.");
  await asUser(ctx, async (tx) => {
    await tx.query(
      `insert into public.documents (organization_id, venture_id, opportunity_id, title, doc_type, url, description, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [ctx.orgId, d.ventureId, d.opportunityId, d.title, d.docType, d.url, d.description, ctx.userId],
    );
    await audit(tx, ctx, { action: "document.added", entityType: d.ventureId ? "venture" : "opportunity", entityId: d.ventureId ?? d.opportunityId, summary: `Added document "${d.title}"` });
  });
}

export async function removeDocument(ctx: AuthContext, documentId: string) {
  authorize(ctx, "research.write");
  parse(uuid, documentId);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ title: string; venture_id: string | null; opportunity_id: string | null }>(
      `delete from public.documents where id = $1 and organization_id = $2 returning title, venture_id, opportunity_id`, [documentId, ctx.orgId]);
    if (!rows.length) throw notFound("Document");
    const r = rows[0];
    await audit(tx, ctx, { action: "document.removed", entityType: r.venture_id ? "venture" : "opportunity", entityId: r.venture_id ?? r.opportunity_id, summary: `Removed document "${r.title}"` });
  });
}
