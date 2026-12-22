/**
 * Agent operating system — tool implementations (server only).
 *
 * Every tool runs inside the worker's service transaction but is scoped to
 * the mission's organization and subject by its own WHERE clauses. Tools read
 * records or compute drafts; none writes, contacts anyone or spends money.
 * External tools in the registry have NO implementation here on purpose.
 */
import type { Queryable } from "@/lib/db/types";
import { recommendDecision } from "@/lib/intelligence/decision";
import { decisionInput } from "@/lib/services/decisions";
import { draftCandidateDecision, type CandidateIntelligence } from "@/lib/discovery/candidates";
import type { Assessment } from "@/lib/market/assessment";

export interface ToolScope { orgId: string; opportunityId: string | null; ventureId: string | null; candidateId?: string | null }
type ToolImpl = (tx: Queryable, s: ToolScope, input: Record<string, unknown>) => Promise<Record<string, unknown>>;

/** A venture's facts about evidence and research live on the opportunity it came from. */
async function opportunityOf(tx: Queryable, s: ToolScope): Promise<string | null> {
  if (s.opportunityId) return s.opportunityId;
  if (!s.ventureId) return null;
  const r = await tx.query<{ id: string | null }>(`select opportunity_id as id from public.ventures where id = $1 and organization_id = $2`, [s.ventureId, s.orgId]);
  return r[0]?.id ?? null;
}

async function ventureOf(tx: Queryable, s: ToolScope): Promise<string | null> {
  if (s.ventureId) return s.ventureId;
  if (!s.opportunityId) return null;
  const r = await tx.query<{ id: string }>(`select id from public.ventures where opportunity_id = $1 and organization_id = $2 order by created_at limit 1`, [s.opportunityId, s.orgId]);
  return r[0]?.id ?? null;
}

/**
 * Evidence index for grounding model reasoning: the records a model may cite,
 * each with a stable reference. Simulated findings are listed (so a citation
 * of one can be caught) but flagged.
 */
export async function evidenceIndex(tx: Queryable, s: ToolScope) {
  const opp = await opportunityOf(tx, s);
  const ev = opp ? await tx.query<{ id: string; title: string; status: string; sourced: boolean }>(
    `select id, title, evidence_status as status, source_url is not null as sourced from public.opportunity_evidence
      where organization_id = $1 and opportunity_id = $2 order by collected_at desc, id limit 40`, [s.orgId, opp]) : [];
  const fi = await tx.query<{ id: string; title: string; status: string; sourced: boolean; simulated: boolean }>(
    `select f.id, left(f.statement, 200) as title, f.classification as status, f.source_url is not null as sourced, f.simulated
       from public.research_findings f join public.research_runs r on r.id = f.run_id
      where f.organization_id = $1 and (($2::uuid is not null and (f.opportunity_id = $2 or r.opportunity_id = $2)) or ($3::uuid is not null and r.venture_id = $3))
      order by f.collected_at desc, f.id limit 40`, [s.orgId, opp, s.ventureId]);
  return [
    ...ev.map((e) => ({ ref: `evidence:${e.id}`, kind: "evidence" as const, title: e.title, status: e.status, sourced: e.sourced, simulated: false })),
    ...fi.map((f) => ({ ref: `finding:${f.id}`, kind: "finding" as const, title: f.title, status: f.status, sourced: f.sourced, simulated: f.simulated })),
  ];
}

interface CandidateRow { id: string; title: string; status: string; industry: string | null; intelligence: CandidateIntelligence | null; findingIds: string[]; signalStatus: string | null; preliminary: Record<string, unknown> | null }
async function candidateOf(tx: Queryable, s: ToolScope): Promise<CandidateRow | null> {
  if (!s.candidateId) return null;
  return (await tx.query<CandidateRow>(
    `select c.id, c.title, c.status, c.industry, c.intelligence, c.finding_ids as "findingIds", g.status as "signalStatus", c.preliminary_score as preliminary
       from public.research_candidates c left join public.discovery_signals g on g.id = c.discovery_signal_id
      where c.id = $1 and c.organization_id = $2`, [s.candidateId, s.orgId]))[0] ?? null;
}
const noCandidate = { missing: true, note: "No discovery candidate linked" };

/** The candidate's latest stored assessment (computed by the worker from public data and sourced evidence). */
async function assessmentOf(tx: Queryable, s: ToolScope): Promise<{ version: number; createdAt: string; a: Assessment } | null> {
  if (!s.candidateId) return null;
  const r = (await tx.query<{ version: number; createdAt: string; a: Assessment }>(
    `select a.version, a.created_at::text as "createdAt", a.assessment as a from public.research_candidates c join public.opportunity_assessments a on a.id = c.latest_assessment_id
      where c.id = $1 and c.organization_id = $2`, [s.candidateId, s.orgId]))[0];
  return r ?? null;
}
const notAssessed = { assessed: false, note: "The candidate has not been assessed yet; every market, demand and sizing figure is unknown." };
const factOut = (f: { value: unknown; basis: string; label: string; sources?: { label: string; url: string }[] }) => ({ value: f.value, basis: f.basis, label: f.label, sources: (f.sources ?? []).slice(0, 3) });

const IMPLS: Record<string, ToolImpl> = {
  async "candidate.read"(tx, s) {
    const c = await candidateOf(tx, s);
    if (!c?.intelligence) return noCandidate;
    const i = c.intelligence;
    return { title: c.title, status: c.status, industry: i.industryLabel, problemStatement: i.problemStatement, targetCustomer: i.targetCustomer, independentSources: i.independentSources,
      signalTypes: i.signalTypes, missingInformation: i.missingInformation, keyAssumptions: i.keyAssumptions, majorRisks: i.majorRisks, preliminaryScore: c.preliminary, labels: i.labels };
  },

  async "candidate.evidence"(tx, s) {
    const c = await candidateOf(tx, s);
    if (!c) return noCandidate;
    const rows = await tx.query<{ id: string; provider: string; classification: string; sourceUrl: string | null; simulated: boolean; origin: string | null; verified: boolean; quarantined: boolean }>(
      `select f.id, f.provider, f.classification, f.source_url as "sourceUrl", f.simulated, i.origin, f.promoted_evidence_id is not null as verified,
              coalesce('possible_prompt_injection' = any(i.flags), false) as quarantined
         from public.research_findings f left join public.discovery_items i on i.id = f.discovery_item_id
        where f.organization_id = $1 and f.id = any($2::uuid[])`, [s.orgId, c.findingIds]);
    const real = rows.filter((r) => !r.simulated && !r.quarantined);
    const byConnector: Record<string, number> = {};
    for (const r of real) byConnector[r.provider] = (byConnector[r.provider] ?? 0) + 1;
    return { findings: real.length, sourced: real.filter((r) => r.sourceUrl).length, independentOrigins: new Set(real.map((r) => r.origin ?? r.sourceUrl)).size,
      promotedByPeople: real.filter((r) => r.verified).length, simulatedExcluded: rows.filter((r) => r.simulated).length, quarantinedExcluded: rows.filter((r) => r.quarantined).length, byConnector,
      quotes: (c.intelligence?.supportingEvidence ?? []).slice(0, 5).map((e) => ({ quote: e.quote, url: e.url, source: e.connectorId })) };
  },

  async "candidate.market"(tx, s) {
    const c = await candidateOf(tx, s);
    if (!c?.intelligence) return noCandidate;
    const m = c.intelligence.marketAttractiveness;
    return { frequency: m.frequency, independentSources: m.independentSources, severity: m.severity, existingSpending: m.existingSpending, willingnessToPay: m.willingnessToPay,
      marketSize: m.marketSize, competitiveIntensity: m.competitiveIntensity, validation: m.validation, segment: c.intelligence.targetCustomer, alternatives: c.intelligence.alternatives };
  },

  async "candidate.competitors"(tx, s) {
    const c = await candidateOf(tx, s);
    if (!c?.intelligence) return noCandidate;
    const names = c.intelligence.competitors;
    const profiles = names.length ? await tx.query<{ name: string; observations: number }>(
      `select p.name, (select count(*)::int from public.competitor_observations o where o.competitor_id = p.id and o.kind = 'observed') as observations
         from public.competitor_profiles p where p.organization_id = $1 and p.normalized_name = any($2::text[]) order by p.name`, [s.orgId, names.map((n) => n.toLowerCase())]) : [];
    const r = await assessmentOf(tx, s);
    const l = r?.a.landscape;
    return { competitors: names.map((n) => ({ name: n, observations: profiles.find((p) => p.name.toLowerCase() === n.toLowerCase())?.observations ?? 0 })), alternatives: c.intelligence.alternatives,
      landscape: l ? { direct: l.direct.map((d) => ({ name: d.name, type: d.type, complaints: d.complaints.length, pricing: d.pricing.length, publicRevenue: d.publicRevenue ? { revenueUsd: d.publicRevenue.revenueUsd, fiscalYear: d.publicRevenue.fiscalYear } : null })),
        indirect: l.indirect, substitutes: l.substitutes, pricing: { low: l.pricing.lowUsdPerYear, high: l.pricing.highUsdPerYear, comparable: l.pricing.comparable, basis: l.pricing.basis },
        underserved: l.underservedSegments, differentiation: l.differentiation.map((x) => ({ opportunity: x.opportunity, basis: x.basis })), visibility: l.visibility, researchDates: l.researchDates } : null };
  },

  async "candidate.assess"(tx, s) {
    const c = await candidateOf(tx, s);
    if (!c?.intelligence) return noCandidate;
    const i = c.intelligence;
    const verified = (await tx.query<{ n: number }>(`select count(*)::int as n from public.research_findings where organization_id = $1 and id = any($2::uuid[]) and promoted_evidence_id is not null`, [s.orgId, c.findingIds]))[0].n;
    const newest = i.supportingEvidence.map((e) => e.publishedAt).filter((d): d is string => !!d).sort().pop() ?? null;
    const d = draftCandidateDecision({
      independentSources: i.independentSources, evidenceGrade: i.evidenceQuality.grade, severity: i.marketAttractiveness.severity.level,
      spendingOrWtpKnown: i.marketAttractiveness.existingSpending.value != null || i.marketAttractiveness.willingnessToPay.value != null,
      segmentKnown: !!i.targetCustomer, verifiedEvidence: verified, validationResults: 0, newestEvidenceAt: newest, stillQualifies: c.signalStatus !== "emerging",
    });
    const r = await assessmentOf(tx, s);
    const p = r?.a.priority;
    return { ...d, draftOnly: true, verifiedEvidence: verified,
      tier: p ? { tier: p.tier, label: p.label, why: p.why, missing: p.missing.slice(0, 6), experiment: p.experiment, advanceIf: p.advanceIf, rejectIf: p.rejectIf } : null,
      commercial: r ? { band: r.a.commercial.band, indicative: r.a.commercial.indicative } : null };
  },

  async "candidate.market_data"(tx, s) {
    const r = await assessmentOf(tx, s);
    if (!r) return notAssessed;
    const m = r.a.market;
    return {
      assessed: true, version: r.version, assessedAt: r.createdAt,
      industry: { codes: m.targetIndustry.codes, fit: m.targetIndustry.mapping?.fit ?? null, reason: m.targetIndustry.reason },
      establishments: factOut(m.industrySize.establishments), employees: factOut(m.industrySize.employees), payrollUsd: factOut(m.industrySize.annualPayrollUsd),
      potentialCustomers: factOut(m.potentialCustomers), growthPct: factOut(m.growth.establishmentsPct), fragmentation: factOut(m.fragmentation),
      federalObligationsUsd: factOut(m.existingExpenditure.federalObligationsUsd), privateSpend: factOut(m.existingExpenditure.privateSpend), regulations: factOut(m.regulations),
      technologyAdoption: factOut(m.technologyAdoption), sources: m.sources.map((p) => ({ dataset: p.dataset, vintage: p.vintage, url: p.url, retrievedAt: p.retrievedAt })), gaps: m.gaps,
    };
  },

  async "candidate.demand"(tx, s) {
    const r = await assessmentOf(tx, s);
    if (!r) return notAssessed;
    const d = r.a.demand;
    const q = (xs: { text: string; url: string }[]) => xs.slice(0, 3).map((x) => ({ text: x.text, url: x.url }));
    return {
      assessed: true, version: r.version, score: { points: d.score.points, max: d.score.max, band: d.score.band, caveat: d.score.caveat, tiers: d.score.tiers.map((t) => ({ key: t.key, met: t.met, basis: t.basis })) },
      complaintVsIntent: d.complaintVsIntent, severity: { origins: d.severity.origins, level: d.severity.level, quotes: q(d.severity.quotes) },
      workarounds: { origins: d.workarounds.origins, named: d.workarounds.named, quotes: q(d.workarounds.quotes) }, switchingCosts: { origins: d.switchingCosts.origins, basis: d.switchingCosts.basis },
      urgency: { origins: d.urgency.origins, regulatoryDocuments: d.urgency.regulatoryDocuments }, willingnessToPay: { statements: d.willingnessToPay.statements, validated: d.willingnessToPay.validated, basis: d.willingnessToPay.basis, quotes: q(d.willingnessToPay.quotes) },
      buyerIdentity: d.buyerIdentity, purchaseProcess: { basis: d.purchaseProcess.basis, quotes: q(d.purchaseProcess.quotes) }, alternatives: d.alternatives,
    };
  },

  async "candidate.sizing"(tx, s) {
    const r = await assessmentOf(tx, s);
    if (!r) return notAssessed;
    const z = r.a.sizing;
    return {
      assessed: true, version: r.version, profile: r.a.profileLabel, method: z.method, customers: { total: factOut(z.customers.total), serviceable: factOut(z.customers.serviceable) },
      acv: z.acv, tamUsd: factOut(z.tamUsd), samUsd: factOut(z.samUsd), somScenarios: z.somScenarios, grossMargin: z.grossMargin,
      acquisitionDifficulty: z.acquisitionDifficulty, timeToFirstRevenue: z.timeToFirstRevenue, capitalRequirements: z.capitalRequirements, operationalComplexity: z.operationalComplexity, caveats: z.caveats,
      commercial: { band: r.a.commercial.band, indicative: r.a.commercial.indicative, evidenceBased: r.a.commercial.dimensions.filter((x) => x.basis === "evidence" || x.basis === "published_data").length },
    };
  },

  async "subject.read"(tx, s) {
    if (s.opportunityId) {
      const r = (await tx.query<{ title: string; stage: string; problemStatement: string | null; targetCustomer: string | null }>(
        `select title, stage, problem_statement as "problemStatement", target_customer as "targetCustomer" from public.opportunities where id = $1 and organization_id = $2`, [s.opportunityId, s.orgId]))[0];
      return r ? { type: "opportunity", ...r } : { missing: true };
    }
    const v = (await tx.query<{ title: string; stage: string; targetCustomer: string | null }>(
      `select name as title, status as stage, target_customer as "targetCustomer" from public.ventures where id = $1 and organization_id = $2`, [s.ventureId, s.orgId]))[0];
    return v ? { type: "venture", ...v } : { missing: true };
  },

  async "evidence.summary"(tx, s) {
    const opp = await opportunityOf(tx, s);
    if (!opp) return { total: 0, sourced: 0, verified: 0, byStatus: {}, note: "No opportunity linked" };
    const rows = await tx.query<{ status: string; n: number; sourced: number }>(
      `select evidence_status as status, count(*)::int as n, count(source_url)::int as sourced
         from public.opportunity_evidence where organization_id = $1 and opportunity_id = $2 group by evidence_status`, [s.orgId, opp]);
    const byStatus = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    return { total: rows.reduce((a, r) => a + r.n, 0), sourced: rows.reduce((a, r) => a + r.sourced, 0), verified: byStatus.verified_fact ?? 0, byStatus };
  },

  async "research.findings"(tx, s) {
    const opp = await opportunityOf(tx, s);
    const rows = await tx.query<{ simulated: boolean; stance: string; n: number }>(
      `select f.simulated, f.stance, count(*)::int as n
         from public.research_findings f join public.research_runs r on r.id = f.run_id
        where f.organization_id = $1 and (($2::uuid is not null and (f.opportunity_id = $2 or r.opportunity_id = $2)) or ($3::uuid is not null and r.venture_id = $3))
        group by f.simulated, f.stance`, [s.orgId, opp, s.ventureId]);
    const real = rows.filter((r) => !r.simulated);
    const stance = (k: string) => real.filter((r) => r.stance === k).reduce((a, r) => a + r.n, 0);
    return { real: real.reduce((a, r) => a + r.n, 0), simulated: rows.filter((r) => r.simulated).reduce((a, r) => a + r.n, 0), supporting: stance("supporting"), contradicting: stance("contradicting"), neutral: stance("neutral") };
  },

  async "competitors.list"(tx, s) {
    const rows = await tx.query<{ id: string; name: string; relationship: string; observations: number }>(
      `select p.id, p.name, l.relationship, (select count(*)::int from public.competitor_observations o where o.competitor_id = p.id and o.kind = 'observed') as observations
         from public.competitor_links l join public.competitor_profiles p on p.id = l.competitor_id
        where l.organization_id = $1 and (($2::uuid is not null and l.opportunity_id = $2) or ($3::uuid is not null and l.venture_id = $3))
        order by p.name limit 50`, [s.orgId, s.opportunityId, s.ventureId]);
    const seen = new Set<string>();
    return { competitors: rows.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))) };
  },

  async "venture.product"(tx, s) {
    const v = await ventureOf(tx, s);
    if (!v) return { projects: 0, tasksTotal: 0, tasksDone: 0, blocked: 0, launchReady: null, launchScore: null, note: "No venture linked" };
    const t = (await tx.query<{ projects: number; total: number; done: number; blocked: number }>(
      `select (select count(*)::int from public.venture_projects where organization_id = $1 and venture_id = $2) as projects,
              count(*)::int as total, count(*) filter (where status = 'done')::int as done, count(*) filter (where status = 'blocked')::int as blocked
         from public.project_tasks where organization_id = $1 and venture_id = $2 and status <> 'cancelled'`, [s.orgId, v]))[0];
    const l = (await tx.query<{ launchReady: boolean; score: number }>(
      `select launch_ready as "launchReady", score::float8 as score from public.launch_assessments where organization_id = $1 and venture_id = $2 order by version desc limit 1`, [s.orgId, v]))[0];
    return { projects: t.projects, tasksTotal: t.total, tasksDone: t.done, blocked: t.blocked, launchReady: l?.launchReady ?? null, launchScore: l?.score ?? null };
  },

  async "venture.gtm"(tx, s) {
    const v = await ventureOf(tx, s);
    if (!v) return { hasPlan: false, channels: 0, revenueModels: 0, experiments: 0, experimentsWithResults: 0, experimentsByStatus: {}, note: "No venture linked" };
    const r = (await tx.query<{ hasPlan: boolean; channels: number; revenueModels: number }>(
      `select exists (select 1 from public.gtm_plans where organization_id = $1 and venture_id = $2) as "hasPlan",
              (select count(*)::int from public.channel_assessments where organization_id = $1 and venture_id = $2) as channels,
              (select count(*)::int from public.revenue_models where organization_id = $1 and venture_id = $2) as "revenueModels"`, [s.orgId, v]))[0];
    const e = await tx.query<{ status: string; n: number; results: number }>(
      `select status, count(*)::int as n, count(results)::int as results from public.growth_experiments where organization_id = $1 and venture_id = $2 group by status`, [s.orgId, v]);
    return { ...r, experiments: e.reduce((a, x) => a + x.n, 0), experimentsWithResults: e.reduce((a, x) => a + x.results, 0), experimentsByStatus: Object.fromEntries(e.map((x) => [x.status, x.n])) };
  },

  async "decision.recommend"(tx, s) {
    const subject = s.opportunityId ? { type: "opportunity" as const, id: s.opportunityId } : { type: "venture" as const, id: s.ventureId! };
    const { input } = await decisionInput(tx, s.orgId, subject);
    const r = recommendDecision(input);
    return {
      decision: r.decision, confidence: r.confidence, requiresApproval: r.requiresApproval, summary: r.explanation.summary, nextAction: r.explanation.nextAction,
      missing: r.explanation.missing, ...r.basis, draftOnly: true,
    };
  },
};

export const implementedTools = () => Object.keys(IMPLS);

export async function runTool(tx: Queryable, key: string, scope: ToolScope, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const impl = IMPLS[key];
  if (!impl) throw new Error(`Tool ${key} has no implementation`);
  return impl(tx, scope, input);
}
