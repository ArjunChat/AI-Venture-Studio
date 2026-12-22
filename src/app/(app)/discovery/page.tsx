import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getDiscoveryOverview } from "@/lib/services/discovery";
import { formatDateTime, timeAgo, truncate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, PageHeader, StatCard } from "@/components/ui/misc";
import type { Tone } from "@/lib/domain/constants";
import { ActionButton, NewSourceForm } from "./forms";
import { cancelCycleAction, createSourceAction, deleteSourceAction, runSourceNowAction, setWebRetrievalAction, toggleSourceAction } from "./actions";

export const metadata = { title: "Discovery Command Center" };
export const dynamic = "force-dynamic";

const TONES: Record<string, Tone> = {
  monitoring: "green", worker_stopped: "amber", no_sources: "slate", web_retrieval_off: "slate", stopped_emergency: "red",
  healthy: "green", unknown: "slate", degraded: "amber", failing: "red", paused: "red",
  queued: "slate", running: "blue", completed: "green", partial: "amber", failed: "red", cancelled: "neutral",
  ready: "slate", pending: "slate", leased: "blue", succeeded: "green", retry_scheduled: "amber", dead_letter: "red",
  candidate: "gold", emerging: "slate", pending_review: "gold", research_requested: "blue", accepted: "green", rejected: "red", merged: "violet",
  operational: "green", limited: "amber", needs_configuration: "slate", blocked: "red", not_implemented: "neutral",
};
const human = (s: string) => s.replace(/_/g, " ");
const S = ({ s }: { s: string }) => <Badge tone={TONES[s] ?? "neutral"}>{human(s)}</Badge>;

export default async function DiscoveryPage() {
  const ctx = await requireAuth();
  const d = await getDiscoveryOverview(ctx);
  const isAdmin = can(ctx.role, "settings.manage");
  const canRun = can(ctx.role, "agent.run");
  const active = d.cycles.filter((c) => c.status === "queued" || c.status === "running");
  const schedulable = d.connectors.filter((c) => c.schedulable).map((c) => ({
    id: c.id, label: c.label, fields: c.config.map((f) => f.key), defaultCadenceMinutes: c.defaultCadenceMinutes, minCadenceMinutes: c.minCadenceMinutes, terms: c.terms,
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Opportunity Intelligence"
        title="Discovery Command Center"
        description="Continuous discovery from free public sources, run by the background worker. Everything shown is the recorded state of real operations; nothing here is simulated or approved automatically."
      />

      <div data-testid="discovery-state">
        <Callout tone={d.state === "monitoring" ? "success" : d.state === "stopped_emergency" ? "danger" : "warning"} title={d.stateText}>
          <span className="text-xs">
            Worker: {d.worker.active ? "running" : "not running"}{d.worker.lastHeartbeat ? ` · last heartbeat ${timeAgo(d.worker.lastHeartbeat)}` : " · no heartbeat recorded"}.
            {" "}Public-source retrieval: {d.webRetrieval ? "enabled" : "off"}. AI spend: $0 (deterministic extraction; no model calls).
          </span>
        </Callout>
        {isAdmin ? <div className="mt-2"><ActionButton action={setWebRetrievalAction.bind(null, !d.webRetrieval)} label={d.webRetrieval ? "Disable public-source retrieval" : "Enable public-source retrieval"} pendingLabel="Saving…" /></div> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Sources" value={d.sources.length} hint={`${d.failing.length} degraded/failing/paused`} tone={d.failing.length ? "warning" : "default"} />
        <StatCard label="Active cycles" value={active.length} />
        <StatCard label="Items retrieved" value={d.counts.items} hint={`${d.counts.quarantined} quarantined`} />
        <StatCard label="Evidence findings" value={d.counts.findings} hint={`${d.counts.promoted} promoted by people`} />
        <StatCard label="Candidates" value={d.candidates.length} hint={`${d.counts.pendingApprovals} awaiting approval`} tone="gold" />
        <StatCard label="Missions" value={d.counts.missionsActive} hint={`${d.counts.missionsDone} finished`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_380px]">
        <Card data-testid="discovery-sources">
          <CardHeader title="Connected sources" description="Each source runs on its own cadence with incremental retrieval. Repeated failures back off, then pause the source." />
          {d.sources.length === 0 ? <CardBody><p className="text-sm text-ink-muted">No sources yet.{isAdmin ? " Add one on the right." : " An admin can add one."}</p></CardBody> : (
            <ul className="divide-y divide-line">
              {d.sources.map((s) => (
                <li key={s.id} className="space-y-1 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{s.label}</span><S s={s.health} />
                    <Badge tone="slate">{d.connectors.find((c) => c.id === s.connectorId)?.label ?? s.connectorId}</Badge>
                    {!s.enabled ? <Badge tone="neutral">disabled</Badge> : null}
                  </div>
                  <p className="text-xs text-ink-subtle">
                    Every {s.cadenceMinutes} min · next {s.nextRunAt ? formatDateTime(s.nextRunAt) : "not scheduled"} · last success {s.lastSuccessAt ? timeAgo(s.lastSuccessAt) : "never"} · {s.itemsSeen} items · {s.consecutiveFailures} consecutive failure(s)
                  </p>
                  {s.config.terms?.length ? <p className="text-xs text-ink-muted">Terms: {s.config.terms.join(", ")}</p> : null}
                  {s.lastError ? <p className="text-xs text-danger">{truncate(s.lastError, 200)}</p> : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canRun && s.enabled && !s.activeRunId ? <ActionButton action={runSourceNowAction.bind(null, s.id)} label="Queue cycle now" pendingLabel="Queuing…" /> : null}
                    {isAdmin ? <ActionButton action={toggleSourceAction.bind(null, s.id, !s.enabled)} label={s.enabled ? "Disable" : "Enable"} pendingLabel="Saving…" /> : null}
                    {isAdmin && !s.activeRunId ? <ActionButton action={deleteSourceAction.bind(null, s.id)} label="Remove" pendingLabel="Removing…" /> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="h-fit">
          <CardHeader title="Add a source" description="Only connectors tested against a real permitted public endpoint can be scheduled." />
          <CardBody>{isAdmin ? <NewSourceForm action={createSourceAction} connectors={schedulable} /> : <p className="text-sm text-ink-muted">Admins configure sources.</p>}</CardBody>
        </Card>
      </div>

      <Card data-testid="discovery-cycles">
        <CardHeader title="Discovery cycles" description="Retrieve → analyse → synthesise, each a worker job with retries. History is kept." />
        {d.cycles.length === 0 ? <CardBody><p className="text-sm text-ink-muted">No cycle has run.</p></CardBody> : (
          <ul className="divide-y divide-line">
            {d.cycles.map((c) => {
              const r = c.stages.retrieve as Record<string, number> | undefined;
              const y = c.stages.synthesize as Record<string, number> | undefined;
              return (
                <li key={c.id} className="space-y-1 px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <S s={c.status} /><span className="font-medium text-ink">{c.sourceLabel ?? "Removed source"}</span>
                    <Badge tone="slate">{c.trigger}</Badge><span className="text-xs text-ink-subtle">{formatDateTime(c.createdAt)}{c.finishedAt ? ` → ${formatDateTime(c.finishedAt)}` : ""}</span>
                    {canRun && (c.status === "queued" || c.status === "running") ? <span className="ml-auto"><ActionButton action={cancelCycleAction.bind(null, c.id)} label="Cancel" pendingLabel="Cancelling…" /></span> : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">{c.jobs.map((j) => <span key={j.stepKey} className="text-xs text-ink-subtle">{human(j.stepKey.replace("discovery_", ""))}: <S s={j.state} />{j.attempts > 1 ? ` ×${j.attempts}` : ""}</span>)}</div>
                  {r ? <p className="text-xs text-ink-muted">{r.requests ?? 0} request(s), {r.failed ?? 0} failed · {r.created ?? 0} new, {r.updated ?? 0} updated, {r.unchanged ?? 0} unchanged, {r.duplicates ?? 0} cross-source duplicates</p> : null}
                  {y ? <p className="text-xs text-ink-muted">{y.clusters ?? 0} cluster(s), {y.qualifying ?? 0} qualifying · candidates created {y.newCandidates ?? 0}, refreshed {y.refreshed ?? 0} · missions queued {y.missions ?? 0}</p> : null}
                  {c.error ? <p className="text-xs text-danger">{truncate(c.error, 240)}</p> : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card data-testid="discovery-candidates">
          <CardHeader title="Opportunity candidates" description="Built only from real retrieved evidence with at least two independent sources. Promotion requires an approved approval request." />
          <CardBody>
            {d.candidates.length === 0 ? <p className="text-sm text-ink-muted">No candidates yet.</p> : (
              <ul className="divide-y divide-line">{d.candidates.map((c) => (
                <li key={c.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/discovery/candidates/${c.id}`} className="font-medium text-ink hover:text-blue">{c.title}</Link><S s={c.status} />
                    <Badge tone="slate">{c.sources} independent source(s)</Badge>
                    {c.intelligence ? <Badge tone={c.intelligence.evidenceQuality.grade === "moderate" ? "amber" : "neutral"}>evidence {c.intelligence.evidenceQuality.grade}</Badge> : null}
                    {c.approvalStatus ? <Badge tone="gold">approval {c.approvalStatus}</Badge> : null}
                  </div>
                  {c.intelligence ? <p className="text-xs text-ink-muted">{truncate(c.intelligence.problemStatement, 200)}</p> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card data-testid="discovery-signals">
          <CardHeader title="Emerging problem clusters" description="Mentions alone never qualify: frequency, severity, independent sources, spending, willingness to pay, market size and validation are measured separately." />
          <CardBody>
            {d.signals.length === 0 ? <p className="text-sm text-ink-muted">No clusters yet.</p> : (
              <ul className="divide-y divide-line">{d.signals.map((s) => (
                <li key={s.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{s.label}</span><S s={s.status} /><Badge tone="slate">{s.industry.replace(/_/g, " ")}</Badge></div>
                  <p className="text-xs text-ink-subtle">{s.items} item(s) · {s.origins} independent origin(s) · {s.connectors.join(", ")}{s.lastSeen ? ` · last ${timeAgo(s.lastSeen)}` : ""}</p>
                  <p className="text-xs text-ink-muted">{s.statusReason}</p>
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent findings" description="Retrieved items. Text from sources is treated as untrusted data; suspected prompt injection is quarantined and never quoted as evidence." />
          <CardBody>
            {d.items.length === 0 ? <p className="text-sm text-ink-muted">Nothing retrieved yet.</p> : (
              <ul className="divide-y divide-line">{d.items.map((i) => (
                <li key={i.id} className="space-y-0.5 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <a href={i.url} target="_blank" rel="noopener noreferrer nofollow" className="text-ink hover:text-blue">{truncate(i.title, 90)}</a>
                    <Badge tone="slate">{i.connectorId}</Badge>{i.version > 1 ? <Badge tone="blue">v{i.version}</Badge> : null}
                    {i.flags.includes("possible_prompt_injection") ? <Badge tone="red">quarantined</Badge> : null}
                  </div>
                  <p className="text-xs text-ink-subtle">{i.publishedAt ? `Published ${formatDateTime(i.publishedAt)} · ` : ""}first seen {timeAgo(i.firstSeenAt)}{i.signals.length ? ` · ${i.signals.map(human).join(", ")}` : ""}</p>
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Competitor discoveries" description="Organizations named in public filings and award records. A name is an observation, not a validated competitor." />
          <CardBody>
            {d.competitors.length === 0 ? <p className="text-sm text-ink-muted">None yet.</p> : (
              <ul className="divide-y divide-line">{d.competitors.map((c) => <li key={c.name} className="py-2 text-sm"><span className="text-ink">{c.name}</span> <span className="text-xs text-ink-subtle">{c.observations} observation(s) · {timeAgo(c.lastSeen)}</span></li>)}</ul>
            )}
          </CardBody>
        </Card>
      </div>

      <Card data-testid="discovery-connectors">
        <CardHeader title="Connector registry" description="Honest status of every connector. Blocked and unconfigured connectors cannot be scheduled." />
        <ul className="divide-y divide-line">
          {d.connectors.map((c) => (
            <li key={c.id} className="space-y-0.5 px-5 py-2.5 text-sm">
              <div className="flex flex-wrap items-center gap-2"><span className="font-medium text-ink">{c.label}</span><S s={c.status} /><Badge tone="slate">{human(c.sourceType)}</Badge></div>
              <p className="text-xs text-ink-muted">{c.statusReason}</p>
              <p className="text-xs text-ink-subtle">Licence: {c.license} · Rate limit: {c.rateLimit.requestsPerMinute}/min (ours) · {c.rateLimit.publisherLimit}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
