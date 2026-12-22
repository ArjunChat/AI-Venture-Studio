/**
 * Continuous opportunity discovery — request side.
 *
 * People configure sources, start or cancel cycles and decide candidates
 * here. Cycles are queued for the background worker and NEVER run in a web
 * request. The overview reports what actually happened (cycles, items,
 * failures, worker heartbeat); when no worker is running it says so instead
 * of implying continuous operation.
 *
 * Candidate decisions: research requests are analyst-level; reject and merge
 * are admin decisions; promotion to an opportunity needs an APPROVED approval
 * (enforced again by a database guard).
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { getDb } from "@/lib/db";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { CONNECTORS, connector, isSchedulable, type SourceConnectorSpec } from "@/lib/discovery/connectors";
import { validateSourceConfig, type SourceConfig } from "@/lib/discovery/adapters";
import { clampCadence } from "@/lib/discovery/schedule";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";
import { DEFAULT_WORKER_CONFIG } from "@/lib/execution/worker-policy";
import { queueCycle } from "@/lib/discovery/cycle-queue";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";
import { cancelResearch, webRetrievalEnabled } from "./research";
import { createOpportunity } from "./opportunities";
import { requestApproval } from "./approvals";
import { startMission } from "./agent-missions";
import { recordDecisionOutcome } from "./assessments";

const list = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/\r?\n|,(?=\s*https?:)|;/) : [])
  .map((x) => String(x).trim()).filter(Boolean).map((x) => x.slice(0, len)).slice(0, max);

const sourceSchema = z.object({
  connectorId: z.string().trim().refine((id) => isSchedulable(id), "This connector cannot be scheduled (it is blocked, needs configuration, is paid or not implemented)"),
  label: z.string().trim().min(3).max(120),
  terms: z.unknown().optional().transform((v) => list(v, 10, 120)),
  urls: z.unknown().optional().transform((v) => list(v, 10, 2000)),
  forms: z.unknown().optional().transform((v) => list(v, 5, 20)),
  cadenceMinutes: z.coerce.number().int().optional(),
  enabled: z.union([z.boolean(), z.literal("on"), z.literal("true"), z.literal("false"), z.literal("")]).optional().transform((v) => v === undefined ? true : v === true || v === "on" || v === "true"),
});
const updateSchema = sourceSchema.omit({ connectorId: true }).partial().extend({ resetHealth: z.union([z.boolean(), z.literal("on"), z.literal("true")]).optional().transform((v) => v === true || v === "on" || v === "true") });

function configOf(spec: SourceConnectorSpec, d: { terms?: string[]; urls?: string[]; forms?: string[] }): SourceConfig {
  const c: SourceConfig = {};
  for (const f of spec.config) {
    if (f.key === "terms" && d.terms?.length) c.terms = d.terms;
    if (f.key === "urls" && d.urls?.length) c.urls = d.urls;
    if (f.key === "forms" && d.forms?.length) c.forms = d.forms;
  }
  return c;
}

export interface DiscoverySourceRow {
  id: string; connectorId: string; label: string; config: SourceConfig; enabled: boolean; cadenceMinutes: number; nextRunAt: Date | null; lastRunAt: Date | null;
  lastSuccessAt: Date | null; consecutiveFailures: number; health: string; lastError: string | null; itemsSeen: number; createdByName: string | null; createdAt: Date;
  activeRunId: string | null;
}
const SOURCE_SELECT = `select s.id, s.connector_id as "connectorId", s.label, s.config, s.enabled, s.cadence_minutes as "cadenceMinutes", s.next_run_at as "nextRunAt",
  s.last_run_at as "lastRunAt", s.last_success_at as "lastSuccessAt", s.consecutive_failures as "consecutiveFailures", s.health, s.last_error as "lastError",
  s.items_seen as "itemsSeen", coalesce(u.full_name, u.email) as "createdByName", s.created_at as "createdAt",
  (select r.id from public.research_runs r where r.discovery_source_id = s.id and r.status in ('queued', 'running') limit 1) as "activeRunId"
  from public.discovery_sources s left join public.users u on u.id = s.created_by`;

export async function listSources(ctx: AuthContext): Promise<DiscoverySourceRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<DiscoverySourceRow>(`${SOURCE_SELECT} where s.organization_id = $1 order by s.created_at`, [ctx.orgId]));
}

export async function createSource(ctx: AuthContext, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "settings.manage");
  const d = parse(sourceSchema, input);
  const spec = connector(d.connectorId)!;
  const config = configOf(spec, d);
  const problems = validateSourceConfig(spec.id, config);
  if (problems.length) throw validationError(problems.join("; "), { config: problems });
  const cadence = clampCadence(spec.id, d.cadenceMinutes ?? spec.defaultCadenceMinutes);
  return asUser(ctx, async (tx) => {
    if (await one(tx, `select 1 from public.discovery_sources where organization_id = $1 and connector_id = $2 and label = $3`, [ctx.orgId, spec.id, d.label]))
      throw validationError("A source with this connector and name already exists.", { label: ["Already used"] });
    const row = await one<{ id: string }>(tx,
      `insert into public.discovery_sources (organization_id, connector_id, label, config, enabled, cadence_minutes, next_run_at, created_by) values ($1,$2,$3,$4::jsonb,$5,$6,now(),$7) returning id`,
      [ctx.orgId, spec.id, d.label, JSON.stringify(config), d.enabled, cadence, ctx.userId]);
    await audit(tx, ctx, { action: "discovery.source_created", entityType: "discovery_source", entityId: row!.id,
      summary: `Added discovery source "${d.label}" (${spec.label}, every ${cadence} min)`, metadata: { connectorId: spec.id, config, cadence } });
    return row!;
  });
}

export async function updateSource(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  const d = parse(updateSchema, input);
  await asUser(ctx, async (tx) => {
    const s = await one<{ connectorId: string; label: string; config: SourceConfig; cadence: number; enabled: boolean }>(tx,
      `select connector_id as "connectorId", label, config, cadence_minutes as cadence, enabled from public.discovery_sources where id = $1 and organization_id = $2 for update`, [id, ctx.orgId]);
    if (!s) throw notFound("Source");
    const spec = connector(s.connectorId)!;
    const config = d.terms !== undefined || d.urls !== undefined || d.forms !== undefined ? configOf(spec, { terms: d.terms ?? s.config.terms, urls: d.urls ?? s.config.urls, forms: d.forms ?? s.config.forms }) : s.config;
    const problems = validateSourceConfig(spec.id, config);
    if (problems.length) throw validationError(problems.join("; "), { config: problems });
    const cadence = d.cadenceMinutes !== undefined ? clampCadence(spec.id, d.cadenceMinutes) : s.cadence;
    const enabled = d.enabled ?? s.enabled;
    await tx.query(
      `update public.discovery_sources set label = $3, config = $4::jsonb, cadence_minutes = $5, enabled = $6,
              health = case when $7 then 'unknown' else health end, consecutive_failures = case when $7 then 0 else consecutive_failures end,
              next_run_at = case when $6 and (not enabled or $7) then now() else next_run_at end
        where id = $1 and organization_id = $2`, [id, ctx.orgId, d.label ?? s.label, JSON.stringify(config), cadence, enabled, d.resetHealth]);
    await audit(tx, ctx, { action: "discovery.source_updated", entityType: "discovery_source", entityId: id, summary: `Updated discovery source "${d.label ?? s.label}"`,
      changes: { enabled: { from: s.enabled, to: enabled }, cadence: { from: s.cadence, to: cadence } }, metadata: { config, resetHealth: d.resetHealth } });
  });
}

export async function deleteSource(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const s = await one<{ label: string }>(tx, `select label from public.discovery_sources where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!s) throw notFound("Source");
    if (await one(tx, `select 1 from public.research_runs where discovery_source_id = $1 and status in ('queued', 'running')`, [id])) throw validationError("Cancel the running cycle first.");
    // Items, evidence and candidates stay (provenance is kept); only the configuration goes.
    await tx.query(`delete from public.discovery_sources where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    await audit(tx, ctx, { action: "discovery.source_deleted", entityType: "discovery_source", entityId: id, summary: `Removed discovery source "${s.label}" (its items and evidence are kept)` });
  });
}

/** Queues a cycle now. The worker runs it; this request only writes the queue. */
export async function runSourceNow(ctx: AuthContext, id: string): Promise<{ runId: string; created: boolean }> {
  authorize(ctx, "agent.run");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const s = await one<{ id: string; organizationId: string; label: string; connectorId: string; enabled: boolean; health: string }>(tx,
      `select id, organization_id as "organizationId", label, connector_id as "connectorId", enabled, health from public.discovery_sources where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!s) throw notFound("Source");
    if (!isSchedulable(s.connectorId)) throw validationError("This connector cannot run.");
    if (!(await webRetrievalEnabled(tx, ctx.orgId))) throw validationError("Web retrieval is off for this organization. An admin can enable it in Intelligence settings.");
    const stop = await one<{ stop: boolean }>(tx, `select emergency_stop as stop from public.ai_execution_policies where organization_id = $1`, [ctx.orgId]);
    if (stop?.stop) throw validationError("Emergency stop is on: no cycles are started.");
    const r = await queueCycle(tx, s, { trigger: "manual", requestedBy: ctx.userId, idempotencyKey: `manual:${id}:${Date.now().toString(36)}` });
    if (r.created) await audit(tx, ctx, { action: "discovery.cycle_queued", entityType: "research_run", entityId: r.runId, summary: `Queued a discovery cycle for "${s.label}"`, metadata: { sourceId: id, trigger: "manual" } });
    return r;
  });
}

export async function cancelCycle(ctx: AuthContext, runId: string): Promise<void> {
  parse(uuid, runId);
  const r = await asUser(ctx, (tx) => one(tx, `select 1 from public.research_runs where id = $1 and organization_id = $2 and mode = 'discovery'`, [runId, ctx.orgId]));
  if (!r) throw notFound("Discovery cycle");
  await cancelResearch(ctx, runId);
}

// ---------------------------------------------------------------------------
// Overview (command center)
// ---------------------------------------------------------------------------
export interface CycleRow {
  id: string; sourceId: string | null; sourceLabel: string | null; connectorId: string | null; trigger: string; status: string; stages: Record<string, Record<string, unknown>>;
  error: string | null; createdAt: Date; startedAt: Date | null; finishedAt: Date | null; requestedByName: string | null;
  jobs: { stepKey: string; state: string; attempts: number; lastError: string | null }[];
}
export interface SignalRow {
  id: string; key: string; theme: string; label: string; primaryType: string | null; industry: string; origins: number; items: number; connectors: string[]; status: string;
  statusReason: string; reliability: number; metrics: Record<string, { value: unknown; basis: string; level?: string; named?: string[] }>; lastSeen: Date | null; updatedAt: Date;
}
export interface DiscoveryCandidateRow {
  id: string; title: string; status: string; industry: string | null; sources: number; createdAt: Date; signalId: string | null; intelligence: CandidateIntelligence | null;
  preliminaryScore: { overall?: number | null; scored?: number; note?: string; assessments?: { criterion: string; score: number; rationale: string }[] } | null;
  agentReview: Record<string, unknown> | null; approvalId: string | null; approvalStatus: string | null; opportunityId: string | null; opportunityTitle: string | null;
  duplicateOf: string | null; duplicateTitle: string | null; reviewNote: string | null; reviewedByName: string | null; missions: { id: string; status: string; agentKey: string }[];
}
const CAND_SELECT = `select c.id, c.title, c.status, c.industry, c.sources, c.created_at as "createdAt", c.discovery_signal_id as "signalId", c.intelligence,
  c.preliminary_score as "preliminaryScore", c.agent_review as "agentReview", c.approval_id as "approvalId", a.status as "approvalStatus", c.opportunity_id as "opportunityId",
  o.title as "opportunityTitle", c.duplicate_of as "duplicateOf", d.title as "duplicateTitle", c.review_note as "reviewNote", coalesce(u.full_name, u.email) as "reviewedByName",
  coalesce((select json_agg(json_build_object('id', m.id, 'status', m.status, 'agentKey', m.agent_key) order by m.created_at desc) from public.agent_missions m where m.candidate_id = c.id and m.parent_id is null), '[]'::json) as missions
  from public.research_candidates c left join public.approvals a on a.id = c.approval_id left join public.opportunities o on o.id = c.opportunity_id
  left join public.opportunities d on d.id = c.duplicate_of left join public.users u on u.id = c.reviewed_by`;

export async function listDiscoveryCandidates(ctx: AuthContext, status: string | null = null, limit = 50): Promise<DiscoveryCandidateRow[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<DiscoveryCandidateRow>(
    `${CAND_SELECT} where c.organization_id = $1 and c.discovery_signal_id is not null and ($2::text is null or c.status = $2) order by c.created_at desc limit $3`, [ctx.orgId, status, Math.min(limit, 200)]));
}

export async function getDiscoveryCandidate(ctx: AuthContext, id: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const c = await one<DiscoveryCandidateRow & { findingIds: string[] }>(tx, `${CAND_SELECT.replace("c.id, c.title", "c.id, c.finding_ids as \"findingIds\", c.title")} where c.id = $1 and c.organization_id = $2 and c.discovery_signal_id is not null`, [id, ctx.orgId]);
    if (!c) throw notFound("Candidate");
    const evidence = await tx.query<{ id: string; quote: string; sourceUrl: string | null; sourceTitle: string | null; provider: string; confidence: string; collectedAt: Date; promoted: boolean; publishedAt: string | null; license: string | null; retrievedAt: Date | null; contentHash: string | null }>(
      `select f.id, f.quote, f.source_url as "sourceUrl", f.source_title as "sourceTitle", f.provider, f.confidence, f.collected_at as "collectedAt", f.promoted_evidence_id is not null as promoted,
              i.published_at::text as "publishedAt", i.license, i.first_seen_at as "retrievedAt", i.content_hash as "contentHash"
         from public.research_findings f left join public.discovery_items i on i.id = f.discovery_item_id
        where f.organization_id = $1 and f.id = any($2::uuid[]) order by i.published_at desc nulls last limit 60`, [ctx.orgId, c.findingIds]);
    return { candidate: c, evidence };
  });
}

export async function getDiscoveryOverview(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  const sources = await listSources(ctx);
  const candidates = await listDiscoveryCandidates(ctx, null, 30);
  // Worker heartbeat (infrastructure table, read through the service context; only counts are exposed).
  const worker = await (await getDb()).withService((tx) => one<{ active: number; lastHeartbeat: Date | null }>(tx,
    `select count(*) filter (where status = 'active' and heartbeat_at > now() - make_interval(secs => $1))::int as active, max(heartbeat_at) as "lastHeartbeat" from public.worker_registrations`, [DEFAULT_WORKER_CONFIG.workerStaleSeconds]));
  return asUser(ctx, async (tx) => {
    const cycles = await tx.query<CycleRow>(
      `select r.id, r.discovery_source_id as "sourceId", s.label as "sourceLabel", s.connector_id as "connectorId", r.trigger, r.status, r.stages, r.error, r.created_at as "createdAt",
              r.started_at as "startedAt", r.finished_at as "finishedAt", coalesce(u.full_name, u.email) as "requestedByName",
              coalesce((select json_agg(json_build_object('stepKey', j.step_key, 'state', j.state, 'attempts', j.attempts, 'lastError', j.last_error) order by j.created_at) from public.agent_jobs j where j.research_run_id = r.id), '[]'::json) as jobs
         from public.research_runs r left join public.discovery_sources s on s.id = r.discovery_source_id left join public.users u on u.id = r.requested_by
        where r.organization_id = $1 and r.mode = 'discovery' order by r.created_at desc limit 30`, [ctx.orgId]);
    const signals = await tx.query<SignalRow>(
      `select id, key, theme, label, primary_type as "primaryType", industry, origins, cardinality(item_ids) as items, connectors, status, status_reason as "statusReason",
              reliability::float8 as reliability, metrics, last_seen as "lastSeen", updated_at as "updatedAt"
         from public.discovery_signals where organization_id = $1 order by (status = 'candidate') desc, origins desc, updated_at desc limit 40`, [ctx.orgId]);
    const items = await tx.query<{ id: string; connectorId: string; title: string; url: string; publishedAt: Date | null; firstSeenAt: Date; version: number; flags: string[]; origin: string; signals: string[] }>(
      `select id, connector_id as "connectorId", title, url, published_at as "publishedAt", first_seen_at as "firstSeenAt", version, flags, origin,
              coalesce(array(select jsonb_array_elements_text(extraction->'signals')), '{}') as signals
         from public.discovery_items where organization_id = $1 order by first_seen_at desc limit 25`, [ctx.orgId]);
    const counts = (await one<{ items: number; findings: number; promoted: number; quarantined: number; competitors: number; pendingApprovals: number; missionsActive: number; missionsDone: number }>(tx,
      `select (select count(*)::int from public.discovery_items where organization_id = $1) as items,
              (select count(*)::int from public.research_findings where organization_id = $1 and discovery_item_id is not null) as findings,
              (select count(*)::int from public.research_findings where organization_id = $1 and discovery_item_id is not null and promoted_evidence_id is not null) as promoted,
              (select count(*)::int from public.discovery_items where organization_id = $1 and 'possible_prompt_injection' = any(flags)) as quarantined,
              (select count(distinct o.competitor_id)::int from public.competitor_observations o join public.research_findings f on f.id = o.finding_id where o.organization_id = $1 and f.discovery_item_id is not null) as competitors,
              (select count(*)::int from public.research_candidates c join public.approvals a on a.id = c.approval_id where c.organization_id = $1 and a.status = 'pending') as "pendingApprovals",
              (select count(*)::int from public.agent_missions where organization_id = $1 and candidate_id is not null and parent_id is null and status in ('queued', 'running', 'awaiting_children')) as "missionsActive",
              (select count(*)::int from public.agent_missions where organization_id = $1 and candidate_id is not null and parent_id is null and status in ('succeeded', 'escalated', 'failed')) as "missionsDone"`, [ctx.orgId]))!;
    const competitors = await tx.query<{ name: string; observations: number; lastSeen: Date }>(
      `select p.name, count(*)::int as observations, max(o.observed_at) as "lastSeen" from public.competitor_observations o join public.competitor_profiles p on p.id = o.competitor_id
         join public.research_findings f on f.id = o.finding_id where o.organization_id = $1 and f.discovery_item_id is not null group by p.name order by max(o.observed_at) desc limit 15`, [ctx.orgId]);
    const web = await webRetrievalEnabled(tx, ctx.orgId);
    const stop = (await one<{ stop: boolean }>(tx, `select emergency_stop as stop from public.ai_execution_policies where organization_id = $1`, [ctx.orgId]))?.stop ?? false;
    const running = worker?.active ?? 0;
    const enabled = sources.filter((s) => s.enabled && s.health !== "paused").length;
    const state = stop ? "stopped_emergency" : !web ? "web_retrieval_off" : !enabled ? "no_sources" : running ? "monitoring" : "worker_stopped";
    const stateText = {
      stopped_emergency: "Emergency stop is on: no discovery cycles start.",
      web_retrieval_off: "Web retrieval is off: sources are not monitored until an admin enables it.",
      no_sources: "No enabled source: nothing is monitored.",
      monitoring: `Monitoring ${enabled} source(s) with ${running} active worker(s).`,
      worker_stopped: `No worker is running: ${enabled} source(s) are configured but NOT being monitored. Start one with npm run worker.`,
    }[state];
    return {
      state, stateText, worker: { active: running, lastHeartbeat: worker?.lastHeartbeat ?? null }, webRetrieval: web, emergencyStop: stop,
      sources, failing: sources.filter((s) => ["failing", "paused", "degraded"].includes(s.health)), cycles, signals, items, candidates, competitors, counts,
      connectors: CONNECTORS.map((c) => ({ id: c.id, label: c.label, status: c.status, statusReason: c.statusReason, schedulable: isSchedulable(c.id), sourceType: c.sourceType, license: c.license, terms: c.terms, rateLimit: c.rateLimit, docsUrl: c.docsUrl, limitations: c.limitations, config: c.config, defaultCadenceMinutes: c.defaultCadenceMinutes, minCadenceMinutes: c.minCadenceMinutes })),
    };
  });
}

// ---------------------------------------------------------------------------
// Candidate decisions
// ---------------------------------------------------------------------------
async function loadCandidate(tx: Queryable, ctx: AuthContext, id: string) {
  const c = await one<{ id: string; title: string; status: string; approvalId: string | null; approvalStatus: string | null; findingIds: string[]; intelligence: CandidateIntelligence | null; duplicateOf: string | null }>(tx,
    `select c.id, c.title, c.status, c.approval_id as "approvalId", a.status as "approvalStatus", c.finding_ids as "findingIds", c.intelligence, c.duplicate_of as "duplicateOf"
       from public.research_candidates c left join public.approvals a on a.id = c.approval_id where c.id = $1 and c.organization_id = $2 and c.discovery_signal_id is not null for update of c`, [id, ctx.orgId]);
  if (!c) throw notFound("Candidate");
  return c;
}
const OPEN = ["pending_review", "research_requested"];
const noteSchema = z.object({ note: z.string().trim().max(2000).optional().transform((v) => v || null) });

/** Sends a candidate back for more research: an Opportunity analyst mission on it (deterministic; $0). */
export async function requestCandidateResearch(ctx: AuthContext, id: string, input: unknown = {}): Promise<{ missionId: string }> {
  authorize(ctx, "agent.run");
  parse(uuid, id);
  const d = parse(noteSchema, input);
  const c = await asUser(ctx, async (tx) => {
    const c = await loadCandidate(tx, ctx, id);
    if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
    return c;
  });
  const { missionId } = await startMission(ctx, { agentKey: "opportunity_analyst", subject: `candidate:${id}`, objective: `More research on "${c.title}"${d.note ? `: ${d.note}` : ""}`.slice(0, 2000) });
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.research_candidates set status = 'research_requested', research_requested_by = $3, research_requested_at = now() where id = $1 and organization_id = $2 and status in ('pending_review', 'research_requested')`, [id, ctx.orgId, ctx.userId]);
    await audit(tx, ctx, { action: "candidate.research_requested", entityType: "research_candidate", entityId: id, summary: `Requested more research on "${c.title}"`, metadata: { missionId, note: d.note } });
  });
  return { missionId };
}

/** Promotion is consequential: it starts as an approval request a decider must approve. */
export async function requestCandidatePromotion(ctx: AuthContext, id: string, input: unknown = {}): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, id);
  const d = parse(noteSchema, input);
  const c = await asUser(ctx, (tx) => loadCandidate(tx, ctx, id));
  if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
  if (c.approvalId && ["pending", "approved", "changes_requested"].includes(c.approvalStatus ?? "")) throw validationError("This candidate already has a promotion request.");
  const i = c.intelligence;
  const { id: approvalId } = await requestApproval(ctx, {
    approvalType: "other", riskLevel: "medium",
    title: `Promote discovery candidate: ${c.title}`.slice(0, 200),
    proposedAction: `Create an opportunity from discovery candidate "${c.title}" and attach its ${c.findingIds.length} sourced evidence record(s) (unverified public claims).`,
    rationale: [
      d.note,
      i ? `Independent sources: ${i.independentSources}. Evidence quality: ${i.evidenceQuality.grade}.` : null,
      i ? `Missing: ${i.missingInformation.slice(0, 4).join(" ")}` : null,
      "Promotion does not validate the problem; no customer has been contacted.",
    ].filter(Boolean).join("\n").slice(0, 10000),
  });
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.research_candidates set approval_id = $3 where id = $1 and organization_id = $2`, [id, ctx.orgId, approvalId]);
    await audit(tx, ctx, { action: "candidate.promotion_requested", entityType: "research_candidate", entityId: id, summary: `Requested approval to promote "${c.title}"`, metadata: { approvalId } });
  });
  return { approvalId };
}

async function attachEvidence(tx: Queryable, ctx: AuthContext, findingIds: string[], opportunityId: string) {
  await tx.query(`update public.research_findings set opportunity_id = $2 where id = any($1::uuid[]) and organization_id = $3 and opportunity_id is null`, [findingIds, opportunityId, ctx.orgId]);
  await tx.query(
    `insert into public.customer_problem_links (organization_id, problem_id, opportunity_id, created_by)
     select distinct l.organization_id, l.problem_id, $2::uuid, $3::uuid from public.customer_problem_links l where l.finding_id = any($1::uuid[]) and l.organization_id = $4
     on conflict do nothing`, [findingIds, opportunityId, ctx.userId, ctx.orgId]);
  await tx.query(
    `insert into public.competitor_links (organization_id, competitor_id, opportunity_id)
     select distinct o.organization_id, o.competitor_id, $2::uuid from public.competitor_observations o where o.finding_id = any($1::uuid[]) and o.organization_id = $3
     on conflict do nothing`, [findingIds, opportunityId, ctx.orgId]);
}

/** Creates the opportunity once the promotion request is APPROVED. */
export async function promoteCandidate(ctx: AuthContext, id: string): Promise<{ opportunityId: string }> {
  authorize(ctx, "venture.write");
  parse(uuid, id);
  const c = await asUser(ctx, (tx) => loadCandidate(tx, ctx, id));
  if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
  if (c.approvalStatus !== "approved") throw validationError("Promotion needs an approved promotion request first.");
  const i = c.intelligence;
  const { id: opportunityId } = await createOpportunity(ctx, {
    title: c.title.slice(0, 150), problemStatement: i?.problemStatement ?? c.title, targetCustomer: i?.targetCustomer ?? undefined,
    summary: `From continuous discovery (${i?.independentSources ?? 0} independent source(s)). The problem is a hypothesis until validated.`.slice(0, 500),
  });
  await asUser(ctx, async (tx) => {
    await tx.query(`update public.research_candidates set status = 'accepted', opportunity_id = $3, reviewed_by = $4, reviewed_at = now() where id = $1 and organization_id = $2`, [id, ctx.orgId, opportunityId, ctx.userId]);
    await attachEvidence(tx, ctx, c.findingIds, opportunityId);
    // Learning: the decision is a recorded outcome, with the assessment as it stood.
    await recordDecisionOutcome(tx, ctx, id, "approved", "Promoted to an opportunity after an approved promotion request");
    await audit(tx, ctx, { action: "candidate.accepted", entityType: "research_candidate", entityId: id, summary: `Promoted discovery candidate "${c.title}" → new opportunity`, metadata: { opportunityId, approvalId: c.approvalId } });
  });
  return { opportunityId };
}

const mergeSchema = z.object({ opportunityId: uuid, note: z.string().trim().max(2000).optional().transform((v) => v || null) });
/** Attaches the candidate's evidence to an existing opportunity (no new opportunity). */
export async function mergeCandidate(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "venture.write");
  parse(uuid, id);
  const d = parse(mergeSchema, input);
  await asUser(ctx, async (tx) => {
    const c = await loadCandidate(tx, ctx, id);
    if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id = $1 and organization_id = $2 and archived_at is null`, [d.opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    await tx.query(`update public.research_candidates set status = 'merged', opportunity_id = $3, reviewed_by = $4, reviewed_at = now(), review_note = $5 where id = $1 and organization_id = $2`, [id, ctx.orgId, d.opportunityId, ctx.userId, d.note]);
    await attachEvidence(tx, ctx, c.findingIds, d.opportunityId);
    await audit(tx, ctx, { action: "candidate.merged", entityType: "research_candidate", entityId: id, summary: `Merged discovery candidate "${c.title}" into "${o.title}"`, metadata: { opportunityId: d.opportunityId } });
  });
}

export async function rejectCandidate(ctx: AuthContext, id: string, input: unknown = {}): Promise<void> {
  authorize(ctx, "venture.write");
  parse(uuid, id);
  const d = parse(noteSchema, input);
  await asUser(ctx, async (tx) => {
    const c = await loadCandidate(tx, ctx, id);
    if (!OPEN.includes(c.status)) throw validationError(`A ${c.status} candidate is closed.`);
    await tx.query(`update public.research_candidates set status = 'rejected', reviewed_by = $3, reviewed_at = now(), review_note = $4 where id = $1 and organization_id = $2`, [id, ctx.orgId, ctx.userId, d.note]);
    await recordDecisionOutcome(tx, ctx, id, "rejected", d.note);
    await audit(tx, ctx, { action: "candidate.rejected", entityType: "research_candidate", entityId: id, summary: `Rejected discovery candidate "${c.title}"`, metadata: { note: d.note } });
  });
}
