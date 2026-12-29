/**
 * Opportunity assessment — worker side (background worker only).
 *
 * An assessment is a research run (mode 'assessment') on one discovery
 * candidate, executed as two queued jobs:
 *
 *   assessment_retrieve  the public datasets the candidate needs (Census
 *                        County Business Patterns, NAICS titles, USAspending
 *                        by NAICS, Federal Register counts, SEC tickers and
 *                        reported revenue) through the public fetcher
 *                        (robots, rate limits, SSRF guard, size caps); cached
 *                        per organization with provenance and an expiry; one
 *                        research_sources row per request; failures isolated
 *   assessment_compute   deterministic assessment (src/lib/market) → a new
 *                        opportunity_assessments version, tier and bands on
 *                        the candidate → the Opportunity analyst mission
 *                        (once per candidate)
 *
 * No model is called and nothing is sent anywhere but the public data
 * endpoints. Missing data stays unknown in the assessment.
 */
import { getDb } from "@/lib/db";
import type { Queryable } from "@/lib/db/types";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { PublicSourceFetcher, type FetchPlan } from "@/lib/discovery/fetcher";
import { SourceError } from "@/lib/research/types";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";
import {
  CBP_VINTAGES, DATASETS, NAICS_TITLES_URL, SEC_REVENUE_CONCEPTS, SEC_TICKERS_URL, USASPENDING_NAICS_URL, cbpUrl, federalRegisterCountUrl, lastCompleteFiscalYear,
  matchSecCompany, normalizeCompanyName, parseCbp, parseFederalRegisterCount, parseNaicsTitles, parseSecRevenue, parseSecTickers, parseUsaspendingNaics, provenanceOf,
  secRevenueUrl, unzipEntries, usaspendingNaicsBody, type CbpStatistic, type DatasetKey, type FederalSpend, type Provenance, type RegulatoryActivity, type SecCompany, type SecRevenue,
} from "@/lib/market/datasets";
import { assess, dataNeeds, type Assumptions, type MarketData } from "@/lib/market/assessment";
import type { CompetitorRecord } from "@/lib/market/competition";
import type { DemandItem } from "@/lib/market/demand";
import type { Sourced } from "@/lib/market/market";
import { isProfileKey, type DimensionKey } from "@/lib/market/profiles";
import { agentProfile, GRANTABLE_TOOLS, toolSpec } from "@/lib/agents/registry";
import { enqueueMissionJob } from "@/lib/agents/queue";
import { webRetrievalEnabled } from "@/lib/services/research";
import { ASSESSMENT_AGENT_KEY, ASSESSMENT_STEPS, isAssessmentStep, queueAssessment } from "@/lib/market/assessment-queue";
import { HandlerFailure, type HandlerResult } from "./handlers";
import type { ClaimedJob } from "./queue";

export { ASSESSMENT_AGENT_KEY, ASSESSMENT_STEPS, isAssessmentStep, queueAssessment };

let fetcherOverride: PublicSourceFetcher | null = null;
/** Tests inject a fetcher with mocked HTTP and DNS. */
export function setAssessmentFetcherForTests(f: PublicSourceFetcher | null) { fetcherOverride = f; }
const fetcher = () => fetcherOverride ?? new PublicSourceFetcher({ maxBytes: 2_000_000, maxDatasetBytes: 8_000_000 });
const svc = async <T>(fn: (tx: Queryable) => Promise<T>) => (await getDb()).withService(fn);

interface RunRow { id: string; organizationId: string; status: string; candidateId: string; requestedBy: string | null; stages: Record<string, Record<string, unknown>>; trigger: string }
interface CandRow { id: string; title: string; status: string; intelligence: CandidateIntelligence | null; findingIds: string[]; signalId: string | null; assumptions: Assumptions; opportunityId: string | null; latestAssessmentId: string | null }

async function loadRun(job: ClaimedJob): Promise<{ run: RunRow; cand: CandRow }> {
  return svc(async (tx) => {
    const run = (await tx.query<RunRow>(
      `select id, organization_id as "organizationId", status, candidate_id as "candidateId", requested_by as "requestedBy", stages, trigger
         from public.research_runs where id = $1 and organization_id = $2 and mode = 'assessment'`, [job.researchRunId, job.organizationId]))[0];
    if (!run) throw new HandlerFailure("Assessment not found", false);
    if (run.status === "cancelled") throw new HandlerFailure("Assessment was cancelled", false);
    const cand = (await tx.query<CandRow>(
      `select id, title, status, intelligence, finding_ids as "findingIds", discovery_signal_id as "signalId", assumptions, opportunity_id as "opportunityId", latest_assessment_id as "latestAssessmentId"
         from public.research_candidates where id = $1 and organization_id = $2`, [run.candidateId, run.organizationId]))[0];
    if (!cand?.intelligence) throw new HandlerFailure("The candidate has no discovery intelligence to assess", false);
    return { run, cand };
  });
}

async function setStage(runId: string, key: string, value: Record<string, unknown>) {
  await svc((tx) => tx.query(
    `update public.research_runs set stages = stages || jsonb_build_object($2::text, $3::jsonb), status = case when status = 'queued' then 'running' else status end,
            started_at = coalesce(started_at, now()) where id = $1 and status in ('queued', 'running')`, [runId, key, JSON.stringify({ ...value, at: new Date().toISOString() })]));
}

async function closeRun(tx: Queryable, run: RunRow, o: { ok: boolean; partial?: boolean; error?: string | null; stats?: Record<string, unknown> }) {
  const r = await tx.query(
    `update public.research_runs set status = $2, error = $3, finished_at = now(), stats = coalesce($4::jsonb, stats) where id = $1 and status in ('queued', 'running') returning id`,
    [run.id, o.ok ? (o.partial ? "partial" : "completed") : "failed", o.error?.slice(0, 4000) ?? null, o.stats ? JSON.stringify(o.stats) : null]);
  return r.length > 0;
}

export async function runAssessmentStep(_ctx: AuthContext, job: ClaimedJob, signal: AbortSignal): Promise<HandlerResult> {
  const { run, cand } = await loadRun(job);
  const lastAttempt = job.attempts >= job.maxAttempts;
  try {
    switch (job.stepKey) {
      case "assessment_retrieve": return await retrieveData(run, cand, signal);
      case "assessment_compute": return await compute(run, cand);
      default: throw new HandlerFailure(`Unknown assessment step ${job.stepKey}`, false);
    }
  } catch (e) {
    const f = e instanceof HandlerFailure ? e : new HandlerFailure((e as Error).message, true);
    if (!signal.aborted && (!f.retryable || lastAttempt)) await svc((tx) => closeRun(tx, run, { ok: false, error: `${job.stepKey}: ${f.message}` }));
    throw f;
  }
}

// ---------------------------------------------------------------------------
// Statistics cache
// ---------------------------------------------------------------------------
interface StatRow { subject: string; vintage: string; value: unknown; provenance: Provenance }

async function freshSubjects(tx: Queryable, orgId: string, dataset: DatasetKey, subjects: string[], vintage: string): Promise<Set<string>> {
  if (!subjects.length) return new Set();
  const rows = await tx.query<{ subject: string }>(
    `select subject from public.market_statistics where organization_id = $1 and dataset = $2 and vintage = $3 and subject = any($4::text[]) and expires_at > now()`, [orgId, dataset, vintage, subjects]);
  return new Set(rows.map((r) => r.subject));
}

async function putStat(tx: Queryable, orgId: string, runId: string, dataset: DatasetKey, subject: string, vintage: string, value: unknown, prov: Provenance) {
  const days = DATASETS[dataset].refreshDays;
  await tx.query(
    `insert into public.market_statistics (organization_id, dataset, subject, vintage, value, provenance, run_id, retrieved_at, expires_at)
     values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$8::timestamptz + make_interval(days => $9))
     on conflict (organization_id, dataset, subject, vintage) do update set value = excluded.value, provenance = excluded.provenance, run_id = excluded.run_id,
       retrieved_at = excluded.retrieved_at, expires_at = excluded.expires_at`,
    [orgId, dataset, subject.slice(0, 200), vintage, JSON.stringify(value), JSON.stringify(prov), runId, prov.retrievedAt, days]);
}

async function readStats(tx: Queryable, orgId: string, dataset: DatasetKey, subjects?: string[]): Promise<StatRow[]> {
  return tx.query<StatRow>(
    `select subject, vintage, value, provenance from public.market_statistics where organization_id = $1 and dataset = $2 and ($3::text[] is null or subject = any($3::text[]))`,
    [orgId, dataset, subjects ?? null]);
}

// ---------------------------------------------------------------------------
// 1. Retrieve
// ---------------------------------------------------------------------------
const since24Months = (now: Date) => new Date(Date.UTC(now.getUTCFullYear() - 2, now.getUTCMonth(), 1)).toISOString().slice(0, 10);

async function retrieveData(run: RunRow, cand: CandRow, signal: AbortSignal): Promise<HandlerResult> {
  const orgId = run.organizationId;
  const needs = dataNeeds(cand.intelligence!);
  const stats = { requests: 0, succeeded: 0, failed: 0, notReported: 0, cached: 0, stored: 0, skipped: [] as string[], failures: [] as string[] };
  if (!(await svc((tx) => webRetrievalEnabled(tx, orgId)))) {
    stats.skipped.push("Web retrieval is off for this organization: only previously retrieved statistics are used.");
    await setStage(run.id, "retrieve", stats);
    return { output: stats, agentRunId: null, message: "Web retrieval is off: assessment uses cached public statistics only" };
  }
  await svc((tx) => tx.query(`delete from public.research_sources where run_id = $1 and organization_id = $2`, [run.id, orgId]));
  const f = fetcher();
  const log = async (key: DatasetKey, plan: FetchPlan, r: { ok: true; status: number; finalUrl: string; bytes: number; sha256: string; at: Date; n: number } | { ok: false; error: string; absentOk?: boolean }) => {
    const spec = DATASETS[key].connector;
    stats.requests++;
    if (r.ok) {
      stats.succeeded++;
      await svc((tx) => tx.query(
        `insert into public.research_sources (organization_id, run_id, url, final_url, title, provider, kind, simulated, status, http_status, robots, bytes, sha256, findings, retrieved_at)
         values ($1,$2,$3,$4,$5,$6,'web',false,'retrieved',$7,'allowed',$8,$9,$10,$11)`,
        [orgId, run.id, plan.url.slice(0, 2000), r.finalUrl.slice(0, 2000), `${DATASETS[key].label}${plan.label ? `: ${plan.label}` : ""}`.slice(0, 500), spec.id, r.status, r.bytes, r.sha256, r.n, r.at]));
    } else {
      const http = Number(r.error.match(/\bHTTP (\d{3})\b/)?.[1] ?? NaN);
      // A 404 where absence is an answer (a company that does not report one XBRL concept) is logged, not counted as a failure.
      if (r.absentOk && http === 404) stats.notReported++;
      else { stats.failed++; stats.failures.push(`${DATASETS[key].label}: ${r.error}`.slice(0, 300)); }
      await svc((tx) => tx.query(
        `insert into public.research_sources (organization_id, run_id, url, title, provider, kind, simulated, status, http_status, robots, error)
         values ($1,$2,$3,$4,$5,'web',false,'failed',$6,$7,$8)`,
        [orgId, run.id, plan.url.slice(0, 2000), DATASETS[key].label.slice(0, 500), spec.id, Number.isFinite(http) ? http : null, /robots/i.test(r.error) ? "disallowed" : /^Refused/.test(r.error) ? "not_checked" : "unavailable", r.error.slice(0, 1000)]));
    }
  };
  const get = async (key: DatasetKey, plan: FetchPlan, absentOk = false) => {
    if (signal.aborted) throw new HandlerFailure("Cancelled", false);
    try { return await f.fetch(DATASETS[key].connector, plan, signal); }
    catch (e) {
      if (signal.aborted) throw new HandlerFailure("Cancelled", false);
      await log(key, plan, { ok: false, absentOk, error: (e instanceof SourceError ? e.message : (e as Error).message) });
      return null;
    }
  };
  const provAt = (key: DatasetKey, url: string, vintage: string, sha: string | null, at: Date) => provenanceOf(key, { url, vintage, retrievedAt: at.toISOString(), sha256: sha });

  const codes = needs.naicsCodes;
  // County Business Patterns: one national file per vintage; keep only the codes this candidate needs.
  for (const year of CBP_VINTAGES) {
    if (!codes.length) break;
    const have = await svc((tx) => freshSubjects(tx, orgId, "census_cbp", codes, String(year)));
    if (codes.every((c) => have.has(c))) { stats.cached += codes.length; continue; }
    const plan: FetchPlan = { url: cbpUrl(year), accept: "zip", label: `${year} national file` };
    const res = await get("census_cbp", plan);
    if (!res?.data) { if (res) await log("census_cbp", plan, { ok: false, error: "Empty download" }); continue; }
    let rows: CbpStatistic[];
    try {
      const entry = unzipEntries(res.data).find((e) => /\.txt$|\.csv$/i.test(e.name));
      if (!entry) throw new Error("No data file in the ZIP");
      rows = parseCbp(entry.data.toString("latin1"));
    } catch (e) { await log("census_cbp", plan, { ok: false, error: `Could not read the file: ${(e as Error).message}` }); continue; }
    await log("census_cbp", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: rows.length });
    const prov = provAt("census_cbp", res.finalUrl, String(year), res.sha256, res.requestedAt);
    await svc(async (tx) => {
      for (const c of codes) {
        const row = rows.find((r) => r.naics === c);
        await putStat(tx, orgId, run.id, "census_cbp", c, String(year), row ?? { published: false }, prov);
        stats.stored++;
      }
    });
  }
  // NAICS titles.
  const titleCodes = codes.filter((c) => c !== "total");
  if (titleCodes.length) {
    const have = await svc((tx) => freshSubjects(tx, orgId, "census_naics_titles", titleCodes, "2017"));
    if (!titleCodes.every((c) => have.has(c))) {
      const plan: FetchPlan = { url: NAICS_TITLES_URL, accept: "csv", label: "NAICS 2017 titles" };
      const res = await get("census_naics_titles", plan);
      if (res) {
        const t = parseNaicsTitles(res.body);
        await log("census_naics_titles", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: Object.keys(t).length });
        const prov = provAt("census_naics_titles", res.finalUrl, "2017", res.sha256, res.requestedAt);
        await svc(async (tx) => { for (const c of titleCodes) { await putStat(tx, orgId, run.id, "census_naics_titles", c, "2017", t[c] ? { title: t[c] } : { published: false }, prov); stats.stored++; } });
      }
    } else stats.cached += titleCodes.length;
  }
  // Federal contract obligations by NAICS (last complete fiscal year).
  const fy = lastCompleteFiscalYear();
  const fedHave = await svc((tx) => freshSubjects(tx, orgId, "usaspending_naics", titleCodes, `FY${fy}`));
  for (const c of titleCodes.slice(0, 6)) {
    if (fedHave.has(c)) { stats.cached++; continue; }
    // USAspending filters by 2–6 digit codes; CBP's 2-digit sectors ("31") work as prefixes there too.
    const plan: FetchPlan = { url: USASPENDING_NAICS_URL, method: "POST", body: usaspendingNaicsBody(c, fy), accept: "json", label: `NAICS ${c}, FY${fy}` };
    const res = await get("usaspending_naics", plan);
    if (!res) continue;
    let spend: FederalSpend;
    try { spend = parseUsaspendingNaics(JSON.parse(res.body), c, fy); } catch { await log("usaspending_naics", plan, { ok: false, error: "Response was not valid JSON" }); continue; }
    await log("usaspending_naics", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: 1 });
    await svc((tx) => putStat(tx, orgId, run.id, "usaspending_naics", c, `FY${fy}`, spend, provAt("usaspending_naics", res.finalUrl, `FY${fy}`, res.sha256, res.requestedAt)));
    stats.stored++;
  }
  // Federal Register activity on the segment or industry phrase.
  if (needs.regulatoryPhrase) {
    const since = since24Months(new Date());
    const vintage = `since:${since}`;
    const have = await svc((tx) => freshSubjects(tx, orgId, "federal_register_count", [needs.regulatoryPhrase!], vintage));
    if (!have.size) {
      const plan: FetchPlan = { url: federalRegisterCountUrl(needs.regulatoryPhrase, since), accept: "json", label: needs.regulatoryPhrase };
      const res = await get("federal_register_count", plan);
      if (res) {
        try {
          const act = parseFederalRegisterCount(JSON.parse(res.body), needs.regulatoryPhrase, since);
          await log("federal_register_count", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: act.documents ?? 0 });
          await svc((tx) => putStat(tx, orgId, run.id, "federal_register_count", needs.regulatoryPhrase!, vintage, act, provAt("federal_register_count", res.finalUrl, vintage, res.sha256, res.requestedAt)));
          stats.stored++;
        } catch { await log("federal_register_count", plan, { ok: false, error: "Response was not valid JSON" }); }
      }
    } else stats.cached++;
  }
  // SEC: exact-name match of named competitors to filers, then their latest reported annual revenue.
  const names = needs.competitorNames.map((n) => ({ n, key: `name:${normalizeCompanyName(n)}` })).filter((x) => x.key.length > 7);
  if (names.length) {
    const have = await svc((tx) => freshSubjects(tx, orgId, "sec_company_tickers", names.map((x) => x.key), "current"));
    const missing = names.filter((x) => !have.has(x.key));
    stats.cached += names.length - missing.length;
    if (missing.length) {
      const plan: FetchPlan = { url: SEC_TICKERS_URL, accept: "json", label: "company tickers" };
      const res = await get("sec_company_tickers", plan);
      if (res) {
        let cos: SecCompany[] = [];
        try { cos = parseSecTickers(JSON.parse(res.body)); } catch { await log("sec_company_tickers", plan, { ok: false, error: "Response was not valid JSON" }); }
        if (cos.length) {
          await log("sec_company_tickers", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: cos.length });
          const prov = provAt("sec_company_tickers", res.finalUrl, "current", res.sha256, res.requestedAt);
          await svc(async (tx) => { for (const x of missing) { const m = matchSecCompany(x.n, cos); await putStat(tx, orgId, run.id, "sec_company_tickers", x.key, "current", { match: m ? { cik: m.cik, ticker: m.ticker, title: m.title } : null }, prov); stats.stored++; } });
        }
      }
    }
    const matched = (await svc((tx) => readStats(tx, orgId, "sec_company_tickers", names.map((x) => x.key))))
      .map((r) => (r.value as { match: SecCompany | null }).match).filter((m): m is SecCompany => Boolean(m)).slice(0, 5);
    for (const m of matched) {
      const subj = `cik:${m.cik}`;
      if ((await svc((tx) => freshSubjects(tx, orgId, "sec_company_revenue", [subj], "latest"))).size) { stats.cached++; continue; }
      for (const concept of SEC_REVENUE_CONCEPTS) {
        const plan: FetchPlan = { url: secRevenueUrl(m.cik, concept), accept: "json", label: `${m.title}: ${concept}` };
        const res = await get("sec_company_revenue", plan, true);
        if (!res) continue;
        let rev: SecRevenue;
        try { rev = parseSecRevenue(JSON.parse(res.body), m.cik, concept); } catch { await log("sec_company_revenue", plan, { ok: false, error: "Response was not valid JSON" }); continue; }
        await log("sec_company_revenue", plan, { ok: true, status: res.status, finalUrl: res.finalUrl, bytes: res.bytes, sha256: res.sha256, at: res.requestedAt, n: rev.revenueUsd != null ? 1 : 0 });
        if (rev.revenueUsd == null) continue;
        await svc((tx) => putStat(tx, orgId, run.id, "sec_company_revenue", subj, "latest", rev, provAt("sec_company_revenue", res.finalUrl, rev.fiscalYear ? `FY${rev.fiscalYear}` : "latest", res.sha256, res.requestedAt)));
        stats.stored++;
        break;
      }
    }
  }
  await setStage(run.id, "retrieve", stats);
  return { output: stats, agentRunId: null, message: `Public market data: ${stats.succeeded}/${stats.requests} request(s) succeeded, ${stats.cached} cached, ${stats.stored} statistic(s) stored${stats.failed ? `; ${stats.failed} failed (left unknown)` : ""}` };
}

// ---------------------------------------------------------------------------
// 2. Compute
// ---------------------------------------------------------------------------
export async function loadMarketData(tx: Queryable, orgId: string, codes: string[], phrase: string | null): Promise<MarketData> {
  const cbp = await readStats(tx, orgId, "census_cbp", codes);
  const sourcedOf = <T>(r: StatRow): Sourced<T> => ({ value: r.value as T, provenance: r.provenance });
  const published = (r: StatRow) => (r.value as { published?: boolean }).published !== false;
  const [cur, prior] = [String(CBP_VINTAGES[0]), String(CBP_VINTAGES[1])];
  const cbpCurrent = new Map(cbp.filter((r) => r.vintage === cur && published(r)).map((r) => [r.subject, sourcedOf<CbpStatistic>(r)]));
  const cbpPrior = new Map(cbp.filter((r) => r.vintage === prior && published(r)).map((r) => [r.subject, sourcedOf<CbpStatistic>(r)]));
  const titles: Record<string, string> = {};
  for (const r of await readStats(tx, orgId, "census_naics_titles", codes)) { const t = (r.value as { title?: string }).title; if (t) titles[r.subject] = t; }
  const fed = await readStats(tx, orgId, "usaspending_naics", codes);
  const latestFy = fed.map((r) => r.vintage).sort().pop();
  const federal = new Map(fed.filter((r) => r.vintage === latestFy).map((r) => [r.subject, sourcedOf<FederalSpend>(r)]));
  const reg = phrase ? (await readStats(tx, orgId, "federal_register_count", [phrase])).sort((a, b) => b.vintage.localeCompare(a.vintage))[0] : undefined;
  return { cbpCurrent, cbpPrior, titles, federal, regulatory: reg ? sourcedOf<RegulatoryActivity>(reg) : null };
}

/** Everything the assessment reads for one candidate, from the database (shared with the read-only preview in services). */
export async function loadAssessmentInputs(tx: Queryable, orgId: string, cand: CandRow) {
  const intel = cand.intelligence!;
  const needs = dataNeeds(intel);
  const signalItems = cand.signalId ? (await tx.query<{ ids: string[] }>(`select item_ids as ids from public.discovery_signals where id = $1 and organization_id = $2`, [cand.signalId, orgId]))[0]?.ids ?? [] : [];
  const ids = [...new Set([...intel.supportingEvidence.map((e) => e.itemId), ...signalItems])].slice(0, 300);
  const items = (await tx.query<{ id: string; connectorId: string; url: string; title: string; text: string; origin: string; publishedAt: string | null; flags: string[]; metrics: Record<string, number> }>(
    `select id, connector_id as "connectorId", url, title, text, origin, published_at::text as "publishedAt", flags, metrics from public.discovery_items
      where organization_id = $1 and id = any($2::uuid[]) and duplicate_of is null`, [orgId, ids])).map((r): DemandItem => ({
    id: r.id, connectorId: r.connectorId, url: r.url, title: r.title, text: r.text, origin: r.origin, publishedAt: r.publishedAt,
    quarantined: r.flags.includes("possible_prompt_injection"), simulated: false, awardAmountUsd: typeof r.metrics?.award_amount_usd === "number" ? r.metrics.award_amount_usd : null,
  }));
  const names = intel.competitors.slice(0, 15).map((n) => n.toLowerCase().trim());
  const profiles = await tx.query<{ id: string; name: string; website: string | null; lastResearchedAt: string | null }>(
    `select p.id, p.name, p.website, p.last_researched_at::text as "lastResearchedAt" from public.competitor_profiles p
      where p.organization_id = $1 and (p.normalized_name = any($2::text[]) or exists (select 1 from public.competitor_links l where l.competitor_id = p.id and l.opportunity_id = $3))
      limit 20`, [orgId, names, cand.opportunityId]);
  const obs = profiles.length ? await tx.query<{ competitorId: string; aspect: string; statement: string; sourceUrl: string | null; observedAt: string; kind: "observed" | "analysis" }>(
    `select competitor_id as "competitorId", aspect, statement, source_url as "sourceUrl", observed_at::text as "observedAt", kind from public.competitor_observations
      where organization_id = $1 and competitor_id = any($2::uuid[]) and not simulated order by observed_at desc limit 300`, [orgId, profiles.map((p) => p.id)]) : [];
  const secMatches = await readStats(tx, orgId, "sec_company_tickers", profiles.map((p) => `name:${normalizeCompanyName(p.name)}`).concat(intel.competitors.map((n) => `name:${normalizeCompanyName(n)}`)));
  const revenue = await readStats(tx, orgId, "sec_company_revenue");
  const secFor = (name: string): CompetitorRecord["sec"] => {
    const m = (secMatches.find((r) => r.subject === `name:${normalizeCompanyName(name)}`)?.value as { match: SecCompany | null } | undefined)?.match;
    if (!m) return null;
    const rv = revenue.find((r) => r.subject === `cik:${m.cik}`);
    const v = rv?.value as SecRevenue | undefined;
    return { cik: m.cik, ticker: m.ticker, revenueUsd: v?.revenueUsd ?? null, fiscalYear: v?.fiscalYear ?? null, provenance: rv?.provenance ?? null };
  };
  const competitors: CompetitorRecord[] = profiles.map((p) => ({
    name: p.name, profiled: true, website: p.website, lastResearchedAt: p.lastResearchedAt,
    observations: obs.filter((o) => o.competitorId === p.id).map((o) => ({ aspect: o.aspect, statement: o.statement, sourceUrl: o.sourceUrl, observedAt: o.observedAt, kind: o.kind })),
    sec: secFor(p.name),
  }));
  for (const n of intel.competitors) if (!competitors.some((c) => c.name.toLowerCase() === n.toLowerCase())) competitors.push({ name: n, profiled: false, website: null, lastResearchedAt: null, observations: [], sec: secFor(n) });
  const verified = (await tx.query<{ n: number }>(
    `select count(*)::int as n from public.research_findings f join public.opportunity_evidence e on e.id = f.promoted_evidence_id
      where f.organization_id = $1 and f.id = any($2::uuid[]) and e.evidence_status = 'verified_fact'`, [orgId, cand.findingIds]))[0]?.n ?? 0;
  // Recorded experiment results for the promoted opportunity and for the candidate itself (Stage E).
  const validation = (await tx.query<{ validated: number; invalidated: number; inconclusive: number }>(
    `select count(*) filter (where outcome = 'supported')::int as validated, count(*) filter (where outcome = 'refuted')::int as invalidated, count(*) filter (where outcome = 'inconclusive')::int as inconclusive
       from public.validation_experiments where organization_id = $1 and status = 'completed' and (opportunity_id = $2 or candidate_id = $3)`, [orgId, cand.opportunityId, cand.id]))[0];
  const cal = (await tx.query<{ weights: Record<string, Record<string, number>> }>(`select weights from public.ranking_calibrations where organization_id = $1 and status = 'applied'`, [orgId]))[0];
  const market = await loadMarketData(tx, orgId, needs.naicsCodes, needs.regulatoryPhrase);
  return { items, competitors, verified, validation, market, calibration: cal?.weights ?? null };
}

async function compute(run: RunRow, cand: CandRow): Promise<HandlerResult> {
  const orgId = run.organizationId;
  const out = await svc(async (tx) => {
    const inp = await loadAssessmentInputs(tx, orgId, cand);
    const profileKey = cand.assumptions?.profile && isProfileKey(cand.assumptions.profile) ? cand.assumptions.profile : null;
    const a0 = assess({ candidateStatus: cand.status, intelligence: cand.intelligence!, items: inp.items, market: inp.market, competitors: inp.competitors, verifiedEvidence: inp.verified, validation: inp.validation, assumptions: cand.assumptions, generatedAt: new Date().toISOString() });
    const weights = inp.calibration?.[profileKey ?? a0.profile] as Partial<Record<DimensionKey, number>> | undefined;
    const a = weights ? assess({ candidateStatus: cand.status, intelligence: cand.intelligence!, items: inp.items, market: inp.market, competitors: inp.competitors, verifiedEvidence: inp.verified, validation: inp.validation, assumptions: cand.assumptions, weights, generatedAt: a0.generatedAt }) : a0;
    const version = ((await tx.query<{ v: number }>(`select coalesce(max(version), 0)::int as v from public.opportunity_assessments where candidate_id = $1`, [cand.id]))[0]?.v ?? 0) + 1;
    const inputs = {
      vintages: a.sources.map((s) => ({ dataset: s.dataset, vintage: s.vintage, url: s.url, sha256: s.sha256 })), items: inp.items.length, competitors: inp.competitors.length,
      verifiedEvidence: inp.verified, validation: inp.validation, assumptions: cand.assumptions ?? {}, calibrated: Boolean(weights), trigger: run.trigger,
    };
    const row = (await tx.query<{ id: string }>(
      `insert into public.opportunity_assessments (organization_id, candidate_id, version, run_id, profile, tier, commercial_band, demand_band, assessment, inputs)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb) returning id`,
      [orgId, cand.id, version, run.id, a.profile, a.priority.tier, a.commercial.band, a.demand.score.band, JSON.stringify(a), JSON.stringify(inputs)]))[0];
    await tx.query(`update public.research_candidates set tier = $2, commercial_band = $3, demand_band = $4, latest_assessment_id = $5, assessed_at = now() where id = $1`,
      [cand.id, a.priority.tier, a.commercial.band, a.demand.score.band, row.id]);
    const mission = cand.status === "pending_review" || cand.status === "research_requested" ? await queueAnalystMission(tx, orgId, cand.id, cand.title, run.requestedBy, run.id) : false;
    const answered = a.questions.filter((q) => q.answer != null).length;
    const stats = { version, tier: a.priority.tier, commercialBand: a.commercial.band, demandBand: a.demand.score.band, answered, questions: a.questions.length, mission, sources: a.sources.length };
    const retrieve = run.stages.retrieve ?? {};
    await tx.query(`update public.research_runs set stages = stages || jsonb_build_object('compute', $2::jsonb) where id = $1`, [run.id, JSON.stringify({ ...stats, at: new Date().toISOString() })]);
    const failed = Number(retrieve.failed ?? 0);
    await closeRun(tx, run, { ok: true, partial: failed > 0, error: failed ? `${failed} data request(s) failed; those figures are unknown` : null, stats: { ...retrieve, ...stats } });
    await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','candidate.assessed','research_candidate',$2,$3,$4::jsonb)`,
      [orgId, cand.id, `Assessed "${cand.title}" (v${version}): ${a.priority.label}`.slice(0, 1000), JSON.stringify({ runId: run.id, assessmentId: row.id, ...stats })]);
    return stats;
  });
  return { output: out, agentRunId: null, message: `Assessment v${out.version}: ${out.tier.replace(/_/g, " ")}; ${out.answered}/${out.questions} questions answered from evidence${out.mission ? "; analyst mission queued" : ""}` };
}

/**
 * Queues the Opportunity analyst mission on a candidate (once), as the
 * person who requested the work, with the tools their CURRENT role allows.
 */
export async function queueAnalystMission(tx: Queryable, orgId: string, candidateId: string, title: string, userId: string | null, runId: string): Promise<boolean> {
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
    [orgId, row.id, `Queued an Opportunity analyst mission for candidate "${title}"`.slice(0, 1000), JSON.stringify({ candidateId, runId, onBehalfOf: userId, tools })]);
  return true;
}

// ---------------------------------------------------------------------------
// Recovery (called from the scheduler) and bounded follow-ups
// ---------------------------------------------------------------------------
export async function reconcileAssessments(tx: Queryable): Promise<number> {
  const stuck = await tx.query<RunRow & { lastError: string | null }>(
    `select r.id, r.organization_id as "organizationId", r.status, r.candidate_id as "candidateId", r.requested_by as "requestedBy", r.stages, r.trigger,
            (select j.last_error from public.agent_jobs j where j.research_run_id = r.id and j.state in ('failed', 'cancelled') order by j.finished_at desc nulls last limit 1) as "lastError"
       from public.research_runs r
      where r.mode = 'assessment' and r.status in ('queued', 'running')
        and not exists (select 1 from public.agent_jobs j where j.research_run_id = r.id and j.state not in ('succeeded', 'failed', 'cancelled'))
        and exists (select 1 from public.agent_jobs j where j.research_run_id = r.id)
      for update of r skip locked limit 50`);
  let n = 0;
  for (const r of stuck) if (await closeRun(tx, r, { ok: false, error: r.lastError ? `Assessment stopped: ${r.lastError}` : "Assessment stopped before finishing" })) n++;
  return n;
}

export const FOLLOW_UP_INTERVAL_HOURS = 24;

/**
 * An agent asked for more evidence on a candidate: re-assess it (retrieving
 * any data now available), at most once per FOLLOW_UP_INTERVAL_HOURS.
 */
export async function requestFollowUpAssessment(tx: Queryable, orgId: string, candidateId: string, requestedBy: string | null, reason: string): Promise<boolean> {
  const c = (await tx.query<{ id: string; title: string }>(
    `update public.research_candidates set follow_up_at = now()
      where id = $1 and organization_id = $2 and discovery_signal_id is not null and status in ('pending_review', 'research_requested')
        and (assessed_at is null or assessed_at < now() - make_interval(hours => $3))
        and (follow_up_at is null or follow_up_at < now() - make_interval(hours => $3)) returning id, title`, [candidateId, orgId, FOLLOW_UP_INTERVAL_HOURS]))[0];
  if (!c) return false;
  const r = await queueAssessment(tx, { id: c.id, organizationId: orgId, title: c.title }, { trigger: "follow_up", requestedBy, idempotencyKey: `follow_up:${c.id}:${new Date().toISOString().slice(0, 13)}` });
  if (r.created) await tx.query(`insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, metadata) values ($1,null,'system','candidate.reassessment_queued','research_candidate',$2,$3,$4::jsonb)`,
    [orgId, c.id, `An agent requested more evidence on "${c.title}": re-assessment queued`.slice(0, 1000), JSON.stringify({ runId: r.runId, reason: reason.slice(0, 500) })]);
  return r.created;
}
