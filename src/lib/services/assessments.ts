/**
 * Opportunity assessment and the ranked portfolio (Stage D) — services.
 *
 * Reads the worker's assessments, queues re-assessments, records a person's
 * assumptions and real outcomes, and proposes / applies ranking
 * calibrations. Nothing here approves a venture, contacts anyone or spends
 * money: promotion stays behind its approval, experiments are plans, and
 * outcomes are recorded only when a person (or a decision) supplies them.
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import type { Assessment, Assumptions } from "@/lib/market/assessment";
import { queueAssessment } from "@/lib/market/assessment-queue";
import { rankPortfolio, TIERS, tierLabel, type Tier } from "@/lib/market/prioritize";
import { OUTCOMES, proposeCalibration, outcomeStats, type Outcome, type OutcomeSnapshot } from "@/lib/market/feedback";
import { DIMENSIONS, PROFILES, isProfileKey, profileLabel, type DimensionKey, type ProfileKey } from "@/lib/market/profiles";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

const OPEN = ["pending_review", "research_requested"];

// ---------------------------------------------------------------------------
// Ranked portfolio
// ---------------------------------------------------------------------------
export interface PortfolioEntry {
  id: string; title: string; status: string; industry: string | null; customer: string | null; problem: string | null;
  assessed: boolean; version: number | null; assessedAt: Date | null; tier: Tier; tierLabel: string; profile: string | null;
  evidence: { demandBand: string | null; demandPoints: number; independentSources: number; grade: string | null };
  market: { potentialCustomers: number | null; basis: string | null; samUsd: number | null };
  competitors: { count: number; names: string[] };
  revenue: { acvUsd: number | null; acvSource: string | null; scenarios: { name: string; revenueUsd: number | null }[] };
  complexity: string | null; attractiveness: { band: string | null; indicative: number | null };
  risks: string[]; nextAction: string | null; missing: string[];
  duplicateOf: string | null; updatedAt: string;
  /** Ranking keys (see rankPortfolio). */
  demandPoints: number; indicative: number | null; independentSources: number;
}

interface PortfolioRow {
  id: string; title: string; status: string; industry: string | null; segment: string | null; problem: string | null; sources: number; duplicateOf: string | null;
  tier: Tier | null; commercialBand: string | null; demandBand: string | null; assessedAt: Date | null; createdAt: Date; version: number | null; profile: string | null;
  priority: Assessment["priority"] | null; customers: { value: number | null; basis: string } | null; sam: { value: number | null } | null; acv: Assessment["sizing"]["acv"] | null;
  som: Assessment["sizing"]["somScenarios"] | null; complexity: string | null; indicative: string | null; demandPoints: number | null; competitors: string[] | null; grade: string | null;
}

const PORTFOLIO_SELECT = `select c.id, c.title, c.status, c.industry, c.segment, c.problem_statement as problem, c.sources, c.duplicate_of as "duplicateOf",
  c.tier, c.commercial_band as "commercialBand", c.demand_band as "demandBand", c.assessed_at as "assessedAt", c.created_at as "createdAt", a.version, a.profile,
  a.assessment->'priority' as priority, a.assessment->'market'->'potentialCustomers' as customers, a.assessment->'sizing'->'samUsd' as sam, a.assessment->'sizing'->'acv' as acv,
  a.assessment->'sizing'->'somScenarios' as som, a.assessment->'sizing'->'operationalComplexity'->>'band' as complexity, a.assessment->'commercial'->>'indicative' as indicative,
  (a.assessment->'demand'->'score'->>'points')::int as "demandPoints", jsonb_path_query_array(a.assessment, '$.landscape.direct[*].name') as competitors,
  c.intelligence->'evidenceQuality'->>'grade' as grade
  from public.research_candidates c left join public.opportunity_assessments a on a.id = c.latest_assessment_id`;

function toEntry(r: PortfolioRow): PortfolioEntry {
  const tier: Tier = r.tier ?? "insufficient_information";
  const p = r.priority;
  return {
    id: r.id, title: r.title, status: r.status, industry: r.industry, customer: r.segment, problem: r.problem,
    assessed: r.version != null, version: r.version, assessedAt: r.assessedAt, tier, tierLabel: p?.label ?? (r.version == null ? "Not assessed yet" : tierLabel(tier)), profile: r.profile ? profileLabel(r.profile) : null,
    evidence: { demandBand: r.demandBand, demandPoints: r.demandPoints ?? 0, independentSources: r.sources, grade: r.grade },
    market: { potentialCustomers: r.customers?.value ?? null, basis: r.customers?.basis ?? null, samUsd: r.sam?.value ?? null },
    competitors: { count: r.competitors?.length ?? 0, names: (r.competitors ?? []).slice(0, 5) },
    revenue: { acvUsd: r.acv?.valueUsd ?? null, acvSource: r.acv?.source ?? null, scenarios: (r.som?.scenarios ?? []).map((s) => ({ name: s.name, revenueUsd: s.revenueUsd })) },
    complexity: r.complexity, attractiveness: { band: r.commercialBand, indicative: r.indicative != null ? Number(r.indicative) : null },
    risks: (p?.whyMayFail ?? []).slice(0, 3), nextAction: p?.experiment ?? (r.version == null ? "Wait for the assessment (public market data, demand, competition, sizing)." : null), missing: (p?.missing ?? []).slice(0, 4),
    duplicateOf: r.duplicateOf, updatedAt: new Date(r.assessedAt ?? r.createdAt).toISOString(),
    demandPoints: r.demandPoints ?? 0, indicative: r.indicative != null ? Number(r.indicative) : null, independentSources: r.sources,
  };
}

export async function getPortfolio(ctx: AuthContext, o: { includeWeak?: boolean } = {}) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const rows = await tx.query<PortfolioRow>(`${PORTFOLIO_SELECT} where c.organization_id = $1 and c.discovery_signal_id is not null and c.status = any($2::text[]) order by c.created_at desc limit 500`, [ctx.orgId, OPEN]);
    const entries = rows.map(toEntry);
    const { shown, hidden } = rankPortfolio(entries, { includeWeak: o.includeWeak });
    const byTier = Object.fromEntries(TIERS.map((x) => x.key).map((t) => [t, entries.filter((e) => e.tier === t && !e.duplicateOf).length]));
    const decided = (await tx.query<{ outcome: Outcome; n: number }>(`select outcome, count(*)::int as n from public.candidate_outcomes where organization_id = $1 and source <> 'validation' group by outcome`, [ctx.orgId]));
    return { entries: shown, hidden, byTier, total: entries.length, outcomes: Object.fromEntries(decided.map((d) => [d.outcome, d.n])) };
  });
}

// ---------------------------------------------------------------------------
// One candidate's assessment
// ---------------------------------------------------------------------------
export async function getCandidateAssessment(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const c = await one<{ id: string; title: string; status: string; assumptions: Assumptions; assumptionsUpdatedAt: Date | null; assumptionsBy: string | null; latest: string | null }>(tx,
      `select c.id, c.title, c.status, c.assumptions, c.assumptions_updated_at as "assumptionsUpdatedAt", coalesce(u.full_name, u.email) as "assumptionsBy", c.latest_assessment_id as latest
         from public.research_candidates c left join public.users u on u.id = c.assumptions_updated_by where c.id = $1 and c.organization_id = $2 and c.discovery_signal_id is not null`, [id, ctx.orgId]);
    if (!c) throw notFound("Candidate");
    const latest = c.latest ? await one<{ id: string; version: number; createdAt: Date; assessment: Assessment; inputs: Record<string, unknown> }>(tx,
      `select id, version, created_at as "createdAt", assessment, inputs from public.opportunity_assessments where id = $1`, [c.latest]) : null;
    const history = await tx.query<{ id: string; version: number; tier: Tier; commercialBand: string; demandBand: string; createdAt: Date }>(
      `select id, version, tier, commercial_band as "commercialBand", demand_band as "demandBand", created_at as "createdAt" from public.opportunity_assessments where candidate_id = $1 and organization_id = $2 order by version desc limit 20`, [id, ctx.orgId]);
    const runs = await tx.query<{ id: string; status: string; trigger: string; error: string | null; stages: Record<string, Record<string, unknown>>; createdAt: Date; finishedAt: Date | null }>(
      `select id, status, trigger, error, stages, created_at as "createdAt", finished_at as "finishedAt" from public.research_runs where candidate_id = $1 and organization_id = $2 order by created_at desc limit 5`, [id, ctx.orgId]);
    const requests = runs[0] ? await tx.query<{ url: string; title: string | null; provider: string; status: string; httpStatus: number | null; error: string | null; retrievedAt: Date | null; sha256: string | null }>(
      `select url, title, provider, status, http_status as "httpStatus", error, retrieved_at as "retrievedAt", sha256 from public.research_sources where run_id = $1 and organization_id = $2 order by created_at`, [runs[0].id, ctx.orgId]) : [];
    const outcomes = await tx.query<{ id: string; outcome: Outcome; source: string; reason: string | null; createdAt: Date; recordedByName: string | null }>(
      `select o.id, o.outcome, o.source, o.reason, o.created_at as "createdAt", coalesce(u.full_name, u.email) as "recordedByName" from public.candidate_outcomes o left join public.users u on u.id = o.recorded_by
        where o.candidate_id = $1 and o.organization_id = $2 order by o.created_at desc`, [id, ctx.orgId]);
    return { candidate: c, assessment: latest, history, runs, requests, outcomes };
  });
}

/** Re-assess with the data available now (cached statistics are reused). Analyst+; $0; no customer contact. */
export async function reassessCandidate(ctx: AuthContext, id: string): Promise<{ runId: string; created: boolean }> {
  authorize(ctx, "agent.run");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const c = await one<{ id: string; title: string; status: string }>(tx, `select id, title, status from public.research_candidates where id = $1 and organization_id = $2 and discovery_signal_id is not null`, [id, ctx.orgId]);
    if (!c) throw notFound("Candidate");
    if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
    const stop = await one<{ stop: boolean }>(tx, `select emergency_stop as stop from public.ai_execution_policies where organization_id = $1`, [ctx.orgId]);
    if (stop?.stop) throw validationError("Emergency stop is on: no assessments are started.");
    const r = await queueAssessment(tx, { id, organizationId: ctx.orgId, title: c.title }, { trigger: "manual", requestedBy: ctx.userId, idempotencyKey: `manual-assess:${id}:${Date.now().toString(36)}` });
    if (r.created) await audit(tx, ctx, { action: "candidate.reassessment_queued", entityType: "research_candidate", entityId: id, summary: `Queued a re-assessment of "${c.title}"`, metadata: { runId: r.runId } });
    return r;
  });
}

// ---------------------------------------------------------------------------
// Assumptions (a person's, labelled as such in every output)
// ---------------------------------------------------------------------------
const share = z.coerce.number().min(0.0001).max(0.5).optional().nullable();
const emptyToNull = (v: unknown) => (v === "" || v === undefined ? null : v);
const assumptionsSchema = z.object({
  profile: z.preprocess(emptyToNull, z.string().refine((v) => isProfileKey(v), "Unknown business profile").nullable()),
  acvUsd: z.preprocess(emptyToNull, z.coerce.number().positive().max(10_000_000).nullable()),
  sizeMin: z.preprocess(emptyToNull, z.coerce.number().int().min(0).max(100_000).nullable()),
  sizeMax: z.preprocess(emptyToNull, z.coerce.number().int().min(1).max(100_000).nullable()),
  conservative: z.preprocess(emptyToNull, share), base: z.preprocess(emptyToNull, share), optimistic: z.preprocess(emptyToNull, share),
  note: z.preprocess(emptyToNull, z.string().trim().max(500).nullable()),
}).partial().refine((a) => a.sizeMin == null || a.sizeMax == null || a.sizeMax >= a.sizeMin, { message: "The largest company size must be at least the smallest", path: ["sizeMax"] });

export async function setCandidateAssumptions(ctx: AuthContext, id: string, input: unknown): Promise<{ runId: string | null }> {
  authorize(ctx, "research.write");
  parse(uuid, id);
  const d = parse(assumptionsSchema, input);
  const shares = d.conservative != null || d.base != null || d.optimistic != null ? { conservative: d.conservative ?? undefined, base: d.base ?? undefined, optimistic: d.optimistic ?? undefined } : null;
  const a: Assumptions = { profile: (d.profile as ProfileKey | null) ?? null, acvUsd: d.acvUsd ?? null, sizeMin: d.sizeMin ?? null, sizeMax: d.sizeMax ?? null, shares, note: d.note ?? null };
  const clean = Object.fromEntries(Object.entries(a).filter(([, v]) => v != null));
  await asUser(ctx, async (tx) => {
    const c = await one<{ title: string; status: string }>(tx, `select title, status from public.research_candidates where id = $1 and organization_id = $2 and discovery_signal_id is not null`, [id, ctx.orgId]);
    if (!c) throw notFound("Candidate");
    if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
    await tx.query(`update public.research_candidates set assumptions = $3::jsonb, assumptions_updated_by = $4, assumptions_updated_at = now() where id = $1 and organization_id = $2`, [id, ctx.orgId, JSON.stringify(clean), ctx.userId]);
    await audit(tx, ctx, { action: "candidate.assumptions_set", entityType: "research_candidate", entityId: id, summary: `Set assessment assumptions for "${c.title}"`, metadata: clean });
  });
  // Re-assess with the new assumptions (research.write and agent.run are both analyst+). Refused only by the emergency stop.
  const r = await reassessCandidate(ctx, id).catch(() => null);
  return { runId: r?.runId ?? null };
}

// ---------------------------------------------------------------------------
// Outcomes and learning
// ---------------------------------------------------------------------------
async function snapshotOf(tx: Queryable, orgId: string, candidateId: string, outcome: Outcome, reason: string | null): Promise<{ snapshot: OutcomeSnapshot; assessmentId: string | null }> {
  const r = (await tx.query<{ assessmentId: string | null; tier: Tier | null; profile: string | null; dims: { key: DimensionKey; score: number | null }[] | null; points: number | null; connectors: string[] | null; duplicateOf: string | null; status: string }>(
    `select c.latest_assessment_id as "assessmentId", c.tier, a.profile, a.assessment->'commercial'->'dimensions' as dims, (a.assessment->'demand'->'score'->>'points')::int as points,
            g.connectors, c.duplicate_of as "duplicateOf", c.status
       from public.research_candidates c left join public.opportunity_assessments a on a.id = c.latest_assessment_id left join public.discovery_signals g on g.id = c.discovery_signal_id
      where c.id = $1 and c.organization_id = $2`, [candidateId, orgId]))[0];
  if (!r) throw notFound("Candidate");
  return {
    assessmentId: r.assessmentId,
    snapshot: {
      outcome, tier: r.tier ?? "insufficient_information", profile: r.profile ?? "unknown", dimensions: Object.fromEntries((r.dims ?? []).map((d) => [d.key, d.score])),
      connectors: r.connectors ?? [], demandPoints: r.points ?? 0, duplicateMerged: r.status === "merged" || r.duplicateOf != null, reason,
    },
  };
}

/** Called inside a decision's transaction (promote / reject / merge): the outcome is the decision itself, recorded as the deciding admin. */
export async function recordDecisionOutcome(tx: Queryable, ctx: AuthContext, candidateId: string, outcome: Outcome, reason: string | null) {
  const { snapshot, assessmentId } = await snapshotOf(tx, ctx.orgId, candidateId, outcome, reason);
  await tx.query(`insert into public.candidate_outcomes (organization_id, candidate_id, outcome, source, reason, snapshot, assessment_id, recorded_by) values ($1,$2,$3,'decision',$4,$5::jsonb,$6,$7)`,
    [ctx.orgId, candidateId, outcome, reason?.slice(0, 2000) ?? null, JSON.stringify(snapshot), assessmentId, ctx.userId]);
}

const outcomeSchema = z.object({
  outcome: z.enum(OUTCOMES as unknown as [Outcome, ...Outcome[]]),
  reason: z.string().trim().min(3, "Say what happened (the real result)").max(2000),
  source: z.enum(["experiment", "manual"]).default("manual"),
});

/** A real outcome a person supplies (e.g. an experiment's actual result). Admin; append-only. */
export async function recordCandidateOutcome(ctx: AuthContext, id: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "venture.write");
  parse(uuid, id);
  const d = parse(outcomeSchema, input);
  return asUser(ctx, async (tx) => {
    const c = await one<{ title: string }>(tx, `select title from public.research_candidates where id = $1 and organization_id = $2 and discovery_signal_id is not null`, [id, ctx.orgId]);
    if (!c) throw notFound("Candidate");
    const { snapshot, assessmentId } = await snapshotOf(tx, ctx.orgId, id, d.outcome, d.reason);
    const r = (await tx.query<{ id: string }>(
      `insert into public.candidate_outcomes (organization_id, candidate_id, outcome, source, reason, snapshot, assessment_id, recorded_by) values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8) returning id`,
      [ctx.orgId, id, d.outcome, d.source, d.reason, JSON.stringify(snapshot), assessmentId, ctx.userId]))[0];
    await audit(tx, ctx, { action: "candidate.outcome_recorded", entityType: "research_candidate", entityId: id, summary: `Recorded outcome "${d.outcome}" for "${c.title}"`, metadata: { outcome: d.outcome, source: d.source } });
    return r;
  });
}

const baseWeights = (p: ProfileKey) => Object.fromEntries(DIMENSIONS.map((d) => [d.key, PROFILES[p].weights[d.key]])) as Record<DimensionKey, number>;

export async function getLearning(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const xs = (await tx.query<{ snapshot: OutcomeSnapshot }>(`select snapshot from public.candidate_outcomes where organization_id = $1 and source <> 'validation' order by created_at`, [ctx.orgId])).map((r) => r.snapshot);
    const calibrations = await tx.query<{ id: string; status: string; weights: Record<string, Record<string, number>>; proposal: Record<string, unknown>; outcomesCount: number; impact: Record<string, unknown> | null; note: string | null; createdAt: Date; decidedAt: Date | null; decidedByName: string | null }>(
      `select k.id, k.status, k.weights, k.proposal, k.outcomes_count as "outcomesCount", k.impact, k.note, k.created_at as "createdAt", k.decided_at as "decidedAt", coalesce(u.full_name, u.email) as "decidedByName"
         from public.ranking_calibrations k left join public.users u on u.id = k.decided_by where k.organization_id = $1 order by k.created_at desc limit 20`, [ctx.orgId]);
    return { stats: outcomeStats(xs), calibrations };
  });
}

/** Backtests weight changes on recorded outcomes, per business profile. A proposal only: nothing changes until an admin applies it. */
export async function proposeRankingCalibration(ctx: AuthContext): Promise<{ id: string | null; sufficient: boolean; reason: string }> {
  authorize(ctx, "settings.manage");
  return asUser(ctx, async (tx) => {
    const xs = (await tx.query<{ snapshot: OutcomeSnapshot }>(`select snapshot from public.candidate_outcomes where organization_id = $1 and source <> 'validation' order by created_at`, [ctx.orgId])).map((r) => r.snapshot);
    const current = (await tx.query<{ weights: Record<string, Record<DimensionKey, number>> }>(`select weights from public.ranking_calibrations where organization_id = $1 and status = 'applied'`, [ctx.orgId]))[0]?.weights ?? {};
    const profiles = [...new Set(xs.map((x) => x.profile))].filter(isProfileKey);
    const per = profiles.map((p) => ({ profile: p, proposal: proposeCalibration(xs.filter((x) => x.profile === p), { ...baseWeights(p), ...(current[p] ?? {}) }) }));
    const usable = per.filter((x) => x.proposal.sufficient && x.proposal.proposedWeights);
    const overall = proposeCalibration(xs, baseWeights("b2b_saas"));
    if (!usable.length) return { id: null, sufficient: false, reason: per.find((x) => x.proposal.reason)?.proposal.reason ?? overall.reason };
    const weights = Object.fromEntries(usable.map((x) => [x.profile, x.proposal.proposedWeights]));
    const r = (await tx.query<{ id: string }>(
      `insert into public.ranking_calibrations (organization_id, status, weights, proposal, outcomes_count, proposed_by) values ($1,'proposed',$2::jsonb,$3::jsonb,$4,$5) returning id`,
      [ctx.orgId, JSON.stringify(weights), JSON.stringify({ profiles: per.map((x) => ({ profile: x.profile, ...x.proposal })), recommendations: overall.recommendations }), xs.length, ctx.userId]))[0];
    await audit(tx, ctx, { action: "ranking.calibration_proposed", entityType: "ranking_calibration", entityId: r.id, summary: `Proposed a ranking calibration from ${xs.length} recorded outcome(s)`, metadata: { profiles: usable.map((x) => ({ profile: x.profile, backtest: x.proposal.backtest })) } });
    return { id: r.id, sufficient: true, reason: `Backtest improves ranking for ${usable.map((x) => profileLabel(x.profile)).join(", ")}.` };
  });
}

const decideSchema = z.object({ decision: z.enum(["apply", "reject"]), note: z.string().trim().max(2000).optional().transform((v) => v || null) });

/** Applying records its impact (backtest before/after and the weight deltas) and supersedes the previous calibration. */
export async function decideRankingCalibration(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  const d = parse(decideSchema, input);
  await asUser(ctx, async (tx) => {
    const k = await one<{ status: string; proposal: { profiles?: { profile: string; backtest: unknown; changes: unknown }[] } }>(tx, `select status, proposal from public.ranking_calibrations where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!k) throw notFound("Calibration");
    if (k.status !== "proposed") throw validationError(`This calibration is already ${k.status}.`);
    if (d.decision === "apply") {
      await tx.query(`update public.ranking_calibrations set status = 'superseded', decided_at = coalesce(decided_at, now()) where organization_id = $1 and status = 'applied'`, [ctx.orgId]);
      const impact = { appliedAt: new Date().toISOString(), profiles: (k.proposal.profiles ?? []).map((p) => ({ profile: p.profile, backtest: p.backtest, changes: p.changes })), note: "Ranking order changes from the next assessment of each candidate." };
      await tx.query(`update public.ranking_calibrations set status = 'applied', decided_by = $3, decided_at = now(), impact = $4::jsonb, note = $5 where id = $1 and organization_id = $2`, [id, ctx.orgId, ctx.userId, JSON.stringify(impact), d.note]);
    } else {
      await tx.query(`update public.ranking_calibrations set status = 'rejected', decided_by = $3, decided_at = now(), note = $4 where id = $1 and organization_id = $2`, [id, ctx.orgId, ctx.userId, d.note]);
    }
    await audit(tx, ctx, { action: d.decision === "apply" ? "ranking.calibration_applied" : "ranking.calibration_rejected", entityType: "ranking_calibration", entityId: id, summary: `${d.decision === "apply" ? "Applied" : "Rejected"} a ranking calibration`, metadata: { note: d.note } });
  });
}
