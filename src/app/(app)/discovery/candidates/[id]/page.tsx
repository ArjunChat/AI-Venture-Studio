import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getDiscoveryCandidate } from "@/lib/services/discovery";
import { getCandidateAssessment } from "@/lib/services/assessments";
import { AssessmentSection } from "./assessment";
import { listOpportunities } from "@/lib/services/opportunities";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { ActionButton, MergeForm, NoteForm } from "../../forms";
import { mergeAction, promoteAction, rejectAction, requestPromotionAction, requestResearchAction } from "../../actions";

export const metadata = { title: "Discovery candidate" };
export const dynamic = "force-dynamic";

const human = (s: string) => s.replace(/_/g, " ");
const LABELS: Record<string, string> = {
  deterministic_extraction: "Deterministic extraction", model_generated_analysis: "Model-generated analysis", externally_sourced_evidence: "Externally sourced evidence",
  simulated: "Simulated", human_verified: "Human-verified",
};
const show = (v: unknown) => (v === null || v === undefined ? "Unknown — not measured" : Array.isArray(v) ? (v.length ? v.join(", ") : "None observed") : String(v));

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try { data = await getDiscoveryCandidate(ctx, id); } catch (e) { if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound(); throw e; }
  const { candidate: c, evidence } = data;
  const i = c.intelligence;
  const open = c.status === "pending_review" || c.status === "research_requested";
  const canResearch = can(ctx.role, "research.write") && can(ctx.role, "agent.run");
  const isAdmin = can(ctx.role, "venture.write");
  const opps = isAdmin && open ? (await listOpportunities(ctx, {})).map((o) => ({ id: o.id, title: o.title })) : [];
  const assessmentData = await getCandidateAssessment(ctx, id);
  const review = c.agentReview as { agentKey?: string; status?: string; summary?: string; escalationReason?: string | null; label?: string; at?: string } | null;

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Discovery candidate" title={c.title}
        description={<span className="flex flex-wrap items-center gap-2">
          <Badge tone="gold">{human(c.status)}</Badge><Badge tone="slate">{c.sources} independent source(s)</Badge>
          {i ? <Badge tone="slate">{i.industryLabel}</Badge> : null}
          {(i?.labels ?? []).map((l) => <Badge key={l} tone={l === "simulated" ? "red" : "neutral"}>{LABELS[l] ?? l}</Badge>)}
          {c.opportunityId ? <Link className="text-blue" href={`/opportunities/${c.opportunityId}`}>Opportunity: {c.opportunityTitle}</Link> : null}
        </span>} />

      <Callout tone="info" title="A hypothesis, not a validated opportunity">
        <span className="text-xs">Built deterministically from public posts and records. No customer interviews, sales, market sizes or validation results exist unless shown below as evidence. Missing values are shown as unknown, never estimated.</span>
      </Callout>

      <AssessmentSection data={assessmentData} open={open} canAnalyse={canResearch} isAdmin={isAdmin} />

      {i ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Problem" />
            <CardBody className="space-y-3 text-sm">
              <KeyValue label="Problem statement">{i.problemStatement}</KeyValue>
              <KeyValue label="Target customer">{i.targetCustomer ?? "Unknown — no segment stated in the evidence"}</KeyValue>
              <KeyValue label="Signal types">{i.signalTypes.map((s) => `${s.label} (${s.items})`).join(", ") || "—"}</KeyValue>
              <KeyValue label="Alternatives mentioned">{show(i.alternatives)}</KeyValue>
              <KeyValue label="Competitors">{show(i.competitors)}</KeyValue>
              <KeyValue label="Evidence quality">{i.evidenceQuality.grade} — {i.evidenceQuality.basis}</KeyValue>
            </CardBody>
          </Card>
          <Card data-testid="candidate-metrics">
            <CardHeader title="Market attractiveness (measured separately)" description="Mentions are not demand. Each measure stands alone." />
            <CardBody className="space-y-2 text-sm">
              {Object.entries(i.marketAttractiveness).map(([k, m]) => (
                <KeyValue key={k} label={human(k.replace(/([A-Z])/g, "_$1").toLowerCase())}>
                  {show((m as { value: unknown }).value)}<span className="block text-xs text-ink-subtle">{(m as { basis: string }).basis}</span>
                </KeyValue>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Hypotheses (untested)" />
            <CardBody className="space-y-3 text-sm">
              <KeyValue label="Potential solution">{i.potentialSolution.text}</KeyValue>
              <KeyValue label={`Business model (${human(i.businessModel.model)})`}>{i.businessModel.text}</KeyValue>
              <KeyValue label="Pricing">{i.pricing.text}</KeyValue>
              <KeyValue label="Distribution">{i.distribution.text}</KeyValue>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Assumptions, risks and gaps" />
            <CardBody className="space-y-3 text-sm">
              <KeyValue label="Key assumptions"><ul className="list-disc pl-4">{i.keyAssumptions.map((a) => <li key={a}>{a}</li>)}</ul></KeyValue>
              <KeyValue label="Major risks"><ul className="list-disc pl-4">{i.majorRisks.map((a) => <li key={a}>{a}</li>)}</ul></KeyValue>
              <KeyValue label="Missing information"><ul className="list-disc pl-4">{i.missingInformation.map((a) => <li key={a}>{a}</li>)}</ul></KeyValue>
              <KeyValue label="Validation experiments"><ul className="list-disc pl-4">{i.validationExperiments.map((a) => <li key={a}>{a}</li>)}</ul></KeyValue>
              <KeyValue label="Next research action">{i.nextResearchAction.text}</KeyValue>
            </CardBody>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Preliminary score" description="Existing 14-criteria scoring; only criteria the evidence supports are scored." />
          <CardBody className="space-y-2 text-sm">
            <p>{c.preliminaryScore?.overall != null ? `${c.preliminaryScore.overall} overall` : "No overall score"} · {c.preliminaryScore?.scored ?? 0} criteria scored</p>
            {c.preliminaryScore?.note ? <p className="text-xs text-ink-subtle">{c.preliminaryScore.note}</p> : null}
            <ul className="space-y-1">{(c.preliminaryScore?.assessments ?? []).map((a) => <li key={a.criterion} className="text-xs"><span className="text-ink">{human(a.criterion)}: {a.score}</span> — {a.rationale}</li>)}</ul>
          </CardBody>
        </Card>
        <Card data-testid="candidate-review">
          <CardHeader title="Agent review" description="Deterministic Opportunity Analyst mission (no model, $0). Its draft decision always needs a person." />
          <CardBody className="space-y-2 text-sm">
            {review ? (<>
              <p><Badge tone="slate">{human(review.status ?? "")}</Badge> <Badge tone="neutral">{LABELS[review.label ?? ""] ?? review.label}</Badge> <span className="text-xs text-ink-subtle">{review.at ? formatDateTime(review.at) : ""}</span></p>
              <p className="text-ink-muted">{review.summary}</p>
              {review.escalationReason ? <p className="text-xs text-warning">Escalated: {review.escalationReason}</p> : null}
            </>) : <p className="text-ink-muted">No mission has finished yet.</p>}
            {c.missions.length ? <p className="text-xs text-ink-subtle">Missions: {c.missions.map((m) => <Link key={m.id} href={`/agents/missions/${m.id}`} className="mr-2 text-blue">{human(m.agentKey)} ({m.status})</Link>)}</p> : null}
          </CardBody>
        </Card>
      </div>

      {open ? (
        <Card data-testid="candidate-decisions">
          <CardHeader title="Decisions" description="Research requests are analyst-level. Promotion needs an approved request in Human Approvals; reject and merge are admin decisions." />
          <CardBody className="grid gap-5 md:grid-cols-3">
            {canResearch ? <div><p className="mb-1 text-xs font-medium text-ink">Request more research</p><NoteForm action={requestResearchAction.bind(null, c.id)} label="Queue research mission" pendingLabel="Queuing…" placeholder="What should the agents look at?" /></div> : null}
            <div className="space-y-2">
              <p className="text-xs font-medium text-ink">Promote to opportunity</p>
              {!c.approvalId && can(ctx.role, "approval.request") ? <ActionButton action={requestPromotionAction.bind(null, c.id)} label="Request promotion approval" pendingLabel="Requesting…" /> : null}
              {c.approvalId ? <p className="text-xs text-ink-subtle">Approval: <Link className="text-blue" href={`/approvals/${c.approvalId}`}>{c.approvalStatus}</Link></p> : null}
              {isAdmin && c.approvalStatus === "approved" ? <ActionButton action={promoteAction.bind(null, c.id)} label="Create opportunity" pendingLabel="Creating…" variant="primary" /> : null}
            </div>
            {isAdmin ? <div className="space-y-3">
              <div><p className="mb-1 text-xs font-medium text-ink">Merge into existing</p><MergeForm action={mergeAction.bind(null, c.id)} opportunities={opps} /></div>
              <div><p className="mb-1 text-xs font-medium text-ink">Reject</p><NoteForm action={rejectAction.bind(null, c.id)} label="Reject candidate" pendingLabel="Rejecting…" placeholder="Reason" /></div>
            </div> : null}
          </CardBody>
        </Card>
      ) : c.reviewNote ? <Callout tone="info" title={`Decided by ${c.reviewedByName ?? "a person"}`}>{c.reviewNote}</Callout> : null}

      <Card data-testid="candidate-evidence">
        <CardHeader title="Supporting evidence and provenance" description="Verbatim quotes from retrieved public items. Unverified until a person verifies them against the source." />
        <ul className="divide-y divide-line">
          {evidence.map((e) => (
            <li key={e.id} className="space-y-1 px-5 py-3 text-sm">
              <blockquote className="border-l-2 border-line pl-3 text-ink-muted">“{e.quote}”</blockquote>
              <p className="text-xs text-ink-subtle">
                {e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-blue">{e.sourceTitle ?? e.sourceUrl}</a> : "No URL"}
                {" "}· {e.provider} · confidence {e.confidence}{e.publishedAt ? ` · published ${formatDateTime(e.publishedAt)}` : ""}{e.retrievedAt ? ` · retrieved ${formatDateTime(e.retrievedAt)}` : ""}
                {e.contentHash ? ` · hash ${e.contentHash}` : ""}{e.promoted ? " · promoted to evidence" : ""}
              </p>
              {e.license ? <p className="text-xs text-ink-subtle">Licence: {e.license}</p> : null}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
