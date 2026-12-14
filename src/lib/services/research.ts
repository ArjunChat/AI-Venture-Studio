/**
 * Opportunity Intelligence Engine — research services (request side).
 *
 * A research run is queued here and executed ONLY by the background worker
 * (three jobs: research_collect → research_synthesize → research_assess);
 * nothing long-running happens in a web request. Runs are idempotent per
 * organization key, cancellable and retryable through the job queue.
 *
 * Provider modes:
 *   simulated  fictional fixture corpus on a reserved .invalid host — clearly
 *              labelled; findings are never evidence and never feed decisions
 *   internal   the organization's own recorded, sourced evidence
 *   web        fetches ONLY the URLs a person listed, when an admin enabled
 *              web retrieval; honours robots.txt, rate limits, size limits.
 *              No search API and no model is called ($0).
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { RESEARCH_DIMENSION_KEYS, dimensionLabel, type ResearchDimension } from "@/lib/research/types";
import { EXTERNAL_SEARCH_PROVIDERS, isPublicHttpUrlSyntax } from "@/lib/research/providers";
import { generateHypotheses } from "@/lib/research/synthesis";
import { discoveryStatus } from "@/lib/research/workflow";
import { cancelJob } from "./venture-execution";
import { createOpportunity } from "./opportunities";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

export const RESEARCH_STEPS = [
  { key: "research_collect", label: "Collect sources and findings", timeoutSeconds: 900 },
  { key: "research_synthesize", label: "Synthesize problems, competitors and candidates", timeoutSeconds: 300 },
  { key: "research_assess", label: "Assess and draft a recommendation", timeoutSeconds: 300 },
] as const;
export type ResearchStepKey = (typeof RESEARCH_STEPS)[number]["key"];
const STEP_ORDER = `array_position(array[${RESEARCH_STEPS.map((s) => `'${s.key}'`).join(", ")}]::text[], step_key)`;
export const isResearchStep = (k: string): k is ResearchStepKey => RESEARCH_STEPS.some((s) => s.key === k);

export const WEB_RETRIEVAL_SETTING = "research.web_retrieval";

export async function webRetrievalEnabled(tx: Queryable, orgId: string): Promise<boolean> {
  const s = await one<{ value: unknown }>(tx, `select value from public.system_settings where organization_id = $1 and key = $2`, [orgId, WEB_RETRIEVAL_SETTING]);
  return s?.value === true;
}

export async function getResearchSettings(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  const enabled = await asUser(ctx, (tx) => webRetrievalEnabled(tx, ctx.orgId));
  return { webRetrieval: enabled, externalProviders: EXTERNAL_SEARCH_PROVIDERS };
}

export async function setWebRetrieval(ctx: AuthContext, enabled: boolean): Promise<void> {
  authorize(ctx, "settings.manage");
  await asUser(ctx, async (tx) => {
    await tx.query(
      `insert into public.system_settings (organization_id, key, value, updated_by) values ($1, $2, $3::jsonb, $4)
       on conflict (organization_id, key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
      [ctx.orgId, WEB_RETRIEVAL_SETTING, JSON.stringify(enabled === true), ctx.userId]);
    await audit(tx, ctx, { action: "settings.updated", entityType: "system_setting", summary: `${enabled ? "Enabled" : "Disabled"} web retrieval of person-supplied URLs for research` });
  });
}

const lines = (v: unknown) => (Array.isArray(v) ? v.map(String) : String(v ?? "").split(/\r?\n|,(?=\s*https?:)/)).map((s) => s.trim()).filter(Boolean);

const startSchema = z.object({
  segment: z.string().trim().min(3).max(300),
  mode: z.enum(["simulated", "internal", "web"]).default("simulated"),
  hypotheses: z.unknown().optional().transform((v) => lines(v).filter((h) => h.length >= 10).slice(0, 12)),
  dimensions: z.unknown().optional().transform((v) => {
    const xs = (Array.isArray(v) ? v : v ? [v] : []).map(String).filter((d): d is ResearchDimension => (RESEARCH_DIMENSION_KEYS as string[]).includes(d));
    return xs.length ? [...new Set(xs)] : [...RESEARCH_DIMENSION_KEYS];
  }),
  seedUrls: z.unknown().optional().transform((v) => [...new Set(lines(v))].slice(0, 26)),
  knownCompetitors: z.unknown().optional().transform((v) => lines(v).map((s) => s.slice(0, 80)).slice(0, 20)),
  maxSources: z.coerce.number().int().min(1).max(25).default(10),
  opportunityId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  ventureId: uuid.optional().or(z.literal("")).transform((v) => v || null),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9._:-]{8,120}$/).optional().or(z.literal("")).transform((v) => v || null),
});

export async function startResearch(ctx: AuthContext, input: unknown): Promise<{ runId: string; created: boolean }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  const d = parse(startSchema, input);
  if (d.mode === "web") {
    if (!d.seedUrls.length) throw validationError("List at least one URL to fetch.", { seedUrls: ["Required for web research"] });
    if (d.seedUrls.length > 25) throw validationError("At most 25 URLs per run.", { seedUrls: ["Too many URLs"] });
    const bad = d.seedUrls.find((u) => !isPublicHttpUrlSyntax(u));
    if (bad) throw validationError("Only public http(s) URLs can be fetched.", { seedUrls: [`Not allowed: ${bad.slice(0, 80)}`] });
  } else if (d.seedUrls.length) {
    throw validationError("URLs are fetched only in web mode.", { seedUrls: ["Choose web mode to fetch URLs"] });
  }
  const hypotheses = generateHypotheses(d.segment, d.dimensions, d.hypotheses);
  // Without a client key, identical requests from the same person within the same minute are the same run (double-submit safe).
  const key = d.idempotencyKey ?? `auto:${createHash("sha256").update(JSON.stringify([ctx.userId, d.segment.toLowerCase(), d.mode, d.dimensions, d.hypotheses, d.seedUrls, d.opportunityId, d.ventureId, Math.floor(Date.now() / 60_000)])).digest("hex").slice(0, 40)}`;
  return asUser(ctx, async (tx) => {
    if (d.mode === "web" && !(await webRetrievalEnabled(tx, ctx.orgId)))
      throw validationError("Web retrieval is off for this organization. An admin can enable it in Intelligence settings.", { mode: ["Web retrieval is disabled"] });
    const existing = await one<{ id: string }>(tx, `select id from public.research_runs where organization_id = $1 and idempotency_key = $2`, [ctx.orgId, key]);
    if (existing) return { runId: existing.id, created: false };
    if (d.opportunityId && !(await one(tx, `select 1 from public.opportunities where id = $1 and organization_id = $2`, [d.opportunityId, ctx.orgId]))) throw notFound("Opportunity");
    if (d.ventureId && !(await one(tx, `select 1 from public.ventures where id = $1 and organization_id = $2`, [d.ventureId, ctx.orgId]))) throw notFound("Venture");
    const pipelineId = crypto.randomUUID();
    const run = await one<{ id: string }>(tx,
      `insert into public.research_runs (organization_id, opportunity_id, venture_id, segment, hypotheses, dimensions, mode, seed_urls, known_competitors, max_sources, pipeline_id, idempotency_key, requested_by)
       values ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [ctx.orgId, d.opportunityId, d.ventureId, d.segment, JSON.stringify(hypotheses), d.dimensions, d.mode, d.seedUrls, d.knownCompetitors, d.maxSources, pipelineId, key, ctx.userId]);
    let prev: string | null = null;
    for (const s of RESEARCH_STEPS) {
      const job = await one<{ id: string }>(tx,
        `insert into public.agent_jobs (organization_id, research_run_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, dispatch, timeout_seconds, created_by)
         values ($1,$2,$3,$4,'market_research',$5,$6,'pending','rule_based','worker',$7,$8) returning id`,
        [ctx.orgId, run!.id, pipelineId, s.key, s.label, prev ? [prev] : [], s.timeoutSeconds, ctx.userId]);
      await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,null,null,'pending',$3,$4::jsonb,$5)`,
        [ctx.orgId, job!.id, `Queued ${s.label.toLowerCase()} for a background worker`, JSON.stringify({ researchRunId: run!.id }), ctx.userId]);
      prev = s.key;
    }
    await audit(tx, ctx, { action: "research.queued", entityType: "research_run", entityId: run!.id,
      summary: `Queued ${d.mode === "simulated" ? "SIMULATED " : ""}research on "${d.segment}" (${d.mode}; ${d.dimensions.length} dimensions; ${hypotheses.length} hypotheses)`, metadata: { mode: d.mode, seedUrls: d.seedUrls.length } });
    return { runId: run!.id, created: true };
  });
}

export async function cancelResearch(ctx: AuthContext, runId: string): Promise<void> {
  authorize(ctx, "agent.run");
  parse(uuid, runId);
  const first = await asUser(ctx, async (tx) => {
    const run = await one<{ status: string; pipelineId: string }>(tx, `select status, pipeline_id as "pipelineId" from public.research_runs where id = $1 and organization_id = $2`, [runId, ctx.orgId]);
    if (!run) throw notFound("Research run");
    if (!["queued", "running"].includes(run.status)) throw validationError(`A ${run.status} run cannot be cancelled.`);
    return one<{ id: string }>(tx, `select id from public.agent_jobs where research_run_id = $1 and state in ('pending', 'ready', 'running', 'retry_scheduled', 'awaiting_approval', 'blocked') order by ${STEP_ORDER} limit 1`, [runId]);
  });
  if (first) await cancelJob(ctx, first.id);
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.research_runs set status = 'cancelled', finished_at = now() where id = $1 and organization_id = $2 and status in ('queued', 'running')`, [runId, ctx.orgId]);
    await audit(tx, ctx, { action: "research.cancelled", entityType: "research_run", entityId: runId, summary: "Cancelled research run" });
  });
}

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------
export interface ResearchRunRow {
  id: string; segment: string; mode: "simulated" | "internal" | "web"; status: string; opportunityId: string | null; opportunityTitle: string | null;
  ventureId: string | null; ventureName: string | null; hypotheses: string[]; dimensions: ResearchDimension[]; seedUrls: string[]; knownCompetitors: string[];
  limitations: string[]; stats: Record<string, number>; synthesis: Record<string, unknown> | null; error: string | null; requestedByName: string | null;
  startedAt: Date | null; finishedAt: Date | null; createdAt: Date;
}
const RUN_SELECT = `select r.id, r.segment, r.mode, r.status, r.opportunity_id as "opportunityId", o.title as "opportunityTitle", r.venture_id as "ventureId", v.name as "ventureName",
  r.hypotheses, r.dimensions, r.seed_urls as "seedUrls", r.known_competitors as "knownCompetitors", r.limitations, r.stats, r.synthesis, r.error,
  coalesce(u.full_name, u.email) as "requestedByName", r.started_at as "startedAt", r.finished_at as "finishedAt", r.created_at as "createdAt"
  from public.research_runs r left join public.opportunities o on o.id = r.opportunity_id left join public.ventures v on v.id = r.venture_id left join public.users u on u.id = r.requested_by`;

export async function listResearchRuns(ctx: AuthContext, limit = 50): Promise<ResearchRunRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<ResearchRunRow>(`${RUN_SELECT} where r.organization_id = $1 order by r.created_at desc limit $2`, [ctx.orgId, Math.min(200, Math.max(1, limit))]));
}

export interface FindingRow {
  id: string; statement: string; quote: string; sourceUrl: string | null; sourceTitle: string | null; dimension: ResearchDimension; category: string;
  classification: string; stance: string; confidence: string; simulated: boolean; provider: string; hypothesisIndex: number | null; competitorMentions: string[];
  limitations: string[]; collectedAt: Date; opportunityId: string | null; promotedEvidenceId: string | null;
}
const FINDING_COLUMNS = `f.id, f.statement, f.quote, f.source_url as "sourceUrl", f.source_title as "sourceTitle", f.dimension, f.category, f.classification, f.stance,
  f.confidence, f.simulated, f.provider, f.hypothesis_index as "hypothesisIndex", f.competitor_mentions as "competitorMentions", f.limitations,
  f.collected_at as "collectedAt", f.opportunity_id as "opportunityId", f.promoted_evidence_id as "promotedEvidenceId"`;

export async function getResearchRun(ctx: AuthContext, runId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, runId);
  return asUser(ctx, async (tx) => {
    const run = await one<ResearchRunRow>(tx, `${RUN_SELECT} where r.id = $1 and r.organization_id = $2`, [runId, ctx.orgId]);
    if (!run) throw notFound("Research run");
    const sources = await tx.query<{ id: string; url: string; finalUrl: string | null; title: string | null; provider: string; kind: string; simulated: boolean; status: string; httpStatus: number | null; robots: string; bytes: number | null; sha256: string | null; error: string | null; findings: number; retrievedAt: Date | null }>(
      `select id, url, final_url as "finalUrl", title, provider, kind, simulated, status, http_status as "httpStatus", robots, bytes, sha256, error, findings, retrieved_at as "retrievedAt"
         from public.research_sources where run_id = $1 order by created_at, id`, [runId]);
    const findings = await tx.query<FindingRow>(`select ${FINDING_COLUMNS} from public.research_findings f where f.run_id = $1 order by f.dimension, f.created_at, f.id`, [runId]);
    const candidates = await tx.query<CandidateRow>(`${CANDIDATE_SELECT} where c.run_id = $1 order by c.created_at`, [runId]);
    const jobs = await tx.query<{ id: string; stepKey: string; label: string; state: string; attempts: number; maxAttempts: number; lastError: string | null; finishedAt: Date | null }>(
      `select id, step_key as "stepKey", label, state, attempts, max_attempts as "maxAttempts", last_error as "lastError", finished_at as "finishedAt"
         from public.agent_jobs where research_run_id = $1 order by ${STEP_ORDER}`, [runId]);
    const recommendation = await one<{ id: string; decision: string; status: string }>(tx,
      `select id, decision, status from public.decision_recommendations where research_run_id = $1 order by created_at desc limit 1`, [runId]);
    const real = findings.filter((f) => !f.simulated);
    const syn = (run.synthesis ?? {}) as { missing?: string[]; competitors?: unknown[] };
    const scored = run.opportunityId ? await one<{ criteria: { criterion: string; score: number | null }[]; total: boolean }>(tx,
      `select criteria, weighted_score is not null as total from public.opportunity_evaluations where opportunity_id = $1 order by version desc limit 1`, [run.opportunityId]) : null;
    const isScored = (k: string) => !!scored?.criteria?.some((c) => c.criterion === k && c.score != null);
    const steps = discoveryStatus({
      segment: run.segment,
      hypotheses: run.hypotheses.length,
      realSupporting: real.filter((f) => f.stance === "supporting").length,
      realContradicting: real.filter((f) => f.stance === "contradicting").length,
      simulatedOnly: findings.length > 0 && real.length === 0,
      competitors: (syn.competitors ?? []).length,
      marketEvidence: real.filter((f) => f.dimension === "scalable_business").length,
      wtpEvidence: real.filter((f) => /\bwould pay\b|\$\s?\d|per month/i.test(f.statement)).length,
      criteriaScored: { technical_feasibility: isScored("technical_feasibility"), distribution_advantage: isScored("distribution_advantage"), market_opportunity: isScored("market_opportunity") },
      missingListed: Array.isArray(syn.missing),
      evaluationTotal: !!scored?.total,
      experimentProposed: recommendation?.decision === "run_experiment",
      recommendation: !recommendation ? "none" : recommendation.status === "pending_review" ? "pending_review" : "reviewed",
    });
    const byDimension = run.dimensions.map((d) => ({
      dimension: d, label: dimensionLabel(d),
      findings: findings.filter((f) => f.dimension === d),
    }));
    return { run, sources, findings, byDimension, candidates, jobs, recommendation, steps };
  });
}

// ---------------------------------------------------------------------------
// Findings → evidence (a person's step; never automatic, never simulated)
// ---------------------------------------------------------------------------
const promoteSchema = z.object({ opportunityId: uuid.optional().or(z.literal("")).transform((v) => v || null) });

export async function promoteFinding(ctx: AuthContext, findingId: string, input: unknown = {}): Promise<{ evidenceId: string }> {
  authorize(ctx, "research.write");
  parse(uuid, findingId);
  const d = parse(promoteSchema, input);
  return asUser(ctx, async (tx) => {
    const f = await one<FindingRow & { runOpportunityId: string | null }>(tx,
      `select ${FINDING_COLUMNS}, r.opportunity_id as "runOpportunityId" from public.research_findings f join public.research_runs r on r.id = f.run_id where f.id = $1 and f.organization_id = $2`, [findingId, ctx.orgId]);
    if (!f) throw notFound("Finding");
    if (f.simulated) throw validationError("Simulated findings are not evidence and cannot be promoted.");
    if (f.promotedEvidenceId) throw validationError("This finding is already recorded as evidence.");
    if (!f.sourceUrl) throw validationError("Only sourced findings can be recorded as evidence.");
    const opportunityId = d.opportunityId ?? f.opportunityId ?? f.runOpportunityId;
    if (!opportunityId) throw validationError("Choose the opportunity this evidence belongs to.", { opportunityId: ["Required"] });
    const ev = await one<{ id: string }>(tx,
      `insert into public.opportunity_evidence (organization_id, opportunity_id, title, description, source_url, source_name, category, evidence_status, observation, confidence, notes, created_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'low',$10,$11) returning id`,
      [ctx.orgId, opportunityId, f.statement.slice(0, 200).padEnd(3, "."), f.quote.slice(0, 5000), f.sourceUrl, f.sourceTitle?.slice(0, 200) ?? null, f.category,
        f.classification === "claim" ? "unverified_claim" : f.classification, f.statement.slice(0, 5000),
        `Recorded from research finding (${f.stance}; ${f.provider}). Verify against the source before marking it a verified fact.\n${f.limitations.join("\n")}`.slice(0, 10000), ctx.userId]);
    await tx.query(`update public.research_findings set promoted_evidence_id = $2, promoted_by = $3, promoted_at = now(), opportunity_id = $4 where id = $1`, [findingId, ev!.id, ctx.userId, opportunityId]);
    await audit(tx, ctx, { action: "finding.promoted", entityType: "opportunity", entityId: opportunityId, summary: `Recorded a research finding as unverified evidence: ${f.statement.slice(0, 120)}`, metadata: { findingId, evidenceId: ev!.id } });
    return { evidenceId: ev!.id };
  });
}

// ---------------------------------------------------------------------------
// Candidates (human checkpoint before anything becomes an opportunity)
// ---------------------------------------------------------------------------
export interface CandidateRow {
  id: string; runId: string; segment: string; title: string; problemStatement: string; findingIds: string[]; sources: number; duplicateOf: string | null; duplicateTitle: string | null;
  similarity: number | null; status: string; opportunityId: string | null; reviewedByName: string | null; reviewedAt: Date | null; reviewNote: string | null; createdAt: Date; runMode: string;
}
const CANDIDATE_SELECT = `select c.id, c.run_id as "runId", c.segment, c.title, c.problem_statement as "problemStatement", c.finding_ids as "findingIds", c.sources,
  c.duplicate_of as "duplicateOf", d.title as "duplicateTitle", c.similarity::float8 as similarity, c.status, c.opportunity_id as "opportunityId",
  coalesce(u.full_name, u.email) as "reviewedByName", c.reviewed_at as "reviewedAt", c.review_note as "reviewNote", c.created_at as "createdAt", r.mode as "runMode"
  from public.research_candidates c join public.research_runs r on r.id = c.run_id left join public.opportunities d on d.id = c.duplicate_of left join public.users u on u.id = c.reviewed_by`;

export async function listCandidates(ctx: AuthContext, status: string | null = "pending_review"): Promise<CandidateRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<CandidateRow>(`${CANDIDATE_SELECT} where c.organization_id = $1 and ($2::text is null or c.status = $2) order by c.created_at desc limit 100`, [ctx.orgId, status]));
}

const reviewCandidateSchema = z.object({ decision: z.enum(["accepted", "rejected"]), note: z.string().trim().max(2000).optional().transform((v) => v || null) });

export async function reviewCandidate(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ opportunityId: string | null }> {
  authorize(ctx, "venture.write");
  parse(uuid, candidateId);
  const d = parse(reviewCandidateSchema, input);
  const c = await asUser(ctx, (tx) => one<CandidateRow>(tx, `${CANDIDATE_SELECT} where c.id = $1 and c.organization_id = $2`, [candidateId, ctx.orgId]));
  if (!c) throw notFound("Candidate");
  if (c.status !== "pending_review") throw validationError("This candidate was already reviewed.");
  let opportunityId: string | null = null;
  if (d.decision === "accepted") {
    opportunityId = (await createOpportunity(ctx, {
      title: c.title.slice(0, 150), problemStatement: c.problemStatement, targetCustomer: c.segment,
      summary: `From research run (${c.sources} real source(s)); the problem statement is a hypothesis until validated.`.slice(0, 500),
    })).id;
  }
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.research_candidates set status = $2, opportunity_id = $3, reviewed_by = $4, reviewed_at = now(), review_note = $5 where id = $1 and organization_id = $6`,
      [candidateId, d.decision, opportunityId, ctx.userId, d.note, ctx.orgId]);
    if (opportunityId) {
      await tx.query(`update public.research_findings set opportunity_id = $2 where id = any($1::uuid[]) and organization_id = $3 and opportunity_id is null`, [c.findingIds, opportunityId, ctx.orgId]);
      await tx.query(
        `insert into public.customer_problem_links (organization_id, problem_id, opportunity_id, created_by)
         select distinct l.organization_id, l.problem_id, $2::uuid, $3::uuid from public.customer_problem_links l where l.finding_id = any($1::uuid[]) and l.organization_id = $4
         on conflict do nothing`, [c.findingIds, opportunityId, ctx.userId, ctx.orgId]);
    }
    await audit(tx, ctx, { action: `candidate.${d.decision}`, entityType: "research_candidate", entityId: candidateId,
      summary: `${d.decision === "accepted" ? "Accepted" : "Rejected"} research candidate "${c.title}"${opportunityId ? " → new opportunity" : ""}`, metadata: { opportunityId, duplicateOf: c.duplicateOf } });
  });
  return { opportunityId };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
export async function getIntelligenceDashboard(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  const runs = await listResearchRuns(ctx, 10);
  const candidates = await listCandidates(ctx, "pending_review");
  return asUser(ctx, async (tx) => {
    const counts = await one<{ runs: number; activeRuns: number; findings: number; realFindings: number; simulatedFindings: number; competitors: number; problems: number; pendingRecs: number; insights: number; validatedInsights: number }>(tx,
      `select (select count(*)::int from public.research_runs where organization_id = $1) as runs,
              (select count(*)::int from public.research_runs where organization_id = $1 and status in ('queued', 'running')) as "activeRuns",
              (select count(*)::int from public.research_findings where organization_id = $1) as findings,
              (select count(*)::int from public.research_findings where organization_id = $1 and not simulated) as "realFindings",
              (select count(*)::int from public.research_findings where organization_id = $1 and simulated) as "simulatedFindings",
              (select count(*)::int from public.competitor_profiles where organization_id = $1) as competitors,
              (select count(*)::int from public.customer_problems where organization_id = $1) as problems,
              (select count(*)::int from public.decision_recommendations where organization_id = $1 and status = 'pending_review') as "pendingRecs",
              (select count(*)::int from public.knowledge_insights where organization_id = $1) as insights,
              (select count(*)::int from public.knowledge_insights where organization_id = $1 and status = 'validated') as "validatedInsights"`, [ctx.orgId]);
    const web = await webRetrievalEnabled(tx, ctx.orgId);
    return { counts: counts!, runs, candidates, webRetrieval: web, externalProviders: EXTERNAL_SEARCH_PROVIDERS };
  });
}
