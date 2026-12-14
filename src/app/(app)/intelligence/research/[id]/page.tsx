import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getResearchRun } from "@/lib/services/research";
import { DECISION_LABELS, type Decision } from "@/lib/intelligence/decision";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { MessageActionButton } from "../../../ventures/[id]/gtm-forms";
import { cancelResearchAction, promoteFindingAction, reviewCandidateAction } from "../../actions";
import { PromoteFindingForm } from "../../forms";
import { IntelTabs, ModeBadge, StanceBadge, StatusBadge, human, subjectOptions } from "../../ui";

export const metadata = { title: "Research report" };
export const dynamic = "force-dynamic";

interface SynthesisView {
  hypotheses?: { index: number; statement: string; supporting: number; contradicting: number; verdict: string }[];
  missing?: string[];
  simulatedExcluded?: number;
  competitors?: { name: string; mentions: number; sources: string[] }[];
  problems?: { description: string; frequency: string; supporting: number; contradicting: number; sources: string[] }[];
}

export default async function ResearchReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try { data = await getResearchRun(ctx, id); } catch (e) { if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound(); throw e; }
  const { run, sources, byDimension, candidates, jobs, recommendation, steps, findings } = data;
  const canRun = can(ctx.role, "agent.run");
  const canWrite = can(ctx.role, "research.write");
  const canReview = can(ctx.role, "venture.write");
  const opps = canWrite && !run.opportunityId ? (await subjectOptions(ctx)).opportunities : [];
  const syn = (run.synthesis ?? {}) as SynthesisView;
  const real = findings.filter((f) => !f.simulated).length;
  return (
    <div>
      <PageHeader eyebrow="Research report" title={run.segment}
        description={<span className="flex flex-wrap items-center gap-2"><StatusBadge s={run.status} /><ModeBadge mode={run.mode} />
          <span>{run.opportunityTitle ? <>Opportunity: <Link className="text-blue" href={`/opportunities/${run.opportunityId}`}>{run.opportunityTitle}</Link></> : run.ventureName ? `Venture: ${run.ventureName}` : "Open discovery"}</span></span>}
        actions={canRun && ["queued", "running"].includes(run.status) ? <MessageActionButton action={cancelResearchAction.bind(null, run.id)} label="Cancel run" pendingLabel="Cancelling…" /> : null} />
      <IntelTabs active="overview" />
      {run.mode === "simulated" ? (
        <Callout tone="warning" title="SIMULATED research — nothing here is evidence" className="mb-5">
          These findings come from a fictional fixture corpus on a reserved .invalid host. They demonstrate the workflow only. They cannot be recorded as evidence, create candidates or influence recommendations.
        </Callout>
      ) : null}
      {run.limitations.length ? (
        <Callout tone="info" title="Limitations of this run" className="mb-5">
          <ul className="list-disc pl-5" data-testid="run-limitations">{run.limitations.map((l) => <li key={l}>{l}</li>)}</ul>
        </Callout>
      ) : null}
      {run.error ? <Callout tone="danger" title="Run error" className="mb-5">{run.error}</Callout> : null}

      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card data-testid="discovery-steps">
          <CardHeader title="Discovery workflow (12 steps)" description="Status over recorded facts. Step 12 is done only when a person decides." />
          <CardBody>
            <ol className="space-y-1.5 text-sm">{steps.map((s, i) => (
              <li key={s.key} className="flex items-start gap-2">
                <span className="w-5 shrink-0 text-right text-xs text-ink-subtle tabular">{i + 1}.</span>
                <StatusBadge s={s.status} />
                <span className="flex-1"><span className="text-ink">{s.label}</span> <span className="text-xs text-ink-subtle">({s.owner})</span>{s.note ? <span className="block text-xs text-ink-muted">{s.note}</span> : null}</span>
              </li>))}</ol>
          </CardBody>
        </Card>
        <div className="space-y-5">
          <Card data-testid="research-jobs">
            <CardHeader title="Worker jobs" description="Each step is a queued job with retries, cancellation and an audit trail." />
            <CardBody>
              <ul className="divide-y divide-line text-sm">{jobs.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center gap-2 py-2">
                  <StatusBadge s={j.state} />
                  <Link href={`/operations/jobs/${j.id}`} className="text-ink hover:text-blue">{j.label}</Link>
                  <span className="text-xs text-ink-subtle">attempt {j.attempts}/{j.maxAttempts}</span>
                  {j.lastError ? <span className="w-full text-xs text-danger">{j.lastError}</span> : null}
                </li>))}</ul>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Run details" />
            <CardBody className="grid gap-3 sm:grid-cols-2">
              <KeyValue label="Requested by">{run.requestedByName ?? "—"}</KeyValue>
              <KeyValue label="Created">{formatDateTime(run.createdAt)}</KeyValue>
              <KeyValue label="Sources">{sources.length} ({sources.filter((s) => s.status === "retrieved").length} retrieved)</KeyValue>
              <KeyValue label="Findings">{findings.length} ({real} real, {findings.length - real} simulated)</KeyValue>
              <KeyValue label="Recommendation">{recommendation ? <Link className="text-blue" href={`/intelligence/decisions#${recommendation.id}`}>{DECISION_LABELS[recommendation.decision as Decision]} · {human(recommendation.status)}</Link> : "None"}</KeyValue>
              <KeyValue label="Finished">{run.finishedAt ? formatDateTime(run.finishedAt) : "—"}</KeyValue>
            </CardBody>
          </Card>
        </div>
      </div>

      <Card className="mb-5" data-testid="research-hypotheses">
        <CardHeader title="Hypotheses" description="Generated or supplied hypotheses are not facts. Verdicts count REAL findings only." />
        <CardBody>
          <ul className="space-y-1.5 text-sm">{(syn.hypotheses ?? run.hypotheses.map((h, i) => ({ index: i, statement: h, supporting: 0, contradicting: 0, verdict: "no_evidence" }))).map((h) => (
            <li key={h.index} className="flex flex-wrap items-center gap-2">
              <Badge tone={h.verdict === "supported" ? "green" : h.verdict === "contradicted" ? "red" : h.verdict === "contested" ? "amber" : "neutral"}>{human(h.verdict)}</Badge>
              <span className="text-ink">{h.statement}</span>
              <span className="text-xs text-ink-subtle">+{h.supporting} / −{h.contradicting}</span>
            </li>))}</ul>
          {syn.missing?.length ? (
            <div className="mt-4"><p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">Missing information</p>
              <ul className="list-disc pl-5 text-sm text-ink-muted" data-testid="research-missing">{syn.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
          ) : null}
        </CardBody>
      </Card>

      <Card className="mb-5" data-testid="research-sources">
        <CardHeader title="Sources" description="Every source consulted, with retrieval status, robots decision and content hash." />
        <CardBody>
          {sources.length === 0 ? <p className="text-sm text-ink-muted">No sources yet. The collect job has not run.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-ink-subtle"><th className="py-2 pr-2 font-medium">Source</th><th className="px-2 py-2 font-medium">Status</th><th className="px-2 py-2 font-medium">Robots</th><th className="px-2 py-2 text-right font-medium">Findings</th><th className="px-2 py-2 font-medium">Retrieved</th></tr></thead>
                <tbody>{sources.map((s) => (
                  <tr key={s.id} className="border-b border-line last:border-0 align-top">
                    <td className="py-2 pr-2"><span className="text-ink">{s.title ?? s.url}</span>{s.simulated ? <Badge tone="amber" className="ml-2">simulated</Badge> : null}
                      <span className="block break-all font-mono text-[11px] text-ink-subtle">{s.finalUrl ?? s.url}</span>
                      {s.sha256 ? <span className="block font-mono text-[10px] text-ink-subtle">sha256 {s.sha256.slice(0, 16)}…</span> : null}
                      {s.error ? <span className="block text-xs text-danger">{s.error}</span> : null}</td>
                    <td className="px-2 py-2"><StatusBadge s={s.status} />{s.httpStatus ? <span className="ml-1 text-xs text-ink-subtle">HTTP {s.httpStatus}</span> : null}</td>
                    <td className="px-2 py-2 text-xs">{human(s.robots)}</td>
                    <td className="px-2 py-2 text-right tabular">{s.findings}</td>
                    <td className="px-2 py-2 text-xs text-ink-muted">{s.retrievedAt ? formatDateTime(s.retrievedAt) : "—"}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card className="mb-5" data-testid="research-findings">
        <CardHeader title="Findings by research dimension" description="Claims are what a source says, not verified facts. Recording one as evidence keeps it UNVERIFIED until a person checks it." />
        <CardBody className="space-y-5">
          {byDimension.map((d) => (
            <section key={d.dimension}>
              <h3 className="mb-2 text-sm font-medium text-ink">{d.label} <span className="text-xs text-ink-subtle">({d.findings.length})</span></h3>
              {d.findings.length === 0 ? <p className="text-xs text-ink-subtle">No findings for this dimension.</p> : (
                <ul className="space-y-3">{d.findings.map((f) => (
                  <li key={f.id} className="rounded-lg border border-line p-3 text-sm">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <StanceBadge s={f.stance} /><Badge tone="slate">{f.classification}</Badge><Badge tone="neutral">confidence {f.confidence}</Badge>
                      {f.simulated ? <Badge tone="amber">SIMULATED</Badge> : null}
                      {f.promotedEvidenceId ? <Badge tone="blue">recorded as unverified evidence</Badge> : null}
                    </div>
                    <p className="text-ink">{f.statement}</p>
                    {f.quote && f.quote !== f.statement ? <blockquote className="mt-1 border-l-2 border-line pl-2 text-xs text-ink-muted">“{f.quote}”</blockquote> : null}
                    <p className="mt-1 text-xs text-ink-subtle">{f.sourceTitle ?? "Untitled"} · <span className="break-all font-mono">{f.sourceUrl ?? "no source"}</span> · collected {formatDateTime(f.collectedAt)} · {f.provider}</p>
                    {f.limitations.length ? <p className="mt-1 text-xs text-warning">{f.limitations.join(" ")}</p> : null}
                    {canWrite && !f.simulated && !f.promotedEvidenceId && f.sourceUrl ? (
                      <div className="mt-2"><PromoteFindingForm action={promoteFindingAction.bind(null, f.id)} needsOpportunity={!f.opportunityId && !run.opportunityId} opportunities={opps} /></div>
                    ) : null}
                  </li>))}</ul>
              )}
            </section>
          ))}
        </CardBody>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card data-testid="research-candidates">
          <CardHeader title="Opportunity candidates" description="Drafted from real findings only; duplicates of existing opportunities are flagged." />
          <CardBody>
            {candidates.length === 0 ? <p className="text-sm text-ink-muted">{run.mode === "simulated" ? "Simulated runs never produce candidates." : "No candidates from this run."}</p> : (
              <ul className="divide-y divide-line">{candidates.map((c) => (
                <li key={c.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><StatusBadge s={c.status} /><span className="font-medium text-ink">{c.title}</span>
                    {c.duplicateTitle ? <Badge tone="amber">possible duplicate of {c.duplicateTitle}{c.similarity != null ? ` (${Math.round(c.similarity * 100)}%)` : ""}</Badge> : null}
                    {c.opportunityId ? <Link className="text-xs text-blue" href={`/opportunities/${c.opportunityId}`}>open opportunity</Link> : null}</div>
                  <p className="text-xs text-ink-muted">{c.problemStatement}</p>
                  {canReview && c.status === "pending_review" ? (
                    <div className="flex gap-2">
                      <MessageActionButton action={reviewCandidateAction.bind(null, c.id, "accepted")} label="Accept as opportunity" pendingLabel="Creating…" variant="primary" />
                      <MessageActionButton action={reviewCandidateAction.bind(null, c.id, "rejected")} label="Reject" pendingLabel="Rejecting…" />
                    </div>
                  ) : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card data-testid="research-synthesis">
          <CardHeader title="Problems and competitors found" description="Saved to the customer problem database and competitor profiles as unvalidated research." />
          <CardBody className="space-y-4 text-sm">
            <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">Problems</p>
              {syn.problems?.length ? <ul className="space-y-1">{syn.problems.map((p, i) => <li key={i}>{p.description} <span className="text-xs text-ink-subtle">· frequency {p.frequency} · +{p.supporting}/−{p.contradicting} · {p.sources.length} source(s)</span></li>)}</ul>
                : <p className="text-ink-muted">None.</p>}
              <Link className="mt-1 inline-block text-xs text-blue" href="/intelligence/problems">Customer problem database →</Link></div>
            <div><p className="mb-1 text-xs font-medium uppercase tracking-wide text-ink-subtle">Competitors mentioned</p>
              {syn.competitors?.length ? <ul className="space-y-1">{syn.competitors.map((c) => <li key={c.name}>{c.name} <span className="text-xs text-ink-subtle">· {c.mentions} mention(s)</span></li>)}</ul>
                : <p className="text-ink-muted">None.</p>}
              <Link className="mt-1 inline-block text-xs text-blue" href="/intelligence/competitors">Competitor intelligence →</Link></div>
            {syn.simulatedExcluded ? <p className="text-xs text-warning">{syn.simulatedExcluded} simulated finding(s) excluded from synthesis.</p> : null}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
