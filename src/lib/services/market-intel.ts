/**
 * Competitive intelligence and the customer problem database — services.
 *
 * Competitors: one profile per organization, linked to many opportunities and
 * ventures. Profile fields are ANALYSIS; competitor_observations hold what a
 * source says (observed, with a source URL) separately from analysis.
 * Customer problems: segment, frequency, severity, workaround, spend,
 * willingness to pay, alternatives, evidence quality and validation status,
 * linked to opportunities, ventures, experiments, evidence and findings.
 * Frequency and severity stay "unknown" until someone records them.
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse } from "./base";

const optText = (n: number) => z.string().trim().max(n).optional().transform((v) => v || null);
const optUuid = uuid.optional().or(z.literal("")).transform((v) => v || null);
const optUrl = z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i, "Must be an http(s) URL").optional().or(z.literal("")).transform((v) => v || null);

// ---------------------------------------------------------------------------
// Competitors
// ---------------------------------------------------------------------------
export interface CompetitorProfileRow {
  id: string; name: string; website: string | null; description: string | null; products: string | null; targetCustomers: string | null; pricing: string | null;
  positioning: string | null; channels: string | null; strengths: string | null; weaknesses: string | null; complaints: string | null; differentiation: string | null;
  lastResearchedAt: Date | null; updatedAt: Date; opportunities: number; ventures: number; observed: number; analysis: number;
}
const PROFILE_SELECT = `select p.id, p.name, p.website, p.description, p.products, p.target_customers as "targetCustomers", p.pricing, p.positioning, p.channels,
  p.strengths, p.weaknesses, p.complaints, p.differentiation, p.last_researched_at as "lastResearchedAt", p.updated_at as "updatedAt",
  (select count(*)::int from public.competitor_links l where l.competitor_id = p.id and l.opportunity_id is not null) as opportunities,
  (select count(*)::int from public.competitor_links l where l.competitor_id = p.id and l.venture_id is not null) as ventures,
  (select count(*)::int from public.competitor_observations ob where ob.competitor_id = p.id and ob.kind = 'observed') as observed,
  (select count(*)::int from public.competitor_observations ob where ob.competitor_id = p.id and ob.kind = 'analysis') as analysis
  from public.competitor_profiles p`;

export async function listCompetitorProfiles(ctx: AuthContext): Promise<CompetitorProfileRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<CompetitorProfileRow>(`${PROFILE_SELECT} where p.organization_id = $1 order by p.name limit 500`, [ctx.orgId]));
}

export async function getCompetitorProfile(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const profile = await one<CompetitorProfileRow>(tx, `${PROFILE_SELECT} where p.id = $1 and p.organization_id = $2`, [id, ctx.orgId]);
    if (!profile) throw notFound("Competitor");
    const links = await tx.query<{ id: string; opportunityId: string | null; ventureId: string | null; title: string; relationship: string }>(
      `select l.id, l.opportunity_id as "opportunityId", l.venture_id as "ventureId", coalesce(o.title, v.name) as title, l.relationship
         from public.competitor_links l left join public.opportunities o on o.id = l.opportunity_id left join public.ventures v on v.id = l.venture_id
        where l.competitor_id = $1 order by l.created_at`, [id]);
    const observations = await tx.query<{ id: string; kind: string; aspect: string; statement: string; sourceUrl: string | null; simulated: boolean; observedAt: Date; createdByName: string | null }>(
      `select ob.id, ob.kind, ob.aspect, ob.statement, ob.source_url as "sourceUrl", ob.simulated, ob.observed_at as "observedAt", coalesce(u.full_name, u.email) as "createdByName"
         from public.competitor_observations ob left join public.users u on u.id = ob.created_by where ob.competitor_id = $1 order by ob.kind, ob.observed_at desc limit 200`, [id]);
    return { profile, links, observations };
  });
}

const profileSchema = z.object({
  name: z.string().trim().min(1).max(160),
  website: optUrl,
  description: optText(5000), products: optText(2000), targetCustomers: optText(2000), pricing: optText(2000), positioning: optText(2000),
  channels: optText(2000), strengths: optText(2000), weaknesses: optText(2000), complaints: optText(2000), differentiation: optText(2000),
});

export async function saveCompetitorProfile(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  if (id) parse(uuid, id);
  const d = parse(profileSchema, input);
  return asUser(ctx, async (tx) => {
    const vals = [d.name, d.name.toLowerCase(), d.website, d.description, d.products, d.targetCustomers, d.pricing, d.positioning, d.channels, d.strengths, d.weaknesses, d.complaints, d.differentiation];
    if (id) {
      const r = await one<{ id: string }>(tx,
        `update public.competitor_profiles set name = $3, normalized_name = $4, website = $5, description = $6, products = $7, target_customers = $8, pricing = $9,
                positioning = $10, channels = $11, strengths = $12, weaknesses = $13, complaints = $14, differentiation = $15, last_researched_at = now()
          where id = $1 and organization_id = $2 returning id`, [id, ctx.orgId, ...vals]);
      if (!r) throw notFound("Competitor");
      await audit(tx, ctx, { action: "competitor.updated", entityType: "competitor_profile", entityId: id, summary: `Updated competitor analysis for ${d.name}` });
      return r;
    }
    const dupe = await one(tx, `select 1 from public.competitor_profiles where organization_id = $1 and normalized_name = $2`, [ctx.orgId, d.name.toLowerCase()]);
    if (dupe) throw validationError("A competitor with this name already exists.", { name: ["Already exists"] });
    const r = await one<{ id: string }>(tx,
      `insert into public.competitor_profiles (organization_id, name, normalized_name, website, description, products, target_customers, pricing, positioning, channels, strengths, weaknesses, complaints, differentiation, last_researched_at, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),$15) returning id`, [ctx.orgId, ...vals, ctx.userId]);
    await audit(tx, ctx, { action: "competitor.created", entityType: "competitor_profile", entityId: r!.id, summary: `Added competitor ${d.name}` });
    return r!;
  });
}

const linkSchema = z.object({ opportunityId: optUuid, ventureId: optUuid, relationship: z.enum(["direct", "indirect", "alternative", "status_quo"]).default("direct") })
  .refine((v) => !!v.opportunityId !== !!v.ventureId, { message: "Choose one opportunity or one venture", path: ["opportunityId"] });

export async function linkCompetitor(ctx: AuthContext, competitorId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, competitorId);
  const d = parse(linkSchema, input);
  await asUser(ctx, async (tx) => {
    const p = await one<{ name: string }>(tx, `select name from public.competitor_profiles where id = $1 and organization_id = $2`, [competitorId, ctx.orgId]);
    if (!p) throw notFound("Competitor");
    await tx.query(`insert into public.competitor_links (organization_id, competitor_id, opportunity_id, venture_id, relationship, created_by) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
      [ctx.orgId, competitorId, d.opportunityId, d.ventureId, d.relationship, ctx.userId]);
    await audit(tx, ctx, { action: "competitor.linked", entityType: d.opportunityId ? "opportunity" : "venture", entityId: d.opportunityId ?? d.ventureId, summary: `Linked competitor ${p.name}` });
  });
}

const observationSchema = z.object({
  kind: z.enum(["observed", "analysis"]),
  aspect: z.enum(["product", "pricing", "customers", "positioning", "channels", "strength", "weakness", "complaint", "differentiation", "other"]),
  statement: z.string().trim().min(3).max(2000),
  sourceUrl: optUrl,
}).refine((v) => v.kind !== "observed" || !!v.sourceUrl, { message: "An observed fact needs its source URL; otherwise record it as analysis", path: ["sourceUrl"] });

export async function addCompetitorObservation(ctx: AuthContext, competitorId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, competitorId);
  const d = parse(observationSchema, input);
  return asUser(ctx, async (tx) => {
    const p = await one<{ name: string }>(tx, `select name from public.competitor_profiles where id = $1 and organization_id = $2`, [competitorId, ctx.orgId]);
    if (!p) throw notFound("Competitor");
    const r = await one<{ id: string }>(tx, `insert into public.competitor_observations (organization_id, competitor_id, kind, aspect, statement, source_url, created_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [ctx.orgId, competitorId, d.kind, d.aspect, d.statement, d.sourceUrl, ctx.userId]);
    await tx.query(`update public.competitor_profiles set last_researched_at = now() where id = $1`, [competitorId]);
    await audit(tx, ctx, { action: "competitor.observation", entityType: "competitor_profile", entityId: competitorId, summary: `Recorded ${d.kind} (${d.aspect}) for ${p.name}` });
    return r!;
  });
}

// ---------------------------------------------------------------------------
// Customer problems
// ---------------------------------------------------------------------------
export interface ProblemRow {
  id: string; segment: string; description: string; personas: string[]; frequency: string; severity: string; severityEvidence: string | null; workaround: string | null;
  existingSpend: string | null; wtpEvidence: string | null; alternatives: string | null; evidenceQuality: string; validationStatus: string; validatedByName: string | null;
  source: string; researchRunId: string | null; createdAt: Date; links: { kind: string; id: string; title: string | null }[];
}
const PROBLEM_SELECT = `select p.id, p.segment, p.description, p.personas, p.frequency, p.severity, p.severity_evidence as "severityEvidence", p.workaround,
  p.existing_spend as "existingSpend", p.wtp_evidence as "wtpEvidence", p.alternatives, p.evidence_quality as "evidenceQuality", p.validation_status as "validationStatus",
  coalesce(vu.full_name, vu.email) as "validatedByName", p.source, p.research_run_id as "researchRunId", p.created_at as "createdAt",
  coalesce((select json_agg(json_build_object(
      'kind', case when l.opportunity_id is not null then 'opportunity' when l.venture_id is not null then 'venture' when l.experiment_id is not null then 'experiment'
                   when l.evidence_id is not null then 'evidence' else 'finding' end,
      'id', coalesce(l.opportunity_id, l.venture_id, l.experiment_id, l.evidence_id, l.finding_id),
      'title', coalesce(o.title, v.name, x.title, e.title, left(f.statement, 120))) order by l.created_at)
    from public.customer_problem_links l left join public.opportunities o on o.id = l.opportunity_id left join public.ventures v on v.id = l.venture_id
    left join public.validation_experiments x on x.id = l.experiment_id left join public.opportunity_evidence e on e.id = l.evidence_id left join public.research_findings f on f.id = l.finding_id
    where l.problem_id = p.id), '[]'::json) as links
  from public.customer_problems p left join public.users vu on vu.id = p.validated_by`;

export async function listProblems(ctx: AuthContext, filter: { subjectId?: string } = {}): Promise<ProblemRow[]> {
  authorize(ctx, "workspace.read");
  if (filter.subjectId) parse(uuid, filter.subjectId);
  return asUser(ctx, (tx) => tx.query<ProblemRow>(
    `${PROBLEM_SELECT} where p.organization_id = $1 and ($2::uuid is null or exists (select 1 from public.customer_problem_links l where l.problem_id = p.id and (l.opportunity_id = $2 or l.venture_id = $2)))
      order by p.validation_status = 'validated' desc, p.created_at desc limit 300`, [ctx.orgId, filter.subjectId ?? null]));
}

const problemSchema = z.object({
  segment: z.string().trim().min(2).max(300),
  description: z.string().trim().min(10).max(2000),
  personas: z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : (v ?? "").split(",")).map((t) => t.trim()).filter(Boolean).slice(0, 10)),
  frequency: z.enum(["daily", "weekly", "monthly", "occasional", "unknown"]).default("unknown"),
  severity: z.enum(["low", "medium", "high", "unknown"]).default("unknown"),
  severityEvidence: optText(2000), workaround: optText(2000), existingSpend: optText(1000), wtpEvidence: optText(2000), alternatives: optText(2000),
  evidenceQuality: z.enum(["none", "weak", "moderate", "strong"]).default("none"),
  validationStatus: z.enum(["unvalidated", "partially_validated", "validated", "invalidated"]).default("unvalidated"),
  opportunityId: optUuid, ventureId: optUuid,
});

export async function saveProblem(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  if (id) parse(uuid, id);
  const d = parse(problemSchema, input);
  return asUser(ctx, async (tx) => {
    const deciding = d.validationStatus === "validated" || d.validationStatus === "invalidated";
    const vals = [d.segment, d.description, d.personas, d.frequency, d.severity, d.severityEvidence, d.workaround, d.existingSpend, d.wtpEvidence, d.alternatives, d.evidenceQuality, d.validationStatus];
    let problemId = id;
    if (id) {
      const cur = await one<{ validationStatus: string }>(tx, `select validation_status as "validationStatus" from public.customer_problems where id = $1 and organization_id = $2`, [id, ctx.orgId]);
      if (!cur) throw notFound("Problem");
      const changed = cur.validationStatus !== d.validationStatus;
      await tx.query(
        `update public.customer_problems set segment = $3, description = $4, personas = $5, frequency = $6, severity = $7, severity_evidence = $8, workaround = $9, existing_spend = $10,
                wtp_evidence = $11, alternatives = $12, evidence_quality = $13, validation_status = $14,
                validated_by = case when $15 then (case when $16 then $17::uuid else validated_by end) else null end,
                validated_at = case when $15 then (case when $16 then now() else validated_at end) else null end
          where id = $1 and organization_id = $2`, [id, ctx.orgId, ...vals, deciding, changed, ctx.userId]);
      await audit(tx, ctx, { action: "problem.updated", entityType: "customer_problem", entityId: id, summary: `Updated customer problem (${d.validationStatus.replace(/_/g, " ")})` });
    } else {
      const r = await one<{ id: string }>(tx,
        `insert into public.customer_problems (organization_id, segment, description, personas, frequency, severity, severity_evidence, workaround, existing_spend, wtp_evidence, alternatives,
                                               evidence_quality, validation_status, validated_by, validated_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) returning id`,
        [ctx.orgId, ...vals, deciding ? ctx.userId : null, deciding ? new Date() : null, ctx.userId]);
      problemId = r!.id;
      await audit(tx, ctx, { action: "problem.created", entityType: "customer_problem", entityId: problemId, summary: `Recorded customer problem for ${d.segment}` });
    }
    for (const [col, v] of [["opportunity_id", d.opportunityId], ["venture_id", d.ventureId]] as const) {
      if (!v) continue;
      await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, ${col}, created_by) values ($1,$2,$3,$4) on conflict do nothing`, [ctx.orgId, problemId, v, ctx.userId]);
    }
    return { id: problemId! };
  });
}

const problemLinkSchema = z.object({ kind: z.enum(["opportunity", "venture", "experiment", "evidence", "finding"]), id: uuid });

export async function linkProblem(ctx: AuthContext, problemId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, problemId);
  const d = parse(problemLinkSchema, input);
  const col = { opportunity: "opportunity_id", venture: "venture_id", experiment: "experiment_id", evidence: "evidence_id", finding: "finding_id" }[d.kind];
  await asUser(ctx, async (tx) => {
    if (!(await one(tx, `select 1 from public.customer_problems where id = $1 and organization_id = $2`, [problemId, ctx.orgId]))) throw notFound("Problem");
    await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, ${col}, created_by) values ($1,$2,$3,$4) on conflict do nothing`, [ctx.orgId, problemId, d.id, ctx.userId]);
    await audit(tx, ctx, { action: "problem.linked", entityType: "customer_problem", entityId: problemId, summary: `Linked problem to ${d.kind}` });
  });
}
