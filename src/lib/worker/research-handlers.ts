/**
 * Research job handlers (background worker only).
 *
 *   research_collect     search → retrieve → extract → analyze → validate,
 *                        per source with failure isolation; stores sources and
 *                        findings with provenance
 *   research_synthesize  problems, competitors, opportunity candidates,
 *                        duplicate detection, missing information
 *   research_assess      rule-based recommendation for the linked
 *                        opportunity / venture (a draft pending review)
 *
 * Each step is idempotent: a retry replaces what the same step wrote before.
 * Results are written through the service context (end users cannot write
 * findings), scoped to the job's organization and research run. The person
 * who queued the run must still be a member with the needed role
 * (enforcement runs before every attempt).
 */
import { getDb } from "@/lib/db";
import type { Queryable } from "@/lib/db/types";
import type { AuthContext } from "@/lib/auth/types";
import { HtmlExtractor, RuleBasedAnalyzer, RuleBasedEvidenceValidator } from "@/lib/research/analysis";
import { HttpPageRetriever, InternalEvidenceProvider, InternalRetriever, SeedUrlProvider, SimulatedRetriever, SimulatedSearchProvider } from "@/lib/research/providers";
import { runResearch, synthesize, type ResearchChain } from "@/lib/research/synthesis";
import { SourceError, type ResearchDimension, type ResearchQuery, type ValidatedFinding } from "@/lib/research/types";
import { recommendDecision } from "@/lib/intelligence/decision";
import { decisionInput, storeRecommendation } from "@/lib/services/decisions";
import { webRetrievalEnabled } from "@/lib/services/research";
import { HandlerFailure, type HandlerResult } from "./handlers";
import type { ClaimedJob } from "./queue";

interface RunRow {
  id: string; organizationId: string; opportunityId: string | null; ventureId: string | null; segment: string; hypotheses: string[]; dimensions: ResearchDimension[];
  mode: "simulated" | "internal" | "web"; seedUrls: string[]; knownCompetitors: string[]; maxSources: number; status: string; limitations: string[];
}

/** Tests may inject a retriever (e.g. one allowed to reach a local test server). */
let httpRetrieverOverride: HttpPageRetriever | null = null;
export function setHttpRetrieverForTests(r: HttpPageRetriever | null) { httpRetrieverOverride = r; }

const svc = async <T>(fn: (tx: Queryable) => Promise<T>) => (await getDb()).withService(fn);

async function loadRun(job: ClaimedJob): Promise<RunRow> {
  const r = (await svc((tx) => tx.query<RunRow>(
    `select id, organization_id as "organizationId", opportunity_id as "opportunityId", venture_id as "ventureId", segment, hypotheses, dimensions, mode,
            seed_urls as "seedUrls", known_competitors as "knownCompetitors", max_sources as "maxSources", status, limitations
       from public.research_runs where id = $1 and organization_id = $2`, [job.researchRunId, job.organizationId])))[0];
  if (!r) throw new HandlerFailure("Research run not found", false);
  if (r.status === "cancelled") throw new HandlerFailure("Research run was cancelled", false);
  return r;
}

const query = (r: RunRow): ResearchQuery => ({ segment: r.segment, hypotheses: r.hypotheses, dimensions: r.dimensions, knownCompetitors: r.knownCompetitors, seedUrls: r.seedUrls, maxSources: r.maxSources });

async function chainFor(r: RunRow): Promise<ResearchChain> {
  const common = { extractor: new HtmlExtractor(), analyzer: new RuleBasedAnalyzer(), validator: new RuleBasedEvidenceValidator() };
  if (r.mode === "simulated") return { ...common, search: [new SimulatedSearchProvider()], retrievers: [new SimulatedRetriever()] };
  if (r.mode === "internal") {
    const items = await svc((tx) => tx.query<{ id: string; title: string; sourceUrl: string | null; text: string; status: string }>(
      `select id, title, source_url as "sourceUrl", concat_ws(' ', description, observation, pain_point) as text, evidence_status as status
         from public.opportunity_evidence where organization_id = $1 and source_url is not null and ($2::uuid is null or opportunity_id = $2)
        order by created_at desc limit 500`, [r.organizationId, r.opportunityId]));
    const p = new InternalEvidenceProvider(items);
    return { ...common, search: [p], retrievers: [new InternalRetriever(p)] };
  }
  const enabled = await svc((tx) => webRetrievalEnabled(tx, r.organizationId));
  return { ...common, search: [new SeedUrlProvider(enabled)], retrievers: [httpRetrieverOverride ?? new HttpPageRetriever()] };
}

async function failRun(runId: string, message: string) {
  await svc((tx) => tx.query(`update public.research_runs set status = 'failed', error = $2, finished_at = now() where id = $1 and status in ('queued', 'running')`, [runId, message.slice(0, 4000)]));
}

export async function runResearchStep(ctx: AuthContext, job: ClaimedJob, signal: AbortSignal): Promise<HandlerResult> {
  const run = await loadRun(job);
  const lastAttempt = job.attempts >= job.maxAttempts;
  try {
    switch (job.stepKey) {
      case "research_collect": return await collect(run, signal);
      case "research_synthesize": return await synthesizeStep(run);
      case "research_assess": return await assess(ctx, run);
      default: throw new HandlerFailure(`Unknown research step ${job.stepKey}`, false);
    }
  } catch (e) {
    const f = e instanceof HandlerFailure ? e : e instanceof SourceError ? new HandlerFailure(e.message, e.retryable) : new HandlerFailure((e as Error).message, true);
    if (!signal.aborted && (!f.retryable || lastAttempt)) await failRun(run.id, `${job.stepKey}: ${f.message}`);
    throw f;
  }
}

// ---------------------------------------------------------------------------
async function collect(run: RunRow, signal: AbortSignal): Promise<HandlerResult> {
  await svc((tx) => tx.query(`update public.research_runs set status = 'running', started_at = coalesce(started_at, now()), error = null where id = $1 and status in ('queued', 'running', 'failed')`, [run.id]));
  const chain = await chainFor(run);
  const out = await runResearch(chain, query(run), signal);
  if (signal.aborted) throw new HandlerFailure("Cancelled", false);
  if (out.failed) throw new HandlerFailure(`No source could be retrieved (${out.sources.map((s) => s.error).filter(Boolean).slice(0, 3).join("; ")})`, out.retryable);

  await svc(async (tx) => {
    // Idempotent: a retry replaces this step's earlier output.
    await tx.query(`delete from public.competitor_observations where finding_id in (select id from public.research_findings where run_id = $1)`, [run.id]);
    await tx.query(`delete from public.customer_problem_links where finding_id in (select id from public.research_findings where run_id = $1)`, [run.id]);
    await tx.query(`delete from public.research_findings where run_id = $1`, [run.id]);
    await tx.query(`delete from public.research_sources where run_id = $1`, [run.id]);
    const sourceIds = new Map<string, string>();
    for (const s of out.sources) {
      const row = (await tx.query<{ id: string }>(
        `insert into public.research_sources (organization_id, run_id, url, final_url, title, provider, kind, simulated, status, http_status, robots, bytes, sha256, error, findings, evidence_id, retrieved_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
        [run.organizationId, run.id, s.url, s.status === "retrieved" ? s.finalUrl : null, s.title?.slice(0, 500) || null, s.provider, s.kind, s.simulated, s.status, s.httpStatus,
          s.status === "retrieved" ? s.robots : s.robots, s.bytes, s.sha256 || null, s.error?.slice(0, 1000) ?? null, s.findings,
          s.evidenceId && /^[0-9a-f-]{36}$/i.test(s.evidenceId) ? s.evidenceId : null, s.retrievedAt]))[0];
      sourceIds.set(s.finalUrl, row.id);
      sourceIds.set(s.url, row.id);
    }
    for (const f of out.findings) {
      await tx.query(
        `insert into public.research_findings (organization_id, run_id, source_id, opportunity_id, statement, quote, source_url, source_title, dimension, category,
                                               classification, stance, confidence, simulated, provider, hypothesis_index, competitor_mentions, limitations, collected_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19)`,
        [run.organizationId, run.id, sourceIds.get(f.sourceUrl) ?? null, run.opportunityId, f.statement.slice(0, 2000), f.quote.slice(0, 2000), f.sourceUrl, f.sourceTitle?.slice(0, 500) || null,
          f.dimension, f.category, f.classification, f.stance, f.confidence, f.simulated, f.provider, f.hypothesisIndex, f.competitorMentions.slice(0, 20),
          JSON.stringify(f.limitations), f.collectedAt]);
    }
    const stats = {
      sources: out.sources.length, retrieved: out.sources.filter((s) => s.status === "retrieved").length, failedSources: out.sources.filter((s) => s.status === "failed").length,
      findings: out.findings.length, simulatedFindings: out.findings.filter((f) => f.simulated).length, rejectedFindings: out.rejected.length,
    };
    await tx.query(`update public.research_runs set limitations = $2::jsonb, stats = $3::jsonb where id = $1`, [run.id, JSON.stringify(out.limitations), JSON.stringify(stats)]);
  });
  return {
    output: { sources: out.sources.length, findings: out.findings.length, simulated: out.findings.every((f) => f.simulated) && out.findings.length > 0, failedSources: out.sources.filter((s) => s.status === "failed").length },
    agentRunId: null,
    message: `Collected ${out.findings.length} finding(s) from ${out.sources.filter((s) => s.status === "retrieved").length} source(s)${run.mode === "simulated" ? " — SIMULATED, not evidence" : ""}`,
  };
}

// ---------------------------------------------------------------------------
type StoredFinding = ValidatedFinding & { id: string };

async function storedFindings(tx: Queryable, runId: string): Promise<StoredFinding[]> {
  const rows = await tx.query<{ id: string; statement: string; quote: string; sourceUrl: string | null; sourceTitle: string | null; dimension: ResearchDimension; category: string; classification: string; stance: string; confidence: string; simulated: boolean; provider: string; hypothesisIndex: number | null; competitorMentions: string[]; limitations: string[]; collectedAt: Date }>(
    `select id, statement, quote, source_url as "sourceUrl", source_title as "sourceTitle", dimension, category, classification, stance, confidence, simulated, provider,
            hypothesis_index as "hypothesisIndex", competitor_mentions as "competitorMentions", limitations, collected_at as "collectedAt"
       from public.research_findings where run_id = $1 order by created_at, id`, [runId]);
  return rows.map((r) => ({ ...r, sourceUrl: r.sourceUrl ?? "", sourceTitle: r.sourceTitle ?? "", cues: [], evidenceId: null } as unknown as StoredFinding));
}

async function synthesizeStep(run: RunRow): Promise<HandlerResult> {
  const result = await svc(async (tx) => {
    const findings = await storedFindings(tx, run.id);
    const existing = await tx.query<{ id: string; title: string; problemStatement: string | null; targetCustomer: string | null }>(
      `select id, title, problem_statement as "problemStatement", target_customer as "targetCustomer" from public.opportunities where organization_id = $1 and archived_at is null order by created_at desc limit 500`, [run.organizationId]);
    const s = synthesize(findings, query(run), existing);
    const idOf = (i: number) => findings[i].id;

    // Idempotent: replace this run's unreviewed drafts.
    await tx.query(`delete from public.research_candidates where run_id = $1 and status = 'pending_review'`, [run.id]);
    await tx.query(`delete from public.customer_problems where research_run_id = $1 and source = 'research' and validated_by is null`, [run.id]);

    for (const c of s.candidates) {
      await tx.query(
        `insert into public.research_candidates (organization_id, run_id, title, problem_statement, segment, finding_ids, sources, duplicate_of, similarity)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [run.organizationId, run.id, c.title.slice(0, 200), c.problemStatement.slice(0, 2000), c.segment.slice(0, 300), c.findingIndexes.map(idOf), c.sources, c.duplicateOf?.id ?? null, c.duplicateOf?.similarity ?? null]);
    }
    for (const p of s.problems) {
      const row = (await tx.query<{ id: string }>(
        `insert into public.customer_problems (organization_id, segment, description, frequency, severity, severity_evidence, workaround, existing_spend, wtp_evidence, alternatives,
                                               evidence_quality, source, research_run_id)
         values ($1,$2,$3,$4,'unknown',$5,$6,$7,$8,$9,$10,'research',$11) returning id`,
        [run.organizationId, p.segment.slice(0, 300), p.description.slice(0, 2000), p.frequency, p.severitySignals.join("\n").slice(0, 2000) || null, p.workaround?.slice(0, 2000) ?? null,
          p.spendMentions.join(", ").slice(0, 1000) || null, p.wtpQuotes.join("\n").slice(0, 2000) || null, p.alternatives.join(", ").slice(0, 2000) || null,
          p.sources >= 3 && p.contradicting === 0 ? "moderate" : "weak", run.id]))[0];
      for (const i of p.findingIndexes) await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, finding_id) values ($1,$2,$3) on conflict do nothing`, [run.organizationId, row.id, idOf(i)]);
      if (run.opportunityId) await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, opportunity_id) values ($1,$2,$3) on conflict do nothing`, [run.organizationId, row.id, run.opportunityId]);
      if (run.ventureId) await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, venture_id) values ($1,$2,$3) on conflict do nothing`, [run.organizationId, row.id, run.ventureId]);
    }
    for (const c of s.competitors) {
      const name = c.name.slice(0, 160);
      await tx.query(`insert into public.competitor_profiles (organization_id, name, normalized_name, last_researched_at) values ($1,$2,$3,now())
                      on conflict (organization_id, normalized_name) do update set last_researched_at = now()`, [run.organizationId, name, name.toLowerCase()]);
      const prof = (await tx.query<{ id: string }>(`select id from public.competitor_profiles where organization_id = $1 and normalized_name = $2`, [run.organizationId, name.toLowerCase()]))[0];
      for (const i of c.findingIndexes.slice(0, 10)) {
        const f = findings[i];
        const aspect = /\$|pric|cost/i.test(f.statement) ? "pricing" : f.stance === "supporting" ? "complaint" : f.stance === "contradicting" ? "strength" : "other";
        // What the source says is an observed (sourced) claim about the competitor; it is not verified.
        await tx.query(`insert into public.competitor_observations (organization_id, competitor_id, kind, aspect, statement, source_url, finding_id, simulated, observed_at)
                        values ($1,$2,'observed',$3,$4,$5,$6,false,$7)`, [run.organizationId, prof.id, aspect, f.quote.slice(0, 2000), f.sourceUrl, f.id, f.collectedAt]);
      }
      if (run.opportunityId) await tx.query(`insert into public.competitor_links (organization_id, competitor_id, opportunity_id) values ($1,$2,$3) on conflict do nothing`, [run.organizationId, prof.id, run.opportunityId]);
      if (run.ventureId) await tx.query(`insert into public.competitor_links (organization_id, competitor_id, venture_id) values ($1,$2,$3) on conflict do nothing`, [run.organizationId, prof.id, run.ventureId]);
    }
    const synthesis = {
      byDimension: s.byDimension, hypotheses: s.hypotheses, missing: s.missing, simulatedExcluded: s.simulatedExcluded,
      competitors: s.competitors.map((c) => ({ name: c.name, mentions: c.findingIndexes.length, sources: c.sources })),
      problems: s.problems.map((p) => ({ description: p.description, frequency: p.frequency, supporting: p.supporting, contradicting: p.contradicting, sources: p.sources })),
      candidates: s.candidates.length, duplicates: s.candidates.filter((c) => c.duplicateOf).length,
    };
    await tx.query(`update public.research_runs set synthesis = $2::jsonb where id = $1`, [run.id, JSON.stringify(synthesis)]);
    return s;
  });
  return {
    output: { problems: result.problems.length, competitors: result.competitors.length, candidates: result.candidates.length, simulatedExcluded: result.simulatedExcluded },
    agentRunId: null,
    message: `Synthesized ${result.problems.length} problem(s), ${result.competitors.length} competitor(s), ${result.candidates.length} candidate(s)${result.simulatedExcluded ? `; ${result.simulatedExcluded} simulated finding(s) excluded` : ""}`,
  };
}

// ---------------------------------------------------------------------------
async function assess(ctx: AuthContext, run: RunRow): Promise<HandlerResult> {
  return svc(async (tx) => {
    let rec: { id: string; decision: string } | null = null;
    const subject = run.opportunityId ? { type: "opportunity" as const, id: run.opportunityId } : run.ventureId ? { type: "venture" as const, id: run.ventureId } : null;
    if (subject) {
      await tx.query(`update public.decision_recommendations set status = 'superseded' where research_run_id = $1 and status = 'pending_review'`, [run.id]);
      const { input } = await decisionInput(tx, run.organizationId, subject);
      const r = recommendDecision(input);
      rec = { id: await storeRecommendation(tx, run.organizationId, subject, r, ctx.userId, run.id), decision: r.decision };
    }
    const failed = await tx.query<{ n: number }>(`select count(*)::int as n from public.research_sources where run_id = $1 and status = 'failed'`, [run.id]);
    const status = failed[0].n > 0 ? "partial" : "completed";
    await tx.query(`update public.research_runs set status = $2, finished_at = now() where id = $1 and status in ('queued', 'running')`, [run.id, status]);
    await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','research.completed','research_run',$2,$3,$4::jsonb)`,
      [run.organizationId, run.id, `Research run ${status}${rec ? `; drafted recommendation "${rec.decision.replace(/_/g, " ")}" for review` : ""}`, JSON.stringify({ recommendationId: rec?.id ?? null })]);
    return { output: { status, recommendationId: rec?.id ?? null, decision: rec?.decision ?? null }, agentRunId: null, message: `Run ${status}${rec ? `; recommendation drafted (pending review)` : ""}` };
  });
}
