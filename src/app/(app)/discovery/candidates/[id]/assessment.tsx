import type { getCandidateAssessment } from "@/lib/services/assessments";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue } from "@/components/ui/misc";
import { PROFILES } from "@/lib/market/profiles";
import { ActionButton, AssumptionsForm, OutcomeForm } from "../../forms";
import { assumptionsAction, outcomeAction, reassessAction } from "../../actions";

type Data = Awaited<ReturnType<typeof getCandidateAssessment>>;
const human = (s: string) => s.replace(/_/g, " ");
const CONF_TONE: Record<string, "neutral" | "slate" | "amber" | "green"> = { none: "neutral", low: "slate", medium: "amber", moderate: "amber", high: "green" };
const usd = (n: number | null | undefined) => (n == null ? "unknown" : `$${Math.round(n).toLocaleString("en-US")}`);
const List = ({ xs }: { xs: string[] }) => (xs.length ? <ul className="list-disc space-y-0.5 pl-4">{xs.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="text-ink-subtle">None</span>);

export function AssessmentSection({ data, open, canAnalyse, isAdmin }: { data: Data; open: boolean; canAnalyse: boolean; isAdmin: boolean }) {
  const { candidate: c, assessment, history, runs, requests, outcomes } = data;
  const active = runs.find((r) => r.status === "queued" || r.status === "running");
  const a = assessment?.assessment;
  const profiles = Object.entries(PROFILES).map(([key, p]) => ({ key, label: p.label }));

  return (
    <div className="space-y-5" data-testid="candidate-assessment">
      <Card>
        <CardHeader title="Opportunity assessment"
          description="Computed on the background worker from published public statistics and the sourced evidence above. No model, $0. Each answer states its basis; an unknown answer is left blank, never estimated." />
        <CardBody className="space-y-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {a ? <><Badge tone="gold">{a.priority.label}</Badge><Badge tone="slate">{a.profileLabel}</Badge><Badge tone="neutral">v{assessment!.version} · {formatDateTime(assessment!.createdAt)}</Badge></> : <Badge tone="slate">Not assessed yet</Badge>}
            {active ? <Badge tone="blue">assessment {active.status}</Badge> : null}
            {open && canAnalyse && !active ? <ActionButton action={reassessAction.bind(null, c.id)} label="Re-assess now" pendingLabel="Queuing…" /> : null}
          </div>
          {runs[0]?.error ? <p className="text-xs text-warning">Last run: {runs[0].error}</p> : null}
          {a ? (
            <ol className="space-y-3" data-testid="ten-questions">
              {a.questions.map((q, n) => (
                <li key={q.key} className="rounded-lg border border-line p-3">
                  <p className="font-medium text-ink">{n + 1}. {q.question} <Badge tone={CONF_TONE[q.confidence]}>{q.confidence === "none" ? "unknown" : `${q.confidence} confidence`}</Badge></p>
                  <p className={q.answer ? "mt-1 text-ink-muted" : "mt-1 text-ink-subtle"}>{q.answer ?? "Unknown."}</p>
                  <p className="mt-1 text-xs text-ink-subtle">{q.basis}</p>
                  {q.sources.length ? <p className="mt-1 text-xs">{q.sources.slice(0, 4).map((s) => <a key={s.url + s.label} href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="mr-3 text-blue">{s.label}</a>)}</p> : null}
                </li>
              ))}
            </ol>
          ) : <p className="text-ink-muted">The worker has not finished an assessment of this candidate yet.</p>}
        </CardBody>
      </Card>

      {a ? (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card data-testid="assessment-priority">
              <CardHeader title={`Priority: ${a.priority.label}`} description="Why it ranks here, and what would move it. Advancing still needs a person and an approval." />
              <CardBody className="space-y-3 text-sm">
                <KeyValue label="Why"><List xs={a.priority.why} /></KeyValue>
                <KeyValue label="Why it deserves attention"><List xs={a.priority.whyAttention} /></KeyValue>
                <KeyValue label="Why it may fail"><List xs={a.priority.whyMayFail} /></KeyValue>
                <KeyValue label="Missing evidence"><List xs={a.priority.missing} /></KeyValue>
                <KeyValue label="Experiment to run next">{a.priority.experiment ?? "—"}</KeyValue>
                <KeyValue label="Would justify advancing"><List xs={a.priority.advanceIf} /></KeyValue>
                <KeyValue label="Would justify rejecting"><List xs={a.priority.rejectIf} /></KeyValue>
              </CardBody>
            </Card>
            <Card data-testid="assessment-commercial">
              <CardHeader title={`Commercial attractiveness: ${a.commercial.band}${a.commercial.indicative != null ? ` (≈${a.commercial.indicative}/5)` : ""}`} description={a.commercial.caveat} />
              <ul className="divide-y divide-line">
                {a.commercial.dimensions.map((d) => (
                  <li key={d.key} className="px-5 py-2 text-xs">
                    <span className="font-medium text-ink">{d.label}</span>: {d.score != null ? `${d.score}/5` : "unscored"} <Badge tone={d.basis === "evidence" || d.basis === "published_data" ? "green" : d.basis === "heuristic" ? "slate" : "neutral"}>{human(d.basis)}</Badge>
                    <span className="block text-ink-subtle">{d.reasons.join(" ")}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card data-testid="assessment-market">
              <CardHeader title="Market (published public data)" description={a.market.targetIndustry.reason} />
              <CardBody className="space-y-2 text-sm">
                <KeyValue label="Industry codes">{a.market.targetIndustry.codes.map((x) => `${x.code}${x.title ? ` ${x.title}` : ""}`).join("; ") || "Not mapped"}</KeyValue>
                {[["Establishments", a.market.industrySize.establishments], ["Employees", a.market.industrySize.employees], ["Potential customers", a.market.potentialCustomers], ["Growth (establishments, %)", a.market.growth.establishmentsPct],
                  ["Federal contract obligations", a.market.existingExpenditure.federalObligationsUsd], ["Private spending", a.market.existingExpenditure.privateSpend], ["Technology adoption", a.market.technologyAdoption]].map(([label, f]) => {
                  const fact = f as { value: unknown; basis: string; label: string };
                  return <KeyValue key={label as string} label={label as string}>{fact.value == null ? "Unknown" : typeof fact.value === "number" ? fact.value.toLocaleString("en-US") : String(fact.value)} <Badge tone="neutral">{human(fact.label)}</Badge><span className="block text-xs text-ink-subtle">{fact.basis}</span></KeyValue>;
                })}
                {a.market.gaps.length ? <KeyValue label="Gaps"><List xs={a.market.gaps} /></KeyValue> : null}
              </CardBody>
            </Card>
            <Card data-testid="assessment-sizing">
              <CardHeader title="Sizing and economics (bottom-up)" description={a.sizing.method} />
              <CardBody className="space-y-2 text-sm">
                <KeyValue label="Customers (serviceable)">{a.sizing.customers.serviceable.value?.toLocaleString("en-US") ?? "Unknown"}<span className="block text-xs text-ink-subtle">{a.sizing.customers.serviceable.basis}</span></KeyValue>
                <KeyValue label="Annual contract value">{usd(a.sizing.acv.valueUsd)}<span className="block text-xs text-ink-subtle">{a.sizing.acv.basis}</span></KeyValue>
                <KeyValue label="TAM / SAM">{usd(a.sizing.tamUsd.value)} / {usd(a.sizing.samUsd.value)}<span className="block text-xs text-ink-subtle">{a.sizing.samUsd.basis}</span></KeyValue>
                <KeyValue label="Obtainable revenue scenarios (assumptions)">{a.sizing.somScenarios ? a.sizing.somScenarios.scenarios.map((s) => `${s.name} ${Math.round(s.share * 1000) / 10}% → ${usd(s.revenueUsd)}`).join(" · ") : "Not computed: a customer count and a contract value are both needed"}</KeyValue>
                <KeyValue label="Gross margin (planning range)">{Math.round(a.sizing.grossMargin.low * 100)}–{Math.round(a.sizing.grossMargin.high * 100)}%<span className="block text-xs text-ink-subtle">{a.sizing.grossMargin.basis}</span></KeyValue>
                {([["Acquisition difficulty", a.sizing.acquisitionDifficulty], ["Time to first revenue", a.sizing.timeToFirstRevenue], ["Capital required", a.sizing.capitalRequirements], ["Operational complexity", a.sizing.operationalComplexity]] as const).map(([l, q]) => (
                  <KeyValue key={l} label={l}>{q.band} <Badge tone="neutral">{q.label}</Badge><span className="block text-xs text-ink-subtle">{q.reasons.join(" ")}</span></KeyValue>
                ))}
                <KeyValue label="Caveats"><List xs={a.sizing.caveats} /></KeyValue>
              </CardBody>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card data-testid="assessment-demand">
              <CardHeader title={`Demand evidence: ${a.demand.score.band} (${a.demand.score.points}/${a.demand.score.max})`} description={a.demand.score.caveat} />
              <CardBody className="space-y-2 text-sm">
                <KeyValue label="Complaints vs buying intent">{a.demand.complaintVsIntent.note}</KeyValue>
                <ul className="space-y-1 text-xs">{a.demand.score.tiers.map((t) => <li key={t.key}><Badge tone={t.met ? "green" : "neutral"}>{t.met ? "met" : "not met"}</Badge> {t.label} — <span className="text-ink-subtle">{t.basis}</span></li>)}</ul>
                <KeyValue label="Buyer">{a.demand.buyerIdentity.roles.map((r) => `${r.role} (${r.mentions})`).join(", ") || "Unknown"}<span className="block text-xs text-ink-subtle">{a.demand.buyerIdentity.basis}</span></KeyValue>
                <KeyValue label="Willingness to pay">{a.demand.willingnessToPay.basis}</KeyValue>
              </CardBody>
            </Card>
            <Card data-testid="assessment-competition">
              <CardHeader title="Competitive landscape" description={a.landscape.visibility.note} />
              <CardBody className="space-y-2 text-sm">
                <KeyValue label="Direct">{a.landscape.direct.map((d) => `${d.name}${d.type === "direct_unconfirmed" ? " (unconfirmed)" : ""}${d.publicRevenue ? ` — reported revenue ${usd(d.publicRevenue.revenueUsd)} FY${d.publicRevenue.fiscalYear ?? "?"}` : ""}`).join("; ") || "None mapped"}</KeyValue>
                <KeyValue label="Indirect and substitutes">{[...a.landscape.indirect, ...a.landscape.substitutes].join(", ") || "None observed"}</KeyValue>
                <KeyValue label="Observed pricing">{a.landscape.pricing.basis}</KeyValue>
                <KeyValue label="Underserved segments">{a.landscape.underservedSegments.map((u) => `${u.segment} — ${u.basis}`).join("; ") || "None evidenced"}</KeyValue>
                <KeyValue label="Possible differentiation">{a.landscape.differentiation.map((x) => x.opportunity).join("; ") || "None evidenced"}</KeyValue>
                <KeyValue label="Research dates">{a.landscape.researchDates.newestObservation ? `newest ${formatDateTime(a.landscape.researchDates.newestObservation)}` : "No observation recorded"}</KeyValue>
              </CardBody>
            </Card>
          </div>

          <Card data-testid="validation-pack">
            <CardHeader title="Validation preparation (plans only)" description={a.validationPack.disclaimer} />
            <CardBody className="grid gap-4 text-sm md:grid-cols-2">
              <KeyValue label="Hypotheses and thresholds">
                <ul className="space-y-1">{a.validationPack.hypotheses.map((h) => <li key={h.key} className="text-xs"><span className="text-ink">{h.statement}</span><span className="block text-ink-subtle">Test: {h.test} · Pass: {h.successThreshold} · Fail: {h.failureThreshold}{h.requiresApproval.length ? ` · needs approval (${h.requiresApproval.map(human).join(", ")})` : ""}</span></li>)}</ul>
              </KeyValue>
              <KeyValue label={`Interview plan (${a.validationPack.interviewPlan.sampleSize} interviews; needs approval)`}><span className="text-xs">{a.validationPack.interviewPlan.audience}. {a.validationPack.interviewPlan.recruiting}</span><List xs={a.validationPack.interviewPlan.questions.slice(0, 6)} /></KeyValue>
              <KeyValue label="Landing page draft (not published)"><span className="text-xs"><b>{a.validationPack.landingPage.headline}</b> — {a.validationPack.landingPage.subheadline}. CTA: {a.validationPack.landingPage.callToAction}</span></KeyValue>
              <KeyValue label="Pricing experiment (needs approval)"><span className="text-xs">{a.validationPack.pricingExperiment.method} Pass: {a.validationPack.pricingExperiment.successThreshold}</span></KeyValue>
              <KeyValue label="Waitlist">{a.validationPack.waitlist.consent} <span className="text-xs text-ink-subtle">Pass: {a.validationPack.waitlist.successThreshold}</span></KeyValue>
              <KeyValue label="Prototype requirements"><List xs={a.validationPack.prototype.mustHave} /><span className="text-xs text-ink-subtle">Constraints: {a.validationPack.prototype.constraints.join("; ")}</span></KeyValue>
            </CardBody>
          </Card>

          <Card data-testid="assessment-sources">
            <CardHeader title="Sources and methodology" description="Every published statistic used, with vintage, retrieval time and content hash; then each data request of the latest run." />
            <CardBody className="space-y-2 text-xs">
              <ul className="space-y-1">{a.sources.map((s) => <li key={s.url + s.vintage}><a href={s.url} className="text-blue" target="_blank" rel="noopener noreferrer nofollow">{s.label}</a> · {s.publisher} · vintage {s.vintage} · retrieved {formatDateTime(s.retrievedAt)}{s.sha256 ? ` · sha256 ${s.sha256.slice(0, 12)}…` : ""} · {s.license}</li>)}</ul>
              {requests.length ? <ul className="space-y-0.5 text-ink-subtle">{requests.map((r) => <li key={r.url}>{r.status === "retrieved" ? "✓" : "✗"} {r.title ?? r.provider} {r.httpStatus ? `HTTP ${r.httpStatus}` : ""}{r.error ? ` — ${r.error}` : ""}</li>)}</ul> : null}
              <List xs={a.methodology} />
              {history.length > 1 ? <p className="text-ink-subtle">History: {history.map((h) => `v${h.version} ${human(h.tier)}`).join(" · ")}</p> : null}
            </CardBody>
          </Card>
        </>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {open && canAnalyse ? (
          <Card>
            <CardHeader title="Your assumptions" description={c.assumptionsUpdatedAt ? `Last set by ${c.assumptionsBy ?? "a person"} on ${formatDateTime(c.assumptionsUpdatedAt)}.` : "None set: the assessment uses only evidence and published data."} />
            <CardBody><AssumptionsForm action={assumptionsAction.bind(null, c.id)} profiles={profiles} current={c.assumptions as Record<string, unknown>} /></CardBody>
          </Card>
        ) : null}
        <Card data-testid="candidate-outcomes">
          <CardHeader title="Outcomes" description="Real results only (decisions are recorded automatically). They inform ranking calibration, which an admin must apply." />
          <CardBody className="space-y-2 text-sm">
            {outcomes.length ? <ul className="space-y-1 text-xs">{outcomes.map((o) => <li key={o.id}><Badge tone={o.outcome === "validated" || o.outcome === "approved" ? "green" : "red"}>{o.outcome}</Badge> {o.source} · {o.recordedByName ?? "—"} · {formatDateTime(o.createdAt)}{o.reason ? ` — ${o.reason}` : ""}</li>)}</ul> : <p className="text-xs text-ink-subtle">No outcome recorded.</p>}
            {isAdmin ? <OutcomeForm action={outcomeAction.bind(null, c.id)} /> : null}
          </CardBody>
        </Card>
      </div>
      {!a ? <Callout tone="info" title="Nothing estimated">Until the worker finishes an assessment, market size, customers, spend and revenue are unknown.</Callout> : null}
    </div>
  );
}
