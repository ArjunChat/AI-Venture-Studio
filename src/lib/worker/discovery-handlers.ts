/**
 * Continuous opportunity discovery — worker side (background worker only).
 *
 * A discovery cycle is a research run (mode 'discovery') on one configured
 * source, executed as three queued jobs:
 *
 *   discovery_retrieve    source → plans → public fetch (robots, rate limit,
 *                         SSRF guard) → normalize → dedupe → items (new,
 *                         updated or unchanged); one research_sources row per
 *                         request, failures isolated per request
 *   discovery_analyze     new/updated items → deterministic extraction →
 *                         evidence records (research_findings, unverified
 *                         claims with quote + link) → customer problems and
 *                         competitor observations from source-named orgs
 *   discovery_synthesize  org-wide clustering → signals → candidates (one open
 *                         per signal) with preliminary score → an Opportunity
 *                         analyst mission per new candidate → source schedule
 *
 * `scheduleDiscovery` runs from the worker tick: it reconciles stuck cycles
 * and queues cycles for due sources. Nothing here runs in a web request; when
 * no worker runs, nothing is monitored (the UI says so from the heartbeat).
 *
 * Retrieved text is untrusted data: it is normalized, redacted, quarantined
 * when it looks like instructions, and never interpreted. No model is called.
 */
import { getDb } from "@/lib/db";
import type { Queryable } from "@/lib/db/types";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { adapterFor, advanceCursor, type RawItem, type SourceConfig, type SourceCursor } from "@/lib/discovery/adapters";
import { connector, isSchedulable } from "@/lib/discovery/connectors";
import { PublicSourceFetcher } from "@/lib/discovery/fetcher";
import { SourceError } from "@/lib/research/types";
import { contentHash } from "@/lib/discovery/pipeline";
import { buildClusters, extractItem, qualifies, clusterReliability, type ItemExtraction, type ItemForSignals } from "@/lib/discovery/signals";
import { buildCandidate, dimensionForSignal, preliminaryScore } from "@/lib/discovery/candidates";
import { afterCycle, scheduledCycleKey, type SourceHealth } from "@/lib/discovery/schedule";
import { agentProfile, GRANTABLE_TOOLS, toolSpec } from "@/lib/agents/registry";
import { enqueueMissionJob } from "@/lib/agents/queue";
import { webRetrievalEnabled } from "@/lib/services/research";
import { HandlerFailure, type HandlerResult } from "./handlers";
import type { ClaimedJob } from "./queue";
import { DISCOVERY_AGENT_KEY, DISCOVERY_STEPS, queueCycle } from "@/lib/discovery/cycle-queue";

export { DISCOVERY_AGENT_KEY, DISCOVERY_STEPS, queueCycle };

export const isDiscoveryStep = (k: string) => k.startsWith("discovery_");
/** Window of items considered when clustering. */
const CLUSTER_WINDOW_DAYS = 180;
const MAX_ITEMS_PER_CYCLE = 200;

let fetcherOverride: PublicSourceFetcher | null = null;
/** Tests inject a fetcher with mocked HTTP and DNS. */
export function setDiscoveryFetcherForTests(f: PublicSourceFetcher | null) { fetcherOverride = f; }
const fetcher = () => fetcherOverride ?? new PublicSourceFetcher();

const svc = async <T>(fn: (tx: Queryable) => Promise<T>) => (await getDb()).withService(fn);

interface CycleRow {
  id: string; organizationId: string; status: string; sourceId: string | null; stages: Record<string, Record<string, unknown>>; requestedBy: string | null;
}
interface SourceRow {
  id: string; organizationId: string; connectorId: string; label: string; config: SourceConfig; enabled: boolean; cadenceMinutes: number;
  nextRunAt: Date | null; consecutiveFailures: number; health: SourceHealth; cursor: SourceCursor; createdBy: string | null;
}
const SOURCE_COLUMNS = `id, organization_id as "organizationId", connector_id as "connectorId", label, config, enabled, cadence_minutes as "cadenceMinutes",
  next_run_at as "nextRunAt", consecutive_failures as "consecutiveFailures", health, cursor, created_by as "createdBy"`;

async function loadCycle(job: ClaimedJob): Promise<{ run: CycleRow; source: SourceRow }> {
  return svc(async (tx) => {
    const run = (await tx.query<CycleRow>(
      `select id, organization_id as "organizationId", status, discovery_source_id as "sourceId", stages, requested_by as "requestedBy"
         from public.research_runs where id = $1 and organization_id = $2 and mode = 'discovery'`, [job.researchRunId, job.organizationId]))[0];
    if (!run) throw new HandlerFailure("Discovery cycle not found", false);
    if (run.status === "cancelled") throw new HandlerFailure("Discovery cycle was cancelled", false);
    if (!run.sourceId) throw new HandlerFailure("The cycle's source was deleted", false);
    const source = (await tx.query<SourceRow>(`select ${SOURCE_COLUMNS} from public.discovery_sources where id = $1 and organization_id = $2`, [run.sourceId, run.organizationId]))[0];
    if (!source) throw new HandlerFailure("The cycle's source was deleted", false);
    return { run, source };
  });
}

async function setStage(runId: string, key: string, value: Record<string, unknown>) {
  await svc((tx) => tx.query(
    `update public.research_runs set stages = stages || jsonb_build_object($2::text, $3::jsonb), status = case when status = 'queued' then 'running' else status end,
            started_at = coalesce(started_at, now()) where id = $1 and status in ('queued', 'running')`, [runId, key, JSON.stringify({ ...value, at: new Date().toISOString() })]));
}

/** Records a finished cycle on its source (health, next run, cursor) and closes the run. Idempotent per run. */
async function closeCycle(tx: Queryable, run: CycleRow, source: SourceRow, o: { ok: boolean; partial?: boolean; error?: string | null; cursor?: SourceCursor; itemsSeen?: number }, now = new Date()) {
  const closed = await tx.query(
    `update public.research_runs set status = $2, error = $3, finished_at = now() where id = $1 and status in ('queued', 'running') returning id`,
    [run.id, o.ok ? (o.partial ? "partial" : "completed") : "failed", o.ok ? (o.partial ? (o.error ?? null) : null) : (o.error ?? "Cycle failed").slice(0, 4000)]);
  if (!closed.length) return false;
  const next = afterCycle({ enabled: source.enabled, cadenceMinutes: source.cadenceMinutes, nextRunAt: source.nextRunAt, consecutiveFailures: source.consecutiveFailures, health: source.health }, o, now);
  await tx.query(
    `update public.discovery_sources set health = $2, consecutive_failures = $3, next_run_at = $4, enabled = $5, last_error = $6, last_run_at = now(),
            last_success_at = case when $7 then now() else last_success_at end, cursor = coalesce($8::jsonb, cursor), items_seen = items_seen + $9
      where id = $1`,
    [source.id, next.health, next.consecutiveFailures, next.nextRunAt, next.enabled, next.lastError?.slice(0, 1000) ?? null, o.ok, o.cursor ? JSON.stringify(o.cursor) : null, o.itemsSeen ?? 0]);
  await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system',$2,'research_run',$3,$4,$5::jsonb)`,
    [run.organizationId, o.ok ? "discovery.cycle_completed" : "discovery.cycle_failed", run.id,
      `${source.label}: cycle ${o.ok ? (o.partial ? "partially completed" : "completed") : "failed"}${o.error ? ` — ${o.error}` : ""}`.slice(0, 1000),
      JSON.stringify({ sourceId: source.id, connectorId: source.connectorId, health: next.health, nextRunAt: next.nextRunAt, paused: next.health === "paused" })]);
  return true;
}

export async function runDiscoveryStep(_ctx: AuthContext, job: ClaimedJob, signal: AbortSignal): Promise<HandlerResult> {
  const { run, source } = await loadCycle(job);
  const lastAttempt = job.attempts >= job.maxAttempts;
  try {
    switch (job.stepKey) {
      case "discovery_retrieve": return await retrieve(run, source, signal);
      case "discovery_analyze": return await analyze(run, source, signal);
      case "discovery_synthesize": return await synthesizeCycle(run, source);
      default: throw new HandlerFailure(`Unknown discovery step ${job.stepKey}`, false);
    }
  } catch (e) {
    const f = e instanceof HandlerFailure ? e : new HandlerFailure((e as Error).message, true);
    if (!signal.aborted && (!f.retryable || lastAttempt)) await svc((tx) => closeCycle(tx, run, source, { ok: false, error: `${job.stepKey}: ${f.message}` }));
    throw f;
  }
}

// ---------------------------------------------------------------------------
// 1. Retrieve
// ---------------------------------------------------------------------------
async function retrieve(run: CycleRow, source: SourceRow, signal: AbortSignal): Promise<HandlerResult> {
  const a = adapterFor(source.connectorId);
  if (!a || !isSchedulable(source.connectorId)) throw new HandlerFailure(`The ${source.connectorId} connector cannot run (${connector(source.connectorId)?.statusReason ?? "unknown connector"})`, false);
  if (!(await svc((tx) => webRetrievalEnabled(tx, run.organizationId)))) throw new HandlerFailure("Web retrieval is off for this organization; an admin enables it in Intelligence settings", false);
  const { spec, adapter } = a;
  const now = new Date();
  const plans = adapter.plan(source.config, source.cursor, now);
  if (!plans.length) throw new HandlerFailure("The source has nothing to retrieve (no search terms, feeds or URLs)", false);
  const f = fetcher();
  // A retry replaces this run's request log.
  await svc((tx) => tx.query(`delete from public.research_sources where run_id = $1 and organization_id = $2`, [run.id, run.organizationId]));
  const items: RawItem[] = [];
  const failures: string[] = [];
  let ok = 0, retryableFailures = 0;
  for (const plan of plans) {
    if (signal.aborted) throw new HandlerFailure("Cancelled", false);
    try {
      const res = await f.fetch(spec, plan, signal);
      const parsed = adapter.parse(res);
      items.push(...parsed);
      ok++;
      await svc((tx) => tx.query(
        `insert into public.research_sources (organization_id, run_id, url, final_url, title, provider, kind, simulated, status, http_status, robots, bytes, sha256, findings, retrieved_at)
         values ($1,$2,$3,$4,$5,$6,'web',false,'retrieved',$7,'allowed',$8,$9,$10,$11)`,
        [run.organizationId, run.id, plan.url.slice(0, 2000), res.finalUrl.slice(0, 2000), `${spec.label}${plan.label ? `: ${plan.label}` : ""}`.slice(0, 500), spec.id, res.status, res.bytes, res.sha256, parsed.length, res.requestedAt]));
    } catch (e) {
      if (signal.aborted) throw new HandlerFailure("Cancelled", false);
      const se = e instanceof SourceError ? e : null;
      const msg = (e as Error).message.slice(0, 1000);
      if (!se || se.retryable) retryableFailures++;
      failures.push(`${plan.label ?? plan.url}: ${msg}`);
      const robots = /robots/i.test(msg) ? "disallowed" : /^Refused/.test(msg) ? "not_checked" : "unavailable";
      const http = Number(msg.match(/\bHTTP (\d{3})\b/)?.[1] ?? NaN);
      await svc((tx) => tx.query(
        `insert into public.research_sources (organization_id, run_id, url, title, provider, kind, simulated, status, http_status, robots, error)
         values ($1,$2,$3,$4,$5,'web',false,'failed',$6,$7,$8)`,
        [run.organizationId, run.id, plan.url.slice(0, 2000), `${spec.label}${plan.label ? `: ${plan.label}` : ""}`.slice(0, 500), spec.id, Number.isFinite(http) ? http : null, robots, `${se?.retryable ? "[retryable] " : ""}${msg}`]));
    }
  }
  // Retried only when some failure may pass on a retry (timeouts, 429, 5xx); refusals (robots, 4xx, policy) are final.
  if (!ok) throw new HandlerFailure(`Every request failed: ${failures.slice(0, 3).join("; ")}`.slice(0, 1000), retryableFailures > 0);

  // Persist items: insert new, version changed content, touch unchanged (dedupe by external id, then content hash across connectors).
  let created = 0, updated = 0, unchanged = 0, duplicates = 0;
  const seen = new Set<string>();
  await svc(async (tx) => {
    for (const i of items.slice(0, MAX_ITEMS_PER_CYCLE)) {
      if (seen.has(i.externalId)) { duplicates++; continue; }
      seen.add(i.externalId);
      const hash = contentHash(`${i.title}\n${i.text}`);
      const prev = (await tx.query<{ id: string; hash: string }>(
        `select id, content_hash as hash from public.discovery_items where organization_id = $1 and connector_id = $2 and external_id = $3`, [run.organizationId, spec.id, i.externalId]))[0];
      if (prev && prev.hash === hash) {
        await tx.query(`update public.discovery_items set last_seen_at = now(), last_run_id = $2 where id = $1`, [prev.id, run.id]);
        unchanged++;
        continue;
      }
      const dup = (await tx.query<{ id: string }>(
        `select id from public.discovery_items where organization_id = $1 and content_hash = $2 and ($3::uuid is null or id <> $3) and duplicate_of is null order by first_seen_at limit 1`,
        [run.organizationId, hash, prev?.id ?? null]))[0];
      const cols = [i.url.slice(0, 2000), i.title.slice(0, 500) || "(untitled)", i.text.slice(0, 10000), i.publishedAt, hash, i.origin.slice(0, 300), i.query?.slice(0, 2000) ?? null,
        i.organizations.slice(0, 25).map((o) => o.slice(0, 200)), i.labels.slice(0, 25).map((l) => l.slice(0, 200)), JSON.stringify(i.metrics), i.flags.slice(0, 10), dup?.id ?? null];
      if (prev) {
        // Changed content: a new version; extraction is redone in the analyze step.
        await tx.query(
          `update public.discovery_items set url = $2, title = $3, text = $4, published_at = $5, content_hash = $6, origin = $7, query = $8, organizations = $9, labels = $10,
                  metrics = $11::jsonb, flags = $12, duplicate_of = $13, version = version + 1, last_seen_at = now(), last_run_id = $14, extraction = '{}'::jsonb where id = $1`,
          [prev.id, ...cols, run.id]);
        updated++;
      } else {
        await tx.query(
          `insert into public.discovery_items (organization_id, source_id, connector_id, external_id, url, canonical_url, title, text, published_at, content_hash, origin, query,
                                               organizations, labels, metrics, flags, duplicate_of, source_type, license, extraction_method, first_run_id, last_run_id)
           values ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15,$16,$17,$18,$19,$20,$20)`,
          [run.organizationId, source.id, spec.id, i.externalId.slice(0, 500), ...cols, spec.sourceType, spec.license.slice(0, 300), spec.extractionMethod.slice(0, 300), run.id]);
        created++;
      }
      if (dup) duplicates++;
    }
  });
  const cursor = advanceCursor(source.cursor, items);
  const stats = { requests: plans.length, succeeded: ok, failed: failures.length, items: items.length, created, updated, unchanged, duplicates, truncated: items.length > MAX_ITEMS_PER_CYCLE, failures: failures.slice(0, 10), cursor, fetches: f.requestsMade };
  await setStage(run.id, "retrieve", stats);
  return { output: stats, agentRunId: null, message: `${spec.label}: ${ok}/${plans.length} request(s) succeeded; ${created} new, ${updated} updated, ${unchanged} unchanged item(s)${failures.length ? `; ${failures.length} failed` : ""}` };
}

// ---------------------------------------------------------------------------
// 2. Analyze
// ---------------------------------------------------------------------------
const CATEGORY_FOR: Record<string, string> = {
  regulatory_document: "regulatory", consumer_complaint: "customer_complaint", community_discussion: "community_discussion", issue_tracker: "community_discussion",
  company_filing: "industry_report", government_spending: "market_research", news_feed: "other", web_page: "other",
};

interface ItemRow extends ItemForSignals { version: number; extraction: Partial<ItemExtraction> }
const ITEM_COLUMNS = `id, connector_id as "connectorId", url, title, text, published_at::text as "publishedAt", origin, organizations, metrics, query, flags, labels, version, extraction`;

async function analyze(run: CycleRow, source: SourceRow, signal: AbortSignal): Promise<HandlerResult> {
  const spec = connector(source.connectorId)!;
  // Items this cycle created or changed (extraction was reset), plus any left unanalysed by an earlier failure.
  const items = await svc((tx) => tx.query<ItemRow>(
    `select ${ITEM_COLUMNS} from public.discovery_items where organization_id = $1 and source_id = $2 and (extraction = '{}'::jsonb) order by first_seen_at limit $3`,
    [run.organizationId, source.id, MAX_ITEMS_PER_CYCLE]));
  let findings = 0, quarantined = 0, withSignals = 0, competitors = 0;
  const limitations = [...spec.limitations, "Unverified public claim: a person must verify it before it counts as fact."];
  for (const i of items) {
    if (signal.aborted) throw new HandlerFailure("Cancelled", false);
    const ex = extractItem(i);
    if (ex.quarantined) quarantined++;
    if (ex.signals.length) withSignals++;
    await svc(async (tx) => {
      // Idempotent per item version: replace this item's evidence from a previous attempt or version.
      await tx.query(`delete from public.competitor_observations where finding_id in (select id from public.research_findings where discovery_item_id = $1)`, [i.id]);
      await tx.query(`delete from public.customer_problem_links where finding_id in (select id from public.research_findings where discovery_item_id = $1)`, [i.id]);
      await tx.query(`delete from public.research_findings where discovery_item_id = $1 and promoted_evidence_id is null`, [i.id]);
      const ids: string[] = [];
      // Quarantined text (looked like instructions) is kept for audit but never quoted as evidence.
      if (!ex.quarantined) {
        const quotes = ex.problemSentences.slice(0, 3);
        if (!quotes.length && (i.metrics.award_amount_usd != null || i.connectorId === "sec_edgar_fts")) {
          const first = `${i.title}. ${i.text}`.slice(0, 600);
          if (first.length >= 10) quotes.push({ text: first, signals: [] });
        }
        for (const q of quotes) {
          const quote = q.text.slice(0, 2000);
          if (quote.length < 10) continue;
          const r = (await tx.query<{ id: string }>(
            `insert into public.research_findings (organization_id, run_id, source_id, statement, quote, source_url, source_title, dimension, category, classification, stance, confidence,
                                                   simulated, provider, competitor_mentions, limitations, collected_at, discovery_item_id)
             values ($1,$2,null,$3,$4,$5,$6,$7,$8,'claim','supporting',$9,false,$10,$11,$12::jsonb,now(),$13) returning id`,
            [run.organizationId, run.id, `${spec.label} item states: ${quote}`.slice(0, 2000), quote, i.url, i.title.slice(0, 500), dimensionForSignal(q.signals[0] ?? ex.signals[0] ?? null),
              CATEGORY_FOR[spec.sourceType] ?? "other", spec.baseReliability >= 0.7 ? "medium" : "low", spec.id, i.organizations.slice(0, 10), JSON.stringify(limitations.slice(0, 8)), i.id]))[0];
          ids.push(r.id);
          findings++;
        }
        // Source-named organizations (filers, award recipients) are observed in this space — an unverified, sourced observation.
        if (ids.length && ["sec_edgar_fts", "usaspending_awards"].includes(i.connectorId)) {
          for (const name of i.organizations.slice(0, i.connectorId === "usaspending_awards" ? 1 : 3)) {
            const n = name.slice(0, 160);
            if (n.length < 2) continue;
            await tx.query(`insert into public.competitor_profiles (organization_id, name, normalized_name, last_researched_at) values ($1,$2,$3,now())
                            on conflict (organization_id, normalized_name) do update set last_researched_at = now()`, [run.organizationId, n, n.toLowerCase()]);
            const prof = (await tx.query<{ id: string }>(`select id from public.competitor_profiles where organization_id = $1 and normalized_name = $2`, [run.organizationId, n.toLowerCase()]))[0];
            await tx.query(`insert into public.competitor_observations (organization_id, competitor_id, kind, aspect, statement, source_url, finding_id, simulated, observed_at)
                            values ($1,$2,'observed',$3,$4,$5,$6,false,coalesce($7::timestamptz, now()))`,
              [run.organizationId, prof.id, i.connectorId === "usaspending_awards" ? "customers" : "positioning", `${i.connectorId === "usaspending_awards" ? "Received federal award" : "Filed with the SEC"}: ${i.title}`.slice(0, 2000), i.url, ids[0], i.publishedAt]);
            competitors++;
          }
        }
      }
      await tx.query(`update public.discovery_items set extraction = $2::jsonb where id = $1`, [i.id, JSON.stringify({ ...ex, findingIds: ids, version: i.version, label: "deterministic_extraction" })]);
    });
  }
  // Customer problems are created per signal by synthesis, not here.
  const stats = { analysed: items.length, withSignals, quarantined, findings, competitorObservations: competitors };
  await setStage(run.id, "analyze", stats);
  return { output: stats, agentRunId: null, message: `Analysed ${items.length} item(s): ${findings} evidence record(s), ${withSignals} with signals${quarantined ? `, ${quarantined} quarantined (instruction-like text)` : ""}` };
}

// ---------------------------------------------------------------------------
// 3. Synthesize
// ---------------------------------------------------------------------------
async function synthesizeCycle(run: CycleRow, source: SourceRow): Promise<HandlerResult> {
  const orgId = run.organizationId;
  const rows = await svc((tx) => tx.query<ItemRow>(
    `select ${ITEM_COLUMNS} from public.discovery_items where organization_id = $1 and extraction <> '{}'::jsonb and duplicate_of is null
        and coalesce(published_at, first_seen_at) > now() - make_interval(days => $2) order by coalesce(published_at, first_seen_at) desc limit 2000`, [orgId, CLUSTER_WINDOW_DAYS]));
  const ex = new Map<string, ItemExtraction>(rows.map((r) => [r.id, extractItem(r)]));
  const clusters = buildClusters(rows, ex);
  const findingIdsOf = (ids: string[]) => ids.flatMap((id) => ((rows.find((r) => r.id === id)?.extraction as { findingIds?: string[] })?.findingIds ?? []));
  const retrieve = run.stages.retrieve ?? {};
  const outcome = await svc(async (tx) => {
    const existing = await tx.query<{ id: string; title: string; problemStatement: string | null; targetCustomer: string | null }>(
      `select id, title, problem_statement as "problemStatement", target_customer as "targetCustomer" from public.opportunities where organization_id = $1 and archived_at is null order by created_at desc limit 500`, [orgId]);
    const known = (await tx.query<{ name: string }>(`select name from public.competitor_profiles where organization_id = $1 order by updated_at desc limit 300`, [orgId])).map((r) => r.name);
    let signals = 0, newCandidates = 0, refreshed = 0, missions = 0;
    const createdIds: string[] = [];
    for (const c of clusters) {
      const q = qualifies(c);
      const sig = (await tx.query<{ id: string }>(
        `insert into public.discovery_signals (organization_id, key, theme, label, primary_type, types, industry, industries, terms, item_ids, origins, connectors, metrics, status, status_reason, reliability, first_seen, last_seen, last_run_id)
         values ($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19)
         on conflict (organization_id, key) do update set theme = excluded.theme, label = excluded.label, primary_type = excluded.primary_type, types = excluded.types, industry = excluded.industry,
           industries = excluded.industries, terms = excluded.terms, item_ids = excluded.item_ids, origins = excluded.origins, connectors = excluded.connectors, metrics = excluded.metrics,
           status = excluded.status, status_reason = excluded.status_reason, reliability = excluded.reliability, first_seen = excluded.first_seen, last_seen = excluded.last_seen, last_run_id = excluded.last_run_id
         returning id`,
        [orgId, c.key, c.theme.slice(0, 300), c.label.slice(0, 400), c.primaryType, JSON.stringify(c.types), c.industry.slice(0, 120), JSON.stringify(c.industries), c.terms, c.itemIds, c.origins.length,
          c.connectors, JSON.stringify(c.metrics), q.ok ? "candidate" : "emerging", q.reason.slice(0, 1000), clusterReliability(c), c.firstSeen, c.lastSeen, run.id]))[0];
      signals++;
      if (!q.ok) continue;
      const intel = buildCandidate(c, rows, ex, { existing, knownCompetitors: known });
      const score = preliminaryScore(intel);
      const findingIds = findingIdsOf(c.itemIds).slice(0, 200);
      const open = (await tx.query<{ id: string }>(
        `select id from public.research_candidates where organization_id = $1 and discovery_signal_id = $2 and status in ('pending_review', 'research_requested')`, [orgId, sig.id]))[0];
      const decided = !open && (await tx.query(`select 1 from public.research_candidates where organization_id = $1 and discovery_signal_id = $2`, [orgId, sig.id])).length > 0;
      const values = [intel.title.slice(0, 200), intel.problemStatement.slice(0, 2000), (intel.targetCustomer ?? "unknown segment").slice(0, 300), findingIds, intel.independentSources,
        intel.duplicateOf?.id ?? null, intel.duplicateOf?.similarity ?? null, JSON.stringify(intel), c.industry.slice(0, 120), JSON.stringify({ ...score.evaluation, assessments: score.assessments, note: score.note })];
      if (open) {
        await tx.query(
          `update public.research_candidates set title = $2, problem_statement = $3, segment = $4, finding_ids = $5, sources = $6, duplicate_of = $7, similarity = $8, intelligence = $9::jsonb,
                  industry = $10, preliminary_score = $11::jsonb, run_id = $12 where id = $1`, [open.id, ...values, run.id]);
        refreshed++;
      } else if (!decided) {
        // A decided (accepted / rejected / merged) signal is not re-proposed; new evidence still updates the signal.
        const r = (await tx.query<{ id: string }>(
          `insert into public.research_candidates (organization_id, run_id, title, problem_statement, segment, finding_ids, sources, duplicate_of, similarity, intelligence, industry, preliminary_score, discovery_signal_id)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12::jsonb,$13) returning id`, [orgId, run.id, ...values, sig.id]))[0];
        createdIds.push(r.id);
        newCandidates++;
        // Customer problem from the cluster: unvalidated, research-sourced, severity unknown unless repeated cues.
        const prob = (await tx.query<{ id: string }>(
          `insert into public.customer_problems (organization_id, segment, description, frequency, severity, severity_evidence, existing_spend, wtp_evidence, alternatives, evidence_quality, source, research_run_id)
           values ($1,$2,$3,'unknown','unknown',$4,$5,$6,$7,$8,'research',$9) returning id`,
          [orgId, (intel.targetCustomer ?? "unknown segment").slice(0, 300), intel.problemStatement.slice(0, 2000), c.metrics.severity.basis.slice(0, 2000),
            c.metrics.existingSpending.value != null ? `$${c.metrics.existingSpending.value.toLocaleString("en-US")} in federal awards (USAspending.gov)` : null,
            c.metrics.willingnessToPay.value != null ? c.metrics.willingnessToPay.basis.slice(0, 2000) : null, intel.alternatives.join(", ").slice(0, 2000) || null, intel.evidenceQuality.grade, run.id]))[0];
        for (const fid of findingIds.slice(0, 50)) await tx.query(`insert into public.customer_problem_links (organization_id, problem_id, finding_id) values ($1,$2,$3) on conflict do nothing`, [orgId, prob.id, fid]);
        if (await queueAnalystMission(tx, orgId, r.id, intel.title, source.createdBy ?? run.requestedBy, run.id)) missions++;
      }
    }
    const failed = Number(retrieve.failed ?? 0);
    const stats = { items: rows.length, clusters: clusters.length, signals, qualifying: clusters.filter((c) => qualifies(c).ok).length, newCandidates, refreshed, missions, createdIds };
    await tx.query(`update public.research_runs set stats = $2::jsonb, stages = stages || jsonb_build_object('synthesize', $3::jsonb) where id = $1`,
      [run.id, JSON.stringify({ ...retrieve, ...stats, createdIds: undefined }), JSON.stringify({ ...stats, at: new Date().toISOString() })]);
    await closeCycle(tx, run, source, { ok: true, partial: failed > 0, error: failed ? `${failed} request(s) failed` : null, cursor: (retrieve.cursor as SourceCursor | undefined) ?? source.cursor, itemsSeen: Number(retrieve.created ?? 0) });
    return stats;
  });
  return { output: outcome, agentRunId: null, message: `${outcome.signals} signal(s), ${outcome.qualifying} with enough independent support; ${outcome.newCandidates} new candidate(s), ${outcome.refreshed} refreshed; ${outcome.missions} analyst mission(s) queued` };
}

/**
 * Queues an Opportunity analyst mission on a new candidate, as the person who
 * configured the source, with the tools their CURRENT role allows. Skipped
 * (not escalated) when that person is no longer a member.
 */
async function queueAnalystMission(tx: Queryable, orgId: string, candidateId: string, title: string, userId: string | null, runId: string): Promise<boolean> {
  if (!userId) return false;
  const m = (await tx.query<{ role: "owner" | "admin" | "analyst" | "viewer" }>(`select role from public.user_roles where organization_id = $1 and user_id = $2`, [orgId, userId]))[0];
  if (!m || !can(m.role, "agent.run")) return false;
  const p = agentProfile("opportunity_analyst")!;
  const tools = p.tools.filter((t) => GRANTABLE_TOOLS.includes(t) && (toolSpec(t)?.requires ?? []).every((perm) => can(m.role, perm)));
  const cv = (await tx.query<{ v: number }>(`select coalesce(max(cv.version), 0)::int as v from public.agent_config_versions cv join public.agents a on a.id = cv.agent_id where a.organization_id = $1 and a.key = $2`, [orgId, p.key]))[0]?.v ?? 0;
  const row = (await tx.query<{ id: string }>(
    `insert into public.agent_missions (organization_id, agent_key, runtime_version, config_version, objective, candidate_id, permissions, completion_criteria, max_tool_calls, max_children, idempotency_key, created_by, reasoning_mode)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,'deterministic') on conflict do nothing returning id`,
    [orgId, p.key, p.version, cv, `Analyse discovery candidate "${title}"`.slice(0, 2000), candidateId, tools, JSON.stringify(p.defaultCriteria), p.defaultBudget.maxToolCalls, p.defaultBudget.maxChildren,
      `discovery:${candidateId}`, userId]))[0];
  if (!row) return false;
  await enqueueMissionJob(tx, { id: row.id, organizationId: orgId, agentKey: p.key, createdBy: userId }, "agent_mission");
  await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','agent.mission_queued','agent_mission',$2,$3,$4::jsonb)`,
    [orgId, row.id, `Discovery queued an Opportunity analyst mission for candidate "${title}"`.slice(0, 1000), JSON.stringify({ candidateId, runId, onBehalfOf: userId, tools })]);
  return true;
}


// ---------------------------------------------------------------------------
// Scheduler (called from the worker tick)
// ---------------------------------------------------------------------------
let lastScheduled = 0;
export function resetDiscoverySchedulerForTests() { lastScheduled = 0; }

export interface ScheduleResult { queued: string[]; reconciled: number; skipped: { sourceId: string; reason: string }[] }

export async function scheduleDiscovery(now = new Date(), opts: { force?: boolean; intervalMs?: number } = {}): Promise<ScheduleResult> {
  const out: ScheduleResult = { queued: [], reconciled: 0, skipped: [] };
  if (!opts.force && Date.now() - lastScheduled < (opts.intervalMs ?? 60_000)) return out;
  lastScheduled = Date.now();
  await svc(async (tx) => {
    // Recovery: a cycle whose jobs all ended without closing it (worker crash, cancelled job, refused preflight) is closed as failed.
    const stuck = await tx.query<CycleRow & { lastError: string | null }>(
      `select r.id, r.organization_id as "organizationId", r.status, r.discovery_source_id as "sourceId", r.stages, r.requested_by as "requestedBy",
              (select j.last_error from public.agent_jobs j where j.research_run_id = r.id and j.state in ('failed', 'cancelled') order by j.finished_at desc nulls last limit 1) as "lastError"
         from public.research_runs r
        where r.mode = 'discovery' and r.status in ('queued', 'running')
          and not exists (select 1 from public.agent_jobs j where j.research_run_id = r.id and j.state not in ('succeeded', 'failed', 'cancelled'))
          and exists (select 1 from public.agent_jobs j where j.research_run_id = r.id)
        for update of r skip locked limit 50`);
    for (const r of stuck) {
      const s = r.sourceId ? (await tx.query<SourceRow>(`select ${SOURCE_COLUMNS} from public.discovery_sources where id = $1`, [r.sourceId]))[0] : undefined;
      if (s && (await closeCycle(tx, r, s, { ok: false, error: r.lastError ? `Cycle stopped: ${r.lastError}` : "Cycle stopped before finishing" }, now))) out.reconciled++;
      else if (!s) { await tx.query(`update public.research_runs set status = 'failed', error = 'The source was deleted', finished_at = now() where id = $1`, [r.id]); out.reconciled++; }
    }

    const due = await tx.query<SourceRow>(
      `select ${SOURCE_COLUMNS} from public.discovery_sources s
        where s.enabled and s.health <> 'paused' and (s.next_run_at is null or s.next_run_at <= $1)
          and not exists (select 1 from public.research_runs r where r.discovery_source_id = s.id and r.status in ('queued', 'running'))
        order by s.next_run_at nulls first limit 25 for update of s skip locked`, [now]);
    for (const s of due) {
      const skip = async (reason: string, retryMinutes: number) => {
        out.skipped.push({ sourceId: s.id, reason });
        await tx.query(`update public.discovery_sources set next_run_at = $2 where id = $1`, [s.id, new Date(now.getTime() + retryMinutes * 60_000)]);
      };
      if (!isSchedulable(s.connectorId)) { await skip(`Connector ${s.connectorId} cannot run`, 1440); continue; }
      const policy = (await tx.query<{ stop: boolean }>(`select emergency_stop as stop from public.ai_execution_policies where organization_id = $1`, [s.organizationId]))[0];
      if (policy?.stop) { await skip("Emergency stop is on", 60); continue; }
      if (!(await webRetrievalEnabled(tx, s.organizationId))) { await skip("Web retrieval is off", 60); continue; }
      const member = s.createdBy ? (await tx.query<{ role: string }>(`select role from public.user_roles where organization_id = $1 and user_id = $2`, [s.organizationId, s.createdBy]))[0] : undefined;
      if (!member || !can(member.role as "viewer", "agent.run")) { await skip("The person who configured this source is no longer an analyst or above in the organization", 1440); continue; }
      const r = await queueCycle(tx, s, { trigger: "schedule", requestedBy: s.createdBy!, idempotencyKey: scheduledCycleKey(s.id, s.nextRunAt, now) });
      // Provisional next run, so a slow cycle is not queued twice; the cycle's end sets the real one.
      await tx.query(`update public.discovery_sources set next_run_at = $2 where id = $1`, [s.id, new Date(now.getTime() + s.cadenceMinutes * 60_000)]);
      if (r.created) {
        out.queued.push(r.runId);
        await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','discovery.cycle_queued','research_run',$2,$3,$4::jsonb)`,
          [s.organizationId, r.runId, `Scheduled discovery cycle for ${s.label}`.slice(0, 1000), JSON.stringify({ sourceId: s.id, connectorId: s.connectorId })]);
      }
    }
  });
  return out;
}
