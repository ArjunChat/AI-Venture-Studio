import Link from "next/link";
import { CheckCircle2, Circle, FlaskConical, Sparkles } from "lucide-react";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { getOpportunityIntelligence } from "@/lib/services/intelligence";
import { BUSINESS_MODELS, businessModelLabel } from "@/lib/intelligence/business-models";
import { CONFIDENCE_LABELS, EVIDENCE_CATEGORY_CRITERIA, MISSING_LABELS, RECOMMENDATION_LABELS, weightsFor } from "@/lib/intelligence/evaluation";
import { GRADE_LABELS } from "@/lib/intelligence/evidence-quality";
import { PHASE_LABELS, readyForReview } from "@/lib/intelligence/discovery";
import { EXPERIMENT_OUTCOMES, EXPERIMENT_STATUSES } from "@/lib/intelligence/validation";
import { RULE_BASED_DISCLAIMER } from "@/lib/intelligence/market-research";
import { EVIDENCE_CATEGORIES, optionLabel } from "@/lib/domain/constants";
import { formatDateTime, formatPct, formatUsd } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, Progress } from "@/components/ui/misc";
import { ApprovalStatusBadge, ScorePill, StageBadge } from "@/components/status";
import {
  createExperimentAction, requestExperimentApprovalAction, runResearchAction, saveEvaluationAction, updateExperimentAction,
} from "../intelligence-actions";
import { EvaluationForm, ExperimentForm, ExperimentStatusForm, MessageActionButton } from "./intelligence-forms";

const gradeTone = (g: string) => (g === "strong" ? "green" : g === "moderate" ? "blue" : g === "weak" ? "amber" : "slate") as "green" | "blue" | "amber" | "slate";
const opt = (list: readonly { value: string; label: string; tone?: string }[], v: string | null) => list.find((o) => o.value === v);

export async function IntelligenceTab({ ctx, id, archived }: { ctx: AuthContext; id: string; archived: boolean }) {
  const intel = await getOpportunityIntelligence(ctx, id);
  const { evaluation: ev, progress, latest } = intel;
  const canRun = can(ctx.role, "agent.run") && can(ctx.role, "research.write") && !archived;
  const canEvaluate = can(ctx.role, "score.write") && !archived;
  const canPlan = can(ctx.role, "research.write") && !archived;
  const canRequest = can(ctx.role, "approval.request") && !archived;
  const review = readyForReview(progress);
  const weights = Object.fromEntries(BUSINESS_MODELS.map((m) => [m.value, weightsFor(m.value)]));

  return (
    <div className="space-y-5">
      {/* Workflow */}
      <Card>
        <CardHeader
          title="Venture workflow"
          description="Problem discovery → research → evidence → evaluation → validation planning → human approval → venture creation. The engine prepares; people decide."
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-ink">{progress.completed}/{progress.total} steps</span>
            <Progress value={progress.completed / progress.total} className="max-w-48" />
            <Badge tone="violet">Phase: {PHASE_LABELS[progress.phase]}</Badge>
            <span className="text-xs text-ink-subtle">Recorded work supports stage</span> <StageBadge value={progress.recommendedStage} />
          </div>
          <ol className="grid gap-2 sm:grid-cols-2">
            {progress.steps.map((s) => (
              <li key={s.key} className="flex items-start gap-2 rounded-lg border border-line p-2.5">
                {s.status === "done" ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-positive" aria-label="Done" /> : <Circle className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-label="To do" />}
                <div className="min-w-0">
                  <p className="text-sm text-ink">{s.label}</p>
                  {s.status === "todo" ? <p className="text-xs text-ink-subtle">{s.helper}</p> : null}
                </div>
              </li>
            ))}
          </ol>
          {progress.nextAction ? (
            <Callout tone="info" title={`Next: ${progress.nextAction.action}`}>{progress.nextAction.helper}</Callout>
          ) : (
            <Callout tone="success" title="All steps recorded. The decision is a human one." />
          )}
          {review.ready && progress.nextAction?.step === "review" && canRequest ? (
            <Button asChild size="sm"><Link href={`/approvals/new?opportunityId=${id}`}>Submit for human approval</Link></Button>
          ) : null}
        </CardBody>
      </Card>

      {/* Market Research Agent */}
      <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-2"><Sparkles className="size-4 text-gold" />Market Research Agent</span>}
          description="Rule-based mode: builds a research plan, grades the evidence, states testable hypotheses and plans validation from what is recorded."
          action={<Link href="/agents" className="text-xs text-ink-subtle hover:text-ink">Agent Command Center</Link>}
        />
        <CardBody className="space-y-3">
          <Callout tone="warning" title="Not an AI research run">{RULE_BASED_DISCLAIMER} Cost: $0. Live research needs a model and sources and is blocked while the paid AI budget is $0.</Callout>
          <div className="flex flex-wrap items-start gap-4">
            {canRun ? <MessageActionButton action={runResearchAction.bind(null, id)} label={<><Sparkles />Run rule-based analysis</>} pendingLabel="Analysing…" /> : null}
            {intel.lastAgentRun ? (
              <p className="text-xs text-ink-subtle">
                Last run {formatDateTime(intel.lastAgentRun.createdAt)} · {intel.lastAgentRun.kind === "rule_based_analysis" ? "rule-based, no model" : intel.lastAgentRun.mode} ·{" "}
                <Link className="text-blue hover:underline" href={`/runs/${intel.lastAgentRun.id}`}>view run log</Link>
              </p>
            ) : <p className="text-xs text-ink-subtle">Not run yet for this opportunity.</p>}
          </div>
        </CardBody>
      </Card>

      {/* Evaluation */}
      <Card>
        <CardHeader
          title="Venture evaluation"
          description={latest ? `Version ${latest.version} · ${businessModelLabel(latest.businessModel)} · ${latest.source === "human" ? "by" : "source"} ${latest.source === "human" ? (latest.createdByName ?? "a member") : latest.source} · ${formatDateTime(latest.createdAt)}` : "14 criteria, weighted by business model. Not yet evaluated."}
        />
        <CardBody className="space-y-4">
          <Callout tone={ev.weightedScore == null ? "warning" : "info"} title="A score is not proof of viability">{ev.caveat}</Callout>
          <div className="grid gap-3 sm:grid-cols-4">
            <div><p className="text-xs text-ink-subtle">Weighted score</p><ScorePill score={ev.weightedScore} className="mt-1" /></div>
            <div><p className="text-xs text-ink-subtle">Assessed (by weight)</p><p className="mt-1 text-sm font-semibold tabular text-ink">{formatPct(ev.coverage)}</p></div>
            <div><p className="text-xs text-ink-subtle">Evidence quality</p><Badge tone={gradeTone(intel.evidence.grade)} className="mt-1">{GRADE_LABELS[intel.evidence.grade]}</Badge></div>
            <div><p className="text-xs text-ink-subtle">Confidence</p><p className="mt-1 text-sm text-ink">{CONFIDENCE_LABELS[ev.confidence]}</p></div>
          </div>
          <p className="text-sm"><span className="text-ink-subtle">Recommendation:</span> <span className="text-ink">{RECOMMENDATION_LABELS[ev.recommendation]}</span></p>
          {ev.redFlags.length ? (
            <Callout tone="danger" title="Red flags">{ev.redFlags.map((f) => `${f.label} (${f.score}/10)`).join(" · ")}</Callout>
          ) : null}
          <ul className="divide-y divide-line rounded-lg border border-line">
            {ev.criteria.map((r) => (
              <li key={r.criterion} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_80px_110px]">
                <div className="min-w-0">
                  <p className="text-sm text-ink">{r.label} <span className="text-[11px] text-ink-subtle tabular">×{r.weight}</span></p>
                  {r.rationale ? <p className="text-xs text-ink-muted">{r.rationale}</p> : null}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {r.missing.filter((m) => m !== "not_scored").map((m) => <Badge key={m} tone="amber">{MISSING_LABELS[m]}</Badge>)}
                  </div>
                </div>
                <div>{r.score != null ? <ScorePill score={r.score} /> : <span className="text-xs text-ink-subtle">Not assessed</span>}</div>
                <div><Badge tone={gradeTone(r.evidenceGrade)}>{r.evidenceCount} · {r.evidenceGrade === "none" ? "no evidence" : r.evidenceGrade}</Badge></div>
              </li>
            ))}
          </ul>
          {ev.missingInformation.length ? (
            <details className="text-sm">
              <summary className="cursor-pointer text-ink-muted">Missing information ({ev.missingInformation.length})</summary>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs text-ink-muted">{ev.missingInformation.map((m) => <li key={m}>{m}</li>)}</ul>
            </details>
          ) : null}
          <details className="text-xs text-ink-subtle">
            <summary className="cursor-pointer">How evidence is matched to criteria</summary>
            <ul className="mt-2 space-y-0.5 pl-1">
              {Object.entries(EVIDENCE_CATEGORY_CRITERIA).map(([cat, keys]) => (
                <li key={cat}>{optionLabel(EVIDENCE_CATEGORIES, cat)} → {keys.map((k) => ev.criteria.find((c) => c.criterion === k)?.label).join(", ")}</li>
              ))}
            </ul>
          </details>
          {latest?.costEstimate ? (
            <p className="text-xs text-ink-muted">
              Cost estimate (planning): build {latest.costEstimate.buildUsdMin != null ? formatUsd(latest.costEstimate.buildUsdMin) : "?"}–{latest.costEstimate.buildUsdMax != null ? formatUsd(latest.costEstimate.buildUsdMax) : "?"}
              {latest.costEstimate.monthlyUsd != null ? `, running ${formatUsd(latest.costEstimate.monthlyUsd)}/month` : ""}
            </p>
          ) : null}
          {intel.history.length > 1 ? (
            <p className="text-xs text-ink-subtle">History: {intel.history.map((h) => `v${h.version} ${h.weightedScore ?? "—"}`).join(" · ")}</p>
          ) : null}
          {canEvaluate ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">{latest ? "Re-evaluate (saves a new version)" : "Evaluate"}</summary>
              <div className="mt-3">
                <EvaluationForm
                  action={saveEvaluationAction.bind(null, id)}
                  weights={weights}
                  initial={latest ? { businessModel: latest.businessModel, criteria: latest.criteria, cost: latest.costEstimate, notes: latest.notes } : null}
                />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      {/* Validation experiments */}
      <Card>
        <CardHeader
          title={<span className="inline-flex items-center gap-2"><FlaskConical className="size-4 text-violet" />Validation experiments</span>}
          description="Plans with success and failure criteria set in advance. Nothing here has run unless a person recorded that it did. Contacting people or spending money needs an approved approval first."
        />
        {intel.experiments.length === 0 ? (
          <CardBody><EmptyState title="No experiments planned" description="Run the rule-based analysis to propose experiments for the weakest, least-evidenced criteria, or plan one yourself." /></CardBody>
        ) : (
          <ul className="divide-y divide-line">
            {intel.experiments.map((x) => {
              const st = opt(EXPERIMENT_STATUSES, x.status);
              const out = opt(EXPERIMENT_OUTCOMES, x.outcome);
              const needsApproval = x.needsExternalContact || x.needsSpending;
              return (
                <li key={x.id} className="space-y-2 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={(st?.tone ?? "slate") as "slate"} dot>{st?.label ?? x.status}</Badge>
                    <Badge tone="slate">{x.typeLabel}</Badge>
                    {x.source === "rule_based" ? <Badge tone="neutral">Proposed by rule-based agent</Badge> : null}
                    {x.needsExternalContact ? <Badge tone="amber">Contacts people</Badge> : null}
                    {x.needsSpending ? <Badge tone="amber">Spending</Badge> : null}
                    {x.approvalStatus ? <ApprovalStatusBadge value={x.approvalStatus} /> : null}
                    {out ? <Badge tone={(out.tone ?? "slate") as "slate"}>{out.label}</Badge> : null}
                  </div>
                  <p className="font-medium text-ink">{x.title}</p>
                  <p className="text-sm text-ink-muted"><span className="text-ink-subtle">Hypothesis:</span> {x.hypothesis}</p>
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs text-ink-subtle">Plan details</summary>
                    <dl className="mt-2 grid gap-2 text-xs text-ink-muted sm:grid-cols-2">
                      <div><dt className="text-ink-subtle">Audience</dt><dd>{x.targetAudience}</dd></div>
                      <div><dt className="text-ink-subtle">Estimated cost · duration</dt><dd>{formatUsd(x.estCostMinUsd)}–{formatUsd(x.estCostMaxUsd)}{x.durationDays ? ` · ${x.durationDays} days` : ""}</dd></div>
                      <div className="sm:col-span-2"><dt className="text-ink-subtle">Method</dt><dd><ol className="list-decimal pl-4">{x.method.map((m) => <li key={m}>{m}</li>)}</ol></dd></div>
                      <div><dt className="text-ink-subtle">Resources</dt><dd>{x.resources.join(", ") || "—"}</dd></div>
                      <div><dt className="text-ink-subtle">Targets</dt><dd>{x.targetsCriteria.map((k) => ev.criteria.find((c) => c.criterion === k)?.label ?? k).join(", ") || "—"}</dd></div>
                      <div><dt className="text-ink-subtle">Success if</dt><dd>{x.successCriteria}</dd></div>
                      <div><dt className="text-ink-subtle">Failure if</dt><dd>{x.failureCriteria}</dd></div>
                      {x.expectedLearning ? <div><dt className="text-ink-subtle">Expected learning</dt><dd>{x.expectedLearning}</dd></div> : null}
                      {x.nextDecision ? <div><dt className="text-ink-subtle">Next decision</dt><dd>{x.nextDecision}</dd></div> : null}
                    </dl>
                  </details>
                  {x.results ? (
                    <p className="rounded-lg border border-line bg-surface-2/40 p-2 text-sm text-ink-muted">
                      <span className="text-ink-subtle">Results (recorded by {x.resultsRecordedByName ?? "a member"}{x.resultsRecordedAt ? `, ${formatDateTime(x.resultsRecordedAt)}` : ""}):</span> {x.results}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-start gap-3">
                    {canPlan ? <ExperimentStatusForm action={updateExperimentAction.bind(null, x.id)} status={x.status} /> : null}
                    {canRequest && needsApproval && x.status === "planned" && (!x.approvalId || ["rejected", "withdrawn"].includes(x.approvalStatus ?? "")) ? (
                      <MessageActionButton action={requestExperimentApprovalAction.bind(null, x.id)} label="Request approval to run" pendingLabel="Requesting…" variant="secondary" />
                    ) : null}
                    {x.approvalId ? <Link href={`/approvals/${x.approvalId}`} className="self-center text-xs text-blue hover:underline">View approval</Link> : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {canPlan ? (
          <CardBody className="border-t border-line">
            <details>
              <summary className="cursor-pointer text-sm font-medium text-ink">Plan an experiment yourself</summary>
              <div className="mt-3"><ExperimentForm action={createExperimentAction.bind(null, id)} /></div>
            </details>
          </CardBody>
        ) : null}
      </Card>
    </div>
  );
}
