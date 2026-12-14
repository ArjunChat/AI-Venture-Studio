/**
 * Venture GTM & Revenue workspace: customer intelligence, GTM strategy,
 * distribution (channels and partners), revenue models and unit economics,
 * growth experiments, funnel and commercial KPIs. Everything here is a
 * planning record: nothing is sent, published, bought or executed.
 */
import Link from "next/link";
import { Bot, Calculator, FlaskConical, Handshake, Megaphone, Target, Users } from "lucide-react";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { CHANNEL_TRANSITIONS, PARTNER_TRANSITIONS, getVentureGtm, type VentureGtm } from "@/lib/services/gtm";
import { basisLabel, BASES } from "@/lib/gtm/basis";
import { channelLabel, channelWeights } from "@/lib/gtm/channels";
import { describeCompensation } from "@/lib/gtm/commissions";
import { GTM_AGENTS, GTM_RUN_DISCLAIMER } from "@/lib/gtm/agents";
import { GROWTH_TRANSITIONS } from "@/lib/gtm/growth";
import { PORTFOLIO_DIMENSIONS } from "@/lib/gtm/portfolio";
import { INPUT_DEFS, PROJECTION_LABEL, REVENUE_MODEL_TYPES, type Metric } from "@/lib/gtm/revenue";
import { PARTNER_STATUSES, PARTNER_TYPES } from "@/lib/gtm/schemas";
import { PRICING_APPROACHES } from "@/lib/gtm/strategy";
import { BUSINESS_MODELS } from "@/lib/intelligence/business-models";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, KeyValue, Progress } from "@/components/ui/misc";
import {
  BusinessModelForm, ChannelForm, CustomerProfileEditor, FunnelEditor, GrowthExperimentForm, KpiEditor, MessageActionButton, PartnerForm,
  RevenueModelEditor, StatusForm, StrategyEditor,
} from "./gtm-forms";
import {
  createGrowthExperimentAction, createPartnerAction, requestGtmApprovalAction, runGtmAgentAction, saveBusinessModelAction, saveChannelAction,
  savePlanSectionAction, saveRevenueModelAction, updateChannelStatusAction, updateGrowthExperimentAction, updatePartnerStatusAction,
} from "../gtm-actions";

export const GTM_SECTIONS = [
  { key: "overview", label: "Overview" },
  { key: "customer", label: "Customers" },
  { key: "strategy", label: "Positioning & pricing" },
  { key: "channels", label: "Channels" },
  { key: "partners", label: "Partners" },
  { key: "revenue", label: "Revenue model" },
  { key: "growth", label: "Growth experiments" },
  { key: "funnel", label: "Funnel & KPIs" },
] as const;
export type GtmSection = (typeof GTM_SECTIONS)[number]["key"];

const basisTone = (b: string) => (BASES.find((x) => x.value === b)?.tone ?? "neutral") as "green" | "amber" | "blue" | "neutral";
const BasisBadge = ({ basis }: { basis: string }) => <Badge tone={basisTone(basis)}>{basisLabel(basis)}</Badge>;
const statusLabel = (s: string) => s.replace(/_/g, " ");

function fmtMetric(m: Pick<Metric, "unit" | "value">): string {
  if (m.value == null) return "—";
  switch (m.unit) {
    case "usd": return formatUsd(m.value);
    case "pct": return `${m.value.toFixed(1)}%`;
    case "months": return `${m.value.toFixed(1)} mo`;
    case "ratio": return `${m.value.toFixed(2)}×`;
    default: return formatNumber(m.value);
  }
}

export async function GtmTab({ ctx, ventureId, section }: { ctx: AuthContext; ventureId: string; section: GtmSection }) {
  const g = await getVentureGtm(ctx, ventureId);
  const canWrite = can(ctx.role, "research.write");
  const canRun = can(ctx.role, "agent.run");
  const canRequest = can(ctx.role, "approval.request");
  const href = (s: string) => `/ventures/${ventureId}?tab=gtm&section=${s}`;

  return (
    <div className="space-y-5">
      <Callout tone="info" title="Planning workspace — nothing here is executed">
        Customer findings, strategy and channels are labelled research-backed, assumption or hypothesis. Revenue figures are projections from the inputs you enter, never actual results.
        Contacting partners, running campaigns and spending money each need an approved approval and are done by people outside VentureOS.
      </Callout>
      <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="GTM sections">
        {GTM_SECTIONS.map((s) => (
          <Link key={s.key} href={href(s.key)} scroll={false} aria-current={s.key === section ? "page" : undefined}
            className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs ${s.key === section ? "bg-surface-2 text-ink" : "text-ink-muted hover:text-ink"}`}>
            {s.label}
          </Link>
        ))}
      </nav>

      {section === "overview" ? <Overview g={g} canWrite={canWrite} canRun={canRun} ventureId={ventureId} /> : null}
      {section === "customer" ? <CustomerSection g={g} canWrite={canWrite} ventureId={ventureId} /> : null}
      {section === "strategy" ? <StrategySection g={g} canWrite={canWrite} ventureId={ventureId} /> : null}
      {section === "channels" ? <ChannelsSection g={g} canWrite={canWrite} canRequest={canRequest} ventureId={ventureId} /> : null}
      {section === "partners" ? <PartnersSection g={g} canWrite={canWrite} canRequest={canRequest} ventureId={ventureId} /> : null}
      {section === "revenue" ? <RevenueSection g={g} canWrite={canWrite} ventureId={ventureId} /> : null}
      {section === "growth" ? <GrowthSection g={g} canWrite={canWrite} canRequest={canRequest} ventureId={ventureId} /> : null}
      {section === "funnel" ? <FunnelSection g={g} canWrite={canWrite} ventureId={ventureId} /> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
function Overview({ g, canWrite, canRun, ventureId }: { g: VentureGtm; canWrite: boolean; canRun: boolean; ventureId: string }) {
  const lastRun = new Map(g.lastRuns.map((r) => [r.agentKey, r]));
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <Card>
          <CardHeader title="Business model" icon={<Target />} description={g.businessModel ? BUSINESS_MODELS.find((m) => m.value === g.businessModel)?.description : "Not set: generic GTM playbook in use."} />
          <CardBody>
            {canWrite ? <BusinessModelForm action={saveBusinessModelAction.bind(null, ventureId)} value={g.businessModel} source={g.businessModelSource} /> : <p className="text-sm text-ink">{g.businessModel ?? "Not set"}</p>}
            <p className="mt-3 text-xs text-ink-subtle">Playbook: <span className="text-ink-muted">{g.strategyReview.playbook.motion}</span> — {g.strategyReview.playbook.summary}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Commercial readiness" description="Completeness of each part of the plan. Scores are transparent; see each section for the rules." />
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <KeyValue label={`Customer profile · ${Math.round(g.customerReview.completeness * 100)}%`}><Progress value={g.customerReview.completeness} /></KeyValue>
            <KeyValue label={`GTM strategy · ${Math.round(g.strategyReview.completeness * 100)}%`}><Progress value={g.strategyReview.completeness} tone="violet" /></KeyValue>
            <KeyValue label="Channels assessed">{g.channels.filter((c) => c.result.score != null).length} of {g.channels.length} recorded</KeyValue>
            <KeyValue label="Revenue model">{g.primary ? `${g.primary.name} (${g.primary.analysis.missingInputs.length ? `${g.primary.analysis.missingInputs.length} inputs missing` : "complete"})` : "None yet"}</KeyValue>
            <KeyValue label="Growth experiments">{g.growth.length} ({g.growth.filter((x) => x.status === "running").length} running)</KeyValue>
            <KeyValue label="Partners">{g.partners.length}</KeyValue>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Growth profile" description="The same dimensions used on the portfolio growth view." action={<Link href="/ventures/growth" className="text-xs text-ink-subtle hover:text-ink">Portfolio growth</Link>} />
          <CardBody>
            <p className="mb-3 text-sm text-ink">Priority score: <span className="tabular font-semibold">{g.profile.priorityScore ?? "—"}</span>{g.profile.priorityScore == null ? <span className="text-xs text-ink-subtle"> (needs at least 4 dimensions)</span> : null}</p>
            <ul className="divide-y divide-line text-sm">
              {g.profile.dimensions.map((d) => (
                <li key={d.key} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className="text-ink">{PORTFOLIO_DIMENSIONS.find((x) => x.key === d.key)?.label}</span>
                  <Badge tone="slate">{d.basis.replace("_", " ")}</Badge>
                  <span className="ml-auto text-xs text-ink-subtle">{d.display}</span>
                  <span className="w-10 text-right tabular text-ink">{d.score ?? "—"}</span>
                </li>
              ))}
            </ul>
            {g.profile.riskFlags.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-warning">{g.profile.riskFlags.map((r) => <li key={r}>{r}</li>)}</ul> : null}
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader title="GTM agents" icon={<Bot />} description="Rule-based only: no AI model, no web research, $0. Drafts fill empty sections and never overwrite your work." />
        <CardBody className="space-y-4">
          {GTM_AGENTS.map((a) => (
            <div key={a.key} className="space-y-1.5 border-b border-line pb-3 last:border-0">
              <p className="text-sm font-medium text-ink">{a.name}</p>
              <p className="text-xs text-ink-subtle">{a.writes}</p>
              {lastRun.get(a.key) ? <p className="text-[11px] text-ink-subtle">Last run {formatDateTime(lastRun.get(a.key)!.createdAt)} · <Link className="hover:text-ink" href={`/runs/${lastRun.get(a.key)!.id}`}>details</Link></p> : null}
              {canRun ? <MessageActionButton action={runGtmAgentAction.bind(null, ventureId, a.key)} label="Run rule-based draft" pendingLabel="Running…" /> : null}
            </div>
          ))}
          <p className="text-[11px] text-ink-subtle">{GTM_RUN_DISCLAIMER}</p>
        </CardBody>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
function CustomerSection({ g, canWrite, ventureId }: { g: VentureGtm; canWrite: boolean; ventureId: string }) {
  const r = g.customerReview;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardHeader title="Customer intelligence" icon={<Users />} description={r.requirements.note} />
        <CardBody>
          {canWrite ? <CustomerProfileEditor action={savePlanSectionAction.bind(null, ventureId, "customer")} initial={g.customer} /> : <ProfileReadOnly g={g} />}
        </CardBody>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeader title="Review" description={`${Math.round(r.completeness * 100)}% of required sections complete`} />
          <CardBody className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge tone="green">{r.basis.researchBacked} research-backed</Badge>
              <Badge tone="amber">{r.basis.assumptions} assumptions</Badge>
              <Badge tone="blue">{r.basis.hypotheses} hypotheses</Badge>
            </div>
            {r.gaps.length ? <ul className="list-disc space-y-1 pl-5 text-xs text-ink-muted">{r.gaps.map((x, i) => <li key={i}>{x.message}</li>)}</ul> : <p className="text-xs text-positive">No gaps for this business model.</p>}
            {r.warnings.length ? <ul className="list-disc space-y-1 pl-5 text-xs text-warning">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Segment priority" description="Mean of pain severity, reachability and willingness to pay (1–5); needs two ratings." />
          <CardBody>
            {r.segmentRanking.length === 0 ? <p className="text-sm text-ink-subtle">No segments yet.</p> : (
              <ol className="space-y-1.5 text-sm">
                {r.segmentRanking.map((s, i) => (
                  <li key={`${s.name}-${i}`} className="flex items-center gap-2">
                    <span className="text-ink">{s.name}</span><span className="text-[11px] text-ink-subtle">{s.side}</span><BasisBadge basis={s.basis} />
                    <span className="ml-auto tabular text-ink">{s.score ?? "—"}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function ProfileReadOnly({ g }: { g: VentureGtm }) {
  const p = g.customer;
  const rows: [string, { label: string; basis: string }[]][] = [
    ["Pains", p.pains.map((x) => ({ label: x.text, basis: x.basis }))],
    ["Triggers", p.triggers.map((x) => ({ label: x.text, basis: x.basis }))],
    ["Objections", p.objections.map((x) => ({ label: x.objection, basis: x.basis }))],
    ["Alternatives", p.alternatives.map((x) => ({ label: x.name, basis: x.basis }))],
    ["Stakeholders", p.stakeholders.map((x) => ({ label: `${x.role} (${x.kind})`, basis: x.basis }))],
  ];
  return (
    <div className="space-y-4 text-sm">
      <KeyValue label="ICP">{p.icp ? <span>{p.icp.description} <BasisBadge basis={p.icp.basis} /></span> : <span className="text-ink-subtle">Not defined</span>}</KeyValue>
      {rows.map(([label, items]) => (
        <KeyValue key={label} label={label}>
          {items.length ? <ul className="space-y-1">{items.map((x, i) => <li key={i} className="flex items-center gap-2">{x.label} <BasisBadge basis={x.basis} /></li>)}</ul> : <span className="text-ink-subtle">None</span>}
        </KeyValue>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
function StrategySection({ g, canWrite, ventureId }: { g: VentureGtm; canWrite: boolean; ventureId: string }) {
  const r = g.strategyReview;
  const recommended = r.playbook.pricingApproaches.map((p) => PRICING_APPROACHES.find((x) => x.value === p)?.label ?? p);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardHeader title="Positioning, messaging & pricing" icon={<Megaphone />} description={`${r.playbook.motion}. Sections required for this business model are shown.`} />
        <CardBody>
          {canWrite ? <StrategyEditor action={savePlanSectionAction.bind(null, ventureId, "strategy")} initial={g.strategy} model={g.businessModel} recommendedPricing={recommended} /> : (
            <div className="space-y-3 text-sm">
              {Object.entries(g.strategy.sections).map(([k, s]) => <KeyValue key={k} label={k.replace(/_/g, " ")}><span className="whitespace-pre-wrap text-ink-muted">{s?.text}</span> {s ? <BasisBadge basis={s.basis} /> : null}</KeyValue>)}
            </div>
          )}
        </CardBody>
      </Card>
      <div className="space-y-5">
        <Card>
          <CardHeader title="Validation" description={`${Math.round(r.completeness * 100)}% complete`} />
          <CardBody className="space-y-3">
            {r.errors.length ? <ul className="list-disc space-y-1 pl-5 text-xs text-danger">{r.errors.map((e, i) => <li key={i}>{e.message}</li>)}</ul> : <p className="text-xs text-positive">All required sections pass validation.</p>}
            {r.warnings.length ? <ul className="list-disc space-y-1 pl-5 text-xs text-warning">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Playbook for this model" description="Starting points, not recommendations backed by research." />
          <CardBody className="space-y-3 text-xs text-ink-muted">
            <KeyValue label="Launch"><ul className="list-disc pl-4">{r.playbook.launch.map((x) => <li key={x}>{x}</li>)}</ul></KeyValue>
            <KeyValue label="Retention"><ul className="list-disc pl-4">{r.playbook.retention.map((x) => <li key={x}>{x}</li>)}</ul></KeyValue>
            <KeyValue label="Expansion"><ul className="list-disc pl-4">{r.playbook.expansion.map((x) => <li key={x}>{x}</li>)}</ul></KeyValue>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function ChannelsSection({ g, canWrite, canRequest, ventureId }: { g: VentureGtm; canWrite: boolean; canRequest: boolean; ventureId: string }) {
  const weights = channelWeights(g.businessModel);
  const ranked = [...g.channels].sort((a, b) => (b.result.score ?? -1) - (a.result.score ?? -1));
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Channel assessments" icon={<Megaphone />} description="Score = Σ weight × (rating − 1) ÷ Σ weight ÷ 4 × 100, over rated criteria (at least 4). Weights adapt to the business model." />
        {ranked.length === 0 ? <CardBody><EmptyState title="No channels assessed" description="Run the Distribution Research agent for model-appropriate suggestions, or assess a channel below." /></CardBody> : (
          <ul className="divide-y divide-line">
            {ranked.map((c) => (
              <li key={c.id} className="space-y-2 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">{channelLabel(c.channel)}</span>
                  <Badge tone="slate">{statusLabel(c.status)}</Badge>
                  <Badge tone={c.result.fit === "strong" ? "green" : c.result.fit === "weak" ? "red" : "neutral"}>{c.result.fit} fit</Badge>
                  {c.source === "rule_based" ? <Badge tone="violet">rule-based suggestion</Badge> : null}
                  {c.approvalStatus ? <Badge tone={c.approvalStatus === "approved" ? "green" : "amber"}>approval {c.approvalStatus}</Badge> : null}
                  <span className="ml-auto tabular text-lg font-semibold text-ink">{c.result.score ?? "—"}</span>
                </div>
                <p className="text-xs text-ink-subtle">
                  {c.result.score == null ? `Rate ${c.result.missing.length} more criteria (${Math.max(0, 4 - (8 - c.result.missing.length))} minimum to score). ` : `${8 - c.result.missing.length}/8 criteria rated. `}
                  {c.estimatedCacUsd != null ? `Estimated CAC ${formatUsd(c.estimatedCacUsd)}. ` : "CAC unknown. "}
                  {c.compensation ? `Proposed: ${describeCompensation(c.compensation)}.` : ""}
                </p>
                {c.result.flags.length ? <ul className="list-disc pl-5 text-xs text-warning">{c.result.flags.map((f) => <li key={f}>{f}</li>)}</ul> : null}
                {c.commission ? <p className="text-xs text-ink-muted">Commission at the primary model&apos;s base inputs: {formatUsd(c.commission.payoutPerCustomerUsd)} per customer ({c.commission.formula}).</p> : null}
                {canWrite ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs text-blue">Edit assessment / change status</summary>
                    <div className="mt-3 space-y-3">
                      <StatusForm action={updateChannelStatusAction.bind(null, c.id)} current={c.status} statuses={(CHANNEL_TRANSITIONS[c.status] ?? []).map((s) => ({ value: s, label: statusLabel(s) }))} />
                      {canRequest && c.status === "shortlisted" && c.approvalStatus !== "pending" ? <MessageActionButton action={requestGtmApprovalAction.bind(null, "channel", c.id)} label="Request approval to activate" pendingLabel="Requesting…" /> : null}
                      <ChannelForm action={saveChannelAction.bind(null, ventureId)} weights={weights}
                        initial={{ channel: c.channel, scores: c.scores, rationale: c.rationale, estimatedCacUsd: c.estimatedCacUsd, compensation: c.compensation, status: ["approved", "active"].includes(c.status) ? "shortlisted" : c.status }} />
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {g.unassessedSuggestions.length ? (
        <Card>
          <CardHeader title="Channels suggested for this business model" description="Rule-based fit, not research. Assess before relying on them." />
          <CardBody className="flex flex-wrap gap-2">{g.unassessedSuggestions.map((s) => <Badge key={s.channel} tone={s.fit === "strong" ? "green" : "neutral"}>{s.label}</Badge>)}</CardBody>
        </Card>
      ) : null}
      {canWrite ? (
        <Card>
          <CardHeader title="Assess a channel" />
          <CardBody><ChannelForm action={saveChannelAction.bind(null, ventureId)} weights={weights} /></CardBody>
        </Card>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
function PartnersSection({ g, canWrite, canRequest, ventureId }: { g: VentureGtm; canWrite: boolean; canRequest: boolean; ventureId: string }) {
  const label = (s: string) => PARTNER_STATUSES.find((x) => x.value === s)?.label ?? s;
  return (
    <div className="space-y-5">
      <Callout tone="warning" title="VentureOS never contacts partners or commits to payments">
        Compensation terms are drafts for internal review. Moving a partner to “approved to contact” needs an approved approval; recording an agreement needs an approved contract commitment.
      </Callout>
      <Card>
        <CardHeader title="Distribution partners" icon={<Handshake />} description={`${g.partners.length} recorded`} />
        {g.partners.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No partners recorded.</p></CardBody> : (
          <ul className="divide-y divide-line">
            {g.partners.map((p) => (
              <li key={p.id} className="space-y-2 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">{p.name}</span>
                  <Badge tone="slate">{PARTNER_TYPES.find((t) => t.value === p.partnerType)?.label}</Badge>
                  <Badge tone="neutral">{label(p.status)}</Badge>
                  {p.channel ? <span className="text-xs text-ink-subtle">{channelLabel(p.channel)}</span> : null}
                  {p.approvalStatus ? <Badge tone={p.approvalStatus === "approved" ? "green" : "amber"}>approval {p.approvalStatus}</Badge> : null}
                  {p.website ? <a href={p.website} target="_blank" rel="noopener noreferrer nofollow" className="ml-auto text-xs text-blue hover:underline">Website</a> : null}
                </div>
                {p.compensation ? <p className="text-xs text-ink-muted">{describeCompensation(p.compensation)}{p.commission ? ` · ${formatUsd(p.commission.payoutPerCustomerUsd)} per customer at base inputs` : ""}</p> : null}
                {p.commission?.warnings.length ? <ul className="list-disc pl-5 text-xs text-warning">{p.commission.warnings.map((w) => <li key={w}>{w}</li>)}</ul> : null}
                {p.proposal ? (
                  <details><summary className="cursor-pointer text-xs text-blue">Draft proposal (internal)</summary><pre className="mt-2 whitespace-pre-wrap rounded-md border border-line bg-surface-2/40 p-3 text-xs text-ink-muted">{p.proposal}</pre></details>
                ) : null}
                {canWrite ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <StatusForm action={updatePartnerStatusAction.bind(null, p.id)} current={p.status} statuses={(PARTNER_TRANSITIONS[p.status] ?? []).map((s) => ({ value: s, label: label(s) }))} />
                    {canRequest && p.status === "proposal_drafted" ? <MessageActionButton action={requestGtmApprovalAction.bind(null, "partner", p.id)} label="Request approval to contact" pendingLabel="Requesting…" /> : null}
                    {canRequest && p.status === "in_discussion" ? <MessageActionButton action={requestGtmApprovalAction.bind(null, "partner_agreement", p.id)} label="Request agreement approval" pendingLabel="Requesting…" /> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {canWrite ? <Card><CardHeader title="Add a partner" /><CardBody><PartnerForm action={createPartnerAction.bind(null, ventureId)} /></CardBody></Card> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
function RevenueSection({ g, canWrite, ventureId }: { g: VentureGtm; canWrite: boolean; ventureId: string }) {
  return (
    <div className="space-y-5">
      <Callout tone="warning" title={PROJECTION_LABEL}>Missing inputs are listed, never guessed. Each metric shows its formula.</Callout>
      {g.revenueModels.length === 0 ? <EmptyState icon={<Calculator />} title="No revenue model yet" description="Create one below with your own inputs." /> : null}
      {g.revenueModels.map((m) => {
        const a = m.analysis;
        const base = a.scenarios.find((s) => s.scenario === "base")!;
        return (
          <Card key={m.id}>
            <CardHeader title={<span>{m.name} {m.isPrimary ? <Badge tone="gold">Primary</Badge> : null}</span>} icon={<Calculator />}
              description={`${REVENUE_MODEL_TYPES.find((t) => t.value === m.modelType)?.label} · ${m.horizonMonths}-month projection`} />
            <CardBody className="space-y-4">
              {a.missingInputs.length ? (
                <Callout tone="warning" title={`Missing inputs (${a.missingInputs.length})`}>{a.missingInputs.map((k) => INPUT_DEFS[k].label).join(", ")}. No projection is built until every required input is entered.</Callout>
              ) : null}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="text-left text-xs text-ink-subtle"><th className="py-1 pr-2 font-medium">Metric</th>{a.scenarios.map((s) => <th key={s.scenario} className="px-2 py-1 text-right font-medium capitalize">{s.scenario}</th>)}<th className="py-1 pl-2 font-medium">Formula</th></tr></thead>
                  <tbody>
                    {base.metrics.map((mt) => (
                      <tr key={mt.key} className="border-t border-line align-top">
                        <td className="py-1.5 pr-2 text-ink">{mt.label}{mt.notApplicable ? <span className="block text-[11px] text-ink-subtle">{mt.notApplicable}</span> : null}</td>
                        {a.scenarios.map((s) => {
                          const x = s.metrics.find((y) => y.key === mt.key);
                          return <td key={s.scenario} className="px-2 py-1.5 text-right tabular text-ink">{x ? fmtMetric(x) : "—"}{x && x.value == null && x.missing.length ? <span className="block text-[10px] text-warning">needs {x.missing.length} input{x.missing.length > 1 ? "s" : ""}</span> : null}</td>;
                        })}
                        <td className="py-1.5 pl-2 text-[11px] text-ink-subtle">{mt.formula}{mt.note ? ` — ${mt.note}` : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {a.scenarios.some((s) => s.warnings.length) ? (
                <ul className="list-disc space-y-1 pl-5 text-xs text-warning">{[...new Set(a.scenarios.flatMap((s) => s.warnings))].map((w) => <li key={w}>{w}</li>)}</ul>
              ) : null}
              <details className="text-xs text-ink-muted">
                <summary className="cursor-pointer text-blue">Assumptions</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">{a.assumptions.map((x) => <li key={x}>{x}</li>)}</ul>
                {a.scenarios.filter((s) => s.inheritedFromBase.length).map((s) => <p key={s.scenario} className="mt-1 capitalize">{s.scenario}: {s.inheritedFromBase.length} input(s) inherited from base.</p>)}
              </details>
              {canWrite ? (
                <details><summary className="cursor-pointer text-xs text-blue">Edit inputs</summary>
                  <div className="mt-3"><RevenueModelEditor action={saveRevenueModelAction.bind(null, ventureId, m.id)} initial={{ name: m.name, modelType: m.modelType, horizonMonths: m.horizonMonths, notes: m.notes, isPrimary: m.isPrimary, inputs: m.inputs }} /></div>
                </details>
              ) : null}
            </CardBody>
          </Card>
        );
      })}
      {canWrite ? <Card><CardHeader title="New revenue model" /><CardBody><RevenueModelEditor action={saveRevenueModelAction.bind(null, ventureId, null)} /></CardBody></Card> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
function GrowthSection({ g, canWrite, canRequest, ventureId }: { g: VentureGtm; canWrite: boolean; canRequest: boolean; ventureId: string }) {
  const sorted = [...g.growth].sort((a, b) => (b.priority.score ?? -1) - (a.priority.score ?? -1));
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Growth experiments" icon={<FlaskConical />} description="Priority = (0.4·impact + 0.2·cost + 0.2·speed + 0.2·measurability − 1) ÷ 4 × 100. Cheap, fast, measurable first." />
        {sorted.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No experiments planned. Run the Growth Experiment agent for templates, or plan one below.</p></CardBody> : (
          <ul className="divide-y divide-line">
            {sorted.map((x) => (
              <li key={x.id} className="space-y-2 px-5 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-ink">{x.title}</span>
                  <Badge tone="slate">{x.status}</Badge>
                  {x.outcome ? <Badge tone={x.outcome === "supported" ? "green" : x.outcome === "refuted" ? "red" : "amber"}>{x.outcome}</Badge> : null}
                  {x.source === "rule_based" ? <Badge tone="violet">template</Badge> : null}
                  {x.approval.required ? <Badge tone={x.approvalStatus === "approved" ? "green" : "amber"}>{x.approvalStatus ? `approval ${x.approvalStatus}` : "needs approval"}</Badge> : null}
                  <span className="ml-auto tabular text-lg font-semibold text-ink">{x.priority.score ?? "—"}</span>
                </div>
                <p className="text-xs text-ink-muted">{x.hypothesis}</p>
                <div className="grid gap-2 text-xs text-ink-subtle sm:grid-cols-4">
                  <span>Segment: {x.targetSegment}</span><span>Channel: {channelLabel(x.channel)}</span>
                  <span>Budget: {formatUsd(x.budgetUsdMin)}–{formatUsd(x.budgetUsdMax)}</span><span>Measure for {x.measurementDays} days</span>
                </div>
                <details className="text-xs text-ink-muted">
                  <summary className="cursor-pointer text-blue">Design, metrics and criteria</summary>
                  <div className="mt-2 space-y-2">
                    <KeyValue label="Design"><span className="whitespace-pre-wrap">{x.design}</span></KeyValue>
                    <KeyValue label="Expected outcome">{x.expectedOutcome}</KeyValue>
                    <KeyValue label="Success metrics"><ul className="list-disc pl-4">{x.successMetrics.map((m) => <li key={m}>{m}</li>)}</ul></KeyValue>
                    <KeyValue label="Failure criteria">{x.failureCriteria}</KeyValue>
                    <KeyValue label="Next decision">{x.nextDecision}</KeyValue>
                    {x.approval.required ? <KeyValue label="Why approval is needed">This experiment {x.approval.reasons.join(", ")}. Accepted approval types: {x.approval.acceptedTypes.join(", ")}.</KeyValue> : null}
                    {x.results ? <KeyValue label="Recorded results">{x.results}{x.resultsRecordedByName ? ` — ${x.resultsRecordedByName}, ${formatDateTime(x.resultsRecordedAt)}` : ""}</KeyValue> : null}
                  </div>
                </details>
                {canWrite ? (
                  <div className="flex flex-wrap items-start gap-3">
                    <StatusForm action={updateGrowthExperimentAction.bind(null, x.id)} current={x.status} withResults statuses={GROWTH_TRANSITIONS[x.status].map((s) => ({ value: s, label: s }))} />
                    {canRequest && x.status === "planned" && x.approval.required && x.approvalStatus !== "pending" && x.approvalStatus !== "approved" ? (
                      <MessageActionButton action={requestGtmApprovalAction.bind(null, "growth", x.id)} label="Request approval" pendingLabel="Requesting…" />
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {canWrite ? <Card><CardHeader title="Plan a growth experiment" /><CardBody><GrowthExperimentForm action={createGrowthExperimentAction.bind(null, ventureId)} /></CardBody></Card> : null}
    </div>
  );
}

// ---------------------------------------------------------------------------
function FunnelSection({ g, canWrite, ventureId }: { g: VentureGtm; canWrite: boolean; ventureId: string }) {
  const req = g.funnelRequirements;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Acquisition funnel" description="Works back from your monthly target: volume at a stage = volume at the next ÷ conversion." />
        <CardBody className="space-y-4">
          <ol className="space-y-1 text-sm">
            {req.stages.map((s) => <li key={s.key} className="flex justify-between"><span className="text-ink">{s.label}</span><span className="tabular text-ink-muted">{s.requiredPerMonth == null ? "—" : `${formatNumber(s.requiredPerMonth)} / month`}</span></li>)}
          </ol>
          <p className="text-xs text-ink-subtle">Overall conversion: {req.overallConversionPct == null ? "—" : `${req.overallConversionPct}%`}{req.missing.length ? ` · Missing: ${req.missing.join(", ")}` : ""}</p>
          {canWrite ? <FunnelEditor action={savePlanSectionAction.bind(null, ventureId, "funnel")} initial={g.funnel} /> : null}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Commercial KPIs" description="Targets you set and actuals reported by a person with a date. Nothing is estimated." />
        <CardBody>
          {canWrite ? <KpiEditor action={savePlanSectionAction.bind(null, ventureId, "kpis")} initial={g.kpis} /> : (
            <ul className="space-y-1 text-sm">{g.kpis.map((k) => <li key={k.key} className="flex justify-between"><span>{k.label}</span><span className="tabular text-ink-muted">{k.actual ?? "—"} / {k.target ?? "—"}</span></li>)}</ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
