import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Archive, ArchiveRestore, ExternalLink, FilePlus2, Gavel, Pencil, Plus, Rocket, Scale, Trash2 } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import {
  getOpportunity, listAssumptions, listCompetitors, listNotes,
} from "@/lib/services/opportunities";
import { listEvidence, listResearchDocuments } from "@/lib/services/evidence";
import { getScoreSheet } from "@/lib/services/scoring";
import { listAuditLogs } from "@/lib/services/audit";
import { listApprovals } from "@/lib/services/approvals";
import { listVentures } from "@/lib/services/ventures";
import { GAP_REASON_LABELS, scoreCaveat } from "@/lib/domain/scoring";
import {
  ASSUMPTION_KINDS, ASSUMPTION_TOPICS, COMPETITOR_TYPES, EVIDENCE_CATEGORIES, EVIDENCE_STATUSES, RESEARCH_DOC_TYPES,
  optionLabel,
} from "@/lib/domain/constants";
import { formatDate, formatDateTime, formatPct, formatUsd, timeAgo, truncate } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, KeyValue, PageHeader, Progress, TabNav, TextBlock } from "@/components/ui/misc";
import {
  ApprovalStatusBadge, AssumptionStatusBadge, ConfidenceBadge, DocStatusBadge, EvidenceStatusBadge, ScorePill, StageBadge,
  VentureStatusBadge,
} from "@/components/status";
import { ActionForm } from "@/components/forms/action-form";
import {
  addCompetitorAction, addNoteAction, archiveAction, changeStageAction, deleteAssumptionAction, deleteCompetitorAction,
  restoreAction, saveAssumptionAction,
} from "../actions";
import { AssumptionForm, CompetitorForm, EditableAssumption, NoteForm, StageSelect } from "./workspace-forms";
import { IntelligenceTab } from "./intelligence-tab";

export const metadata: Metadata = { title: "Opportunity" };

const TABS = ["overview", "intelligence", "evidence", "assumptions", "competitors", "scoring", "research", "notes", "activity"] as const;
type Tab = (typeof TABS)[number];

export default async function OpportunityPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const ctx = await requireAuth();
  let opp;
  try {
    opp = await getOpportunity(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const tab: Tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as Tab) : "overview";

  const [evidence, assumptions, competitors, sheet, docs, notes, approvals, ventures] = await Promise.all([
    listEvidence(ctx, { opportunityId: id }),
    listAssumptions(ctx, id),
    listCompetitors(ctx, id),
    getScoreSheet(ctx, id),
    listResearchDocuments(ctx, id),
    listNotes(ctx, id),
    listApprovals(ctx, { opportunityId: id }),
    listVentures(ctx),
  ]);
  const venture = ventures.find((v) => v.opportunityId === id) ?? null;
  const canWrite = can(ctx.role, "opportunity.write");
  const archived = opp.stage === "archived";
  const href = (t: Tab) => (t === "overview" ? `/opportunities/${id}` : `/opportunities/${id}?tab=${t}`);
  const pendingApproval = approvals.find((a) => a.status === "pending" || a.status === "changes_requested");

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle">
        <Link href="/opportunities" className="hover:text-ink">Opportunity Pipeline</Link> <span aria-hidden>/</span> {truncate(opp.title, 60)}
      </div>
      <PageHeader
        eyebrow={opp.categoryName ?? "Uncategorised"}
        title={opp.title}
        description={opp.summary ?? undefined}
        actions={
          canWrite ? (
            <div className="flex flex-wrap items-center gap-2">
              {!archived ? (
                <>
                  <Button asChild variant="secondary" size="sm"><Link href={`/opportunities/${id}/edit`}><Pencil />Edit</Link></Button>
                  <Button asChild variant="secondary" size="sm"><Link href={`/evidence/new?opportunityId=${id}`}><Plus />Evidence</Link></Button>
                  <Button asChild variant="secondary" size="sm"><Link href={`/opportunities/${id}/score`}><Scale />Score</Link></Button>
                  <ActionForm action={archiveAction.bind(null, id)} confirmMessage="Archive this opportunity? It can be restored later.">
                    <Button type="submit" variant="ghost" size="sm"><Archive />Archive</Button>
                  </ActionForm>
                </>
              ) : (
                <ActionForm action={restoreAction.bind(null, id)}>
                  <Button type="submit" variant="secondary" size="sm"><ArchiveRestore />Restore</Button>
                </ActionForm>
              )}
            </div>
          ) : null
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-line bg-surface/60 px-4 py-3">
        <StageBadge value={opp.stage} />
        <span className="text-xs text-ink-subtle">since {formatDate(opp.stageChangedAt)}</span>
        <span className="h-4 w-px bg-line" aria-hidden />
        <ScorePill score={sheet.summary.weightedScore} scored={sheet.summary.scoredCount} total={sheet.summary.activeCount} />
        <span className="text-xs text-ink-muted tabular">{opp.evidenceCount} evidence · {opp.verifiedEvidenceCount} verified</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canWrite && !archived ? <StageSelect action={changeStageAction.bind(null, id)} current={opp.stage} /> : null}
          {canWrite && !archived && !pendingApproval && ["opportunity_scored", "market_validation", "problem_validation", "awaiting_approval"].includes(opp.stage) ? (
            <Button asChild size="sm"><Link href={`/approvals/new?opportunityId=${id}`}><Gavel />Request approval</Link></Button>
          ) : null}
          {pendingApproval ? (
            <Button asChild size="sm" variant="secondary"><Link href={`/approvals/${pendingApproval.id}`}><Gavel />View pending approval</Link></Button>
          ) : null}
          {opp.stage === "approved" && !venture && can(ctx.role, "venture.write") ? (
            <Button asChild size="sm"><Link href={`/ventures/new?opportunityId=${id}`}><Rocket />Create venture</Link></Button>
          ) : null}
          {venture ? (
            <Button asChild size="sm" variant="secondary"><Link href={`/ventures/${venture.id}`}><Rocket />{venture.name}</Link></Button>
          ) : null}
        </div>
      </div>

      <TabNav
        active={tab}
        tabs={[
          { key: "overview", label: "Overview", href: href("overview") },
          { key: "intelligence", label: "Intelligence", href: href("intelligence") },
          { key: "evidence", label: "Evidence", href: href("evidence"), count: evidence.length },
          { key: "assumptions", label: "Assumptions", href: href("assumptions"), count: assumptions.length },
          { key: "competitors", label: "Competitors", href: href("competitors"), count: competitors.length },
          { key: "scoring", label: "Scoring", href: href("scoring"), count: sheet.summary.scoredCount },
          { key: "research", label: "Research docs", href: href("research"), count: docs.length },
          { key: "notes", label: "Notes", href: href("notes"), count: notes.length },
          { key: "activity", label: "Activity", href: href("activity") },
        ]}
      />

      {tab === "overview" ? <OverviewTab opp={opp} evidence={evidence} assumptions={assumptions} sheet={sheet} approvals={approvals} venture={venture} /> : null}

      {tab === "intelligence" ? <IntelligenceTab ctx={ctx} id={id} archived={archived} /> : null}

      {tab === "evidence" ? (
        <Card>
          <CardHeader title="Evidence" description="Each item is labelled as a verified fact, unverified claim, assumption or hypothesis. Only verified facts carry a source and a named verifier."
            action={canWrite ? <Button asChild size="sm"><Link href={`/evidence/new?opportunityId=${id}`}><Plus />Add evidence</Link></Button> : null} />
          {evidence.length === 0 ? (
            <CardBody><EmptyState title="No evidence recorded" description="Add customer complaints, reviews, reports or other sources. Nothing is generated automatically." /></CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {evidence.map((e) => (
                <li key={e.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <EvidenceStatusBadge value={e.evidenceStatus} />
                    <Badge tone="slate">{optionLabel(EVIDENCE_CATEGORIES, e.category)}</Badge>
                    <ConfidenceBadge value={e.confidence} />
                    <span className="ml-auto text-xs text-ink-subtle">Collected {formatDate(e.collectedAt)}</span>
                  </div>
                  <div className="mt-2 flex items-start justify-between gap-3">
                    <p className="font-medium text-ink">{e.title}</p>
                    {canWrite ? <Link href={`/evidence/${e.id}/edit`} className="shrink-0 text-xs text-ink-subtle hover:text-ink">Edit</Link> : null}
                  </div>
                  {e.painPoint ? <p className="mt-1 text-sm text-ink-muted"><span className="text-ink-subtle">Pain point:</span> {e.painPoint}</p> : null}
                  {e.description ? <p className="mt-1 text-sm text-ink-muted">{truncate(e.description, 280)}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-subtle">
                    {e.sourceName ? <span>Source: {e.sourceName}</span> : <span>No source name</span>}
                    {e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-blue hover:underline">Open source <ExternalLink className="size-3" /></a> : null}
                    {e.verifiedByName ? <span>Verified by {e.verifiedByName} · {formatDate(e.verifiedAt)}</span> : null}
                    {e.linkedScoreCount ? <span>Supports {e.linkedScoreCount} score{e.linkedScoreCount === 1 ? "" : "s"}</span> : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {tab === "assumptions" ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
          <Card>
            <CardHeader title="Assumptions & hypotheses" description="What must be true for this opportunity to work — tracked separately from evidence until tested." />
            {assumptions.length === 0 ? (
              <CardBody><EmptyState title="Nothing recorded yet" description="Write down the beliefs this opportunity depends on, then track how each is tested." /></CardBody>
            ) : (
              <ul className="space-y-2 p-4">
                {assumptions.map((a) => {
                  const body = (
                    <div className="rounded-lg border border-line bg-surface-2/30 p-3 pr-14">
                      <div className="flex flex-wrap items-center gap-2">
                        <AssumptionStatusBadge value={a.status} />
                        <Badge tone="violet">{optionLabel(ASSUMPTION_KINDS, a.kind)}</Badge>
                        <Badge tone="slate">{optionLabel(ASSUMPTION_TOPICS, a.topic)}</Badge>
                      </div>
                      <p className="mt-2 text-sm text-ink">{a.statement}</p>
                      {a.validationMethod ? <p className="mt-1 text-xs text-ink-muted"><span className="text-ink-subtle">Test:</span> {a.validationMethod}</p> : null}
                      {a.resultNotes ? <p className="mt-1 text-xs text-ink-muted"><span className="text-ink-subtle">Result:</span> {a.resultNotes}</p> : null}
                    </div>
                  );
                  return (
                    <li key={a.id} className="relative">
                      {canWrite ? (
                        <>
                          <EditableAssumption action={saveAssumptionAction.bind(null, id, a.id)} initial={a}>{body}</EditableAssumption>
                          <ActionForm action={deleteAssumptionAction.bind(null, id, a.id)} confirmMessage="Delete this assumption?" className="absolute bottom-3 right-3">
                            <button type="submit" className="rounded p-1 text-ink-subtle hover:bg-surface-2 hover:text-danger" aria-label="Delete assumption"><Trash2 className="size-3.5" /></button>
                          </ActionForm>
                        </>
                      ) : body}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          {canWrite ? (
            <Card className="h-fit">
              <CardHeader title="Record an assumption" />
              <CardBody><AssumptionForm action={saveAssumptionAction.bind(null, id, null)} compact /></CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "competitors" ? (
        <div className="space-y-5">
          {competitors.length === 0 ? (
            <Card><CardBody><EmptyState title="No competitors recorded" description="Document direct, indirect and substitute solutions, with pricing where known." /></CardBody></Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {competitors.map((c) => (
                <Card key={c.id}>
                  <CardBody>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-ink">{c.name}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <Badge tone="slate">{optionLabel(COMPETITOR_TYPES, c.competitorType)}</Badge>
                          {c.website ? <a href={c.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs text-blue hover:underline">Website <ExternalLink className="size-3" /></a> : null}
                        </div>
                      </div>
                      {canWrite ? (
                        <ActionForm action={deleteCompetitorAction.bind(null, id, c.id)} confirmMessage={`Remove ${c.name}?`}>
                          <button type="submit" className="rounded p-1 text-ink-subtle hover:bg-surface-2 hover:text-danger" aria-label={`Remove ${c.name}`}><Trash2 className="size-3.5" /></button>
                        </ActionForm>
                      ) : null}
                    </div>
                    {c.description ? <p className="mt-3 text-sm text-ink-muted">{c.description}</p> : null}
                    <dl className="mt-3 grid gap-2 text-xs">
                      {c.pricingNotes ? <div><dt className="text-ink-subtle">Pricing</dt><dd className="text-ink-muted">{c.pricingNotes}</dd></div> : null}
                      {c.strengths ? <div><dt className="text-ink-subtle">Strengths</dt><dd className="text-ink-muted">{c.strengths}</dd></div> : null}
                      {c.weaknesses ? <div><dt className="text-ink-subtle">Weaknesses / gaps</dt><dd className="text-ink-muted">{c.weaknesses}</dd></div> : null}
                    </dl>
                  </CardBody>
                </Card>
              ))}
            </div>
          )}
          {canWrite ? (
            <Card>
              <CardHeader title="Add competitor" />
              <CardBody><CompetitorForm action={addCompetitorAction.bind(null, id)} /></CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === "scoring" ? <ScoringTab id={id} sheet={sheet} canScore={can(ctx.role, "score.write") && !archived} /> : null}

      {tab === "research" ? (
        <Card>
          <CardHeader title="Research documents" description="Structured write-ups linked to this opportunity."
            action={canWrite ? <Button asChild size="sm"><Link href={`/research/new?opportunityId=${id}`}><FilePlus2 />New document</Link></Button> : null} />
          {docs.length === 0 ? (
            <CardBody><EmptyState title="No research documents" description="Problem analyses, market sizing notes and interview syntheses appear here." /></CardBody>
          ) : (
            <ul className="divide-y divide-line">
              {docs.map((d) => (
                <li key={d.id}>
                  <Link href={`/research/${d.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-surface-2/40">
                    <span className="font-medium text-ink">{d.title}</span>
                    <Badge tone="slate">{optionLabel(RESEARCH_DOC_TYPES, d.docType)}</Badge>
                    <DocStatusBadge value={d.status} />
                    <span className="ml-auto text-xs text-ink-subtle">Updated {timeAgo(d.updatedAt)}{d.authorName ? ` · ${d.authorName}` : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      {tab === "notes" ? (
        <Card>
          <CardHeader title="Notes" description="Working notes for the team. Notes are not evidence." />
          <CardBody className="space-y-4">
            {canWrite ? <NoteForm action={addNoteAction.bind(null, id)} /> : null}
            {notes.length === 0 ? (
              <p className="text-sm text-ink-subtle">No notes yet.</p>
            ) : (
              <ul className="space-y-3">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-lg border border-line bg-surface-2/30 p-3">
                    <p className="whitespace-pre-wrap text-sm text-ink">{n.body}</p>
                    <p className="mt-2 text-xs text-ink-subtle">{n.authorName ?? "Unknown"} · {formatDateTime(n.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      ) : null}

      {tab === "activity" ? <ActivityTab ctx={ctx} id={id} /> : null}
    </div>
  );
}

type Opp = Awaited<ReturnType<typeof getOpportunity>>;
type Sheet = Awaited<ReturnType<typeof getScoreSheet>>;

function OverviewTab({ opp, evidence, assumptions, sheet, approvals, venture }: {
  opp: Opp;
  evidence: Awaited<ReturnType<typeof listEvidence>>;
  assumptions: Awaited<ReturnType<typeof listAssumptions>>;
  sheet: Sheet;
  approvals: Awaited<ReturnType<typeof listApprovals>>;
  venture: Awaited<ReturnType<typeof listVentures>>[number] | null;
}) {
  const byStatus = (s: string) => evidence.filter((e) => e.evidenceStatus === s).length;
  const validated = assumptions.filter((a) => a.status === "validated").length;
  const invalidated = assumptions.filter((a) => a.status === "invalidated").length;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
      <div className="space-y-5">
        <Card>
          <CardHeader title="Thesis" />
          <CardBody className="grid gap-5 sm:grid-cols-2">
            <KeyValue label="Problem statement" className="sm:col-span-2"><TextBlock text={opp.problemStatement} /></KeyValue>
            <KeyValue label="Target customer"><TextBlock text={opp.targetCustomer} /></KeyValue>
            <KeyValue label="Customer segments"><TextBlock text={opp.customerSegments} /></KeyValue>
            <KeyValue label="Pain points" className="sm:col-span-2"><TextBlock text={opp.painPoints} /></KeyValue>
            <KeyValue label="Proposed solution" className="sm:col-span-2"><TextBlock text={opp.proposedSolution} /></KeyValue>
            <KeyValue label="Monetization model"><TextBlock text={opp.monetizationModel} /></KeyValue>
            <KeyValue label="Estimated TAM (assumption)">{opp.estimatedTamUsd != null ? formatUsd(opp.estimatedTamUsd, { compact: true }) : <span className="text-ink-subtle">Not estimated</span>}</KeyValue>
            <KeyValue label="Market size assumptions" className="sm:col-span-2"><TextBlock text={opp.marketSizeAssumptions} /></KeyValue>
            <KeyValue label="Research notes" className="sm:col-span-2"><TextBlock text={opp.researchNotes} /></KeyValue>
          </CardBody>
        </Card>
      </div>
      <div className="space-y-5">
        <Card>
          <CardHeader title="Validation status" description="What is known vs. assumed." />
          <CardBody className="space-y-4 text-sm">
            <div>
              <div className="mb-1 flex justify-between text-xs text-ink-subtle"><span>Evidence</span><span className="tabular">{evidence.length}</span></div>
              <div className="grid grid-cols-2 gap-2">
                {EVIDENCE_STATUSES.map((s) => (
                  <div key={s.value} className="flex items-center justify-between rounded-md border border-line px-2 py-1.5">
                    <EvidenceStatusBadge value={s.value} />
                    <span className="tabular text-ink">{byStatus(s.value)}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex justify-between text-xs"><span className="text-ink-subtle">Assumptions validated / invalidated</span><span className="tabular text-ink">{validated} / {invalidated} of {assumptions.length}</span></div>
            <div>
              <div className="mb-1 flex justify-between text-xs"><span className="text-ink-subtle">Scoring completeness</span><span className="tabular text-ink">{formatPct(sheet.summary.completeness)}</span></div>
              <Progress value={sheet.summary.completeness * 100} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-xs"><span className="text-ink-subtle">Scores backed by verified evidence</span><span className="tabular text-ink">{formatPct(sheet.summary.verifiedCoverage)}</span></div>
              <Progress value={sheet.summary.verifiedCoverage * 100} tone="gold" />
            </div>
            <p className="text-xs text-ink-subtle">{scoreCaveat(sheet.summary)}</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Decisions" />
          <CardBody className="space-y-3 text-sm">
            {approvals.length === 0 ? <p className="text-ink-subtle">No approval requests yet.</p> : approvals.map((a) => (
              <Link key={a.id} href={`/approvals/${a.id}`} className="flex items-center justify-between gap-2 rounded-md border border-line px-3 py-2 hover:bg-surface-2/40">
                <span className="truncate text-ink">{a.title}</span>
                <ApprovalStatusBadge value={a.status} />
              </Link>
            ))}
            {venture ? (
              <Link href={`/ventures/${venture.id}`} className="flex items-center justify-between gap-2 rounded-md border border-gold/30 px-3 py-2 hover:bg-surface-2/40">
                <span className="truncate text-ink">Venture: {venture.name}</span>
                <VentureStatusBadge value={venture.status} />
              </Link>
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-2 text-xs text-ink-subtle">
            <div className="flex justify-between"><span>Source</span><span className="text-ink-muted">{opp.source.replace(/_/g, " ")}</span></div>
            <div className="flex justify-between"><span>Discovered</span><span className="text-ink-muted">{formatDate(opp.discoveredAt)}</span></div>
            <div className="flex justify-between"><span>Created by</span><span className="text-ink-muted">{opp.createdByName ?? "—"}</span></div>
            <div className="flex justify-between"><span>Last updated</span><span className="text-ink-muted">{timeAgo(opp.updatedAt)}</span></div>
            {opp.tags.length ? <div className="flex flex-wrap gap-1 pt-1">{opp.tags.map((t) => <Badge key={t} tone="slate">#{t}</Badge>)}</div> : null}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function ScoringTab({ id, sheet, canScore }: { id: string; sheet: Sheet; canScore: boolean }) {
  const { summary } = sheet;
  const scoreByDim = new Map(sheet.scores.map((s) => [s.dimensionId, s]));
  const active = sheet.dimensions.filter((d) => d.isActive);
  return (
    <div className="space-y-5">
      <Callout tone={summary.readiness === "complete" ? "info" : "warning"} title="Scores are structured judgement, not validation">
        {scoreCaveat(summary)}
      </Callout>
      <div className="grid gap-4 sm:grid-cols-4">
        <Card><CardBody><p className="text-xs text-ink-subtle">Weighted score</p><ScorePill className="mt-1" score={summary.weightedScore} scored={summary.scoredCount} total={summary.activeCount} /></CardBody></Card>
        <Card><CardBody><p className="text-xs text-ink-subtle">Unweighted score</p><ScorePill className="mt-1" score={summary.unweightedScore} /></CardBody></Card>
        <Card><CardBody><p className="text-xs text-ink-subtle">Completeness</p><p className="mt-1 text-sm font-semibold tabular text-ink">{summary.scoredCount}/{summary.activeCount}</p></CardBody></Card>
        <Card><CardBody><p className="text-xs text-ink-subtle">Verified coverage</p><p className="mt-1 text-sm font-semibold tabular text-ink">{formatPct(summary.verifiedCoverage)}</p></CardBody></Card>
      </div>
      <Card>
        <CardHeader title="Dimension scores" action={canScore ? <Button asChild size="sm"><Link href={`/opportunities/${id}/score`}><Scale />{summary.scoredCount ? "Update scores" : "Score opportunity"}</Link></Button> : null} />
        <ul className="divide-y divide-line">
          {active.map((d) => {
            const s = scoreByDim.get(d.id);
            const gap = summary.gaps.find((g) => g.dimensionId === d.id);
            return (
              <li key={d.id} className="grid gap-2 px-5 py-3 sm:grid-cols-[220px_90px_1fr]">
                <div>
                  <p className="text-sm text-ink">{d.name}</p>
                  <p className="text-[11px] text-ink-subtle tabular">weight ×{d.weight}</p>
                </div>
                <div>{s ? <ScorePill score={s.score} /> : <span className="text-xs text-ink-subtle">—</span>}</div>
                <div className="text-xs">
                  {s?.rationale ? <p className="text-ink-muted">{s.rationale}</p> : null}
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {s ? <ConfidenceBadge value={s.confidence} /> : null}
                    {s ? <Badge tone="slate">{s.evidenceIds.length} evidence · {s.verifiedEvidenceCount} verified</Badge> : null}
                    {gap?.reasons.filter((r) => r !== "unscored").map((r) => <Badge key={r} tone="amber">{GAP_REASON_LABELS[r]}</Badge>)}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

async function ActivityTab({ ctx, id }: { ctx: Awaited<ReturnType<typeof requireAuth>>; id: string }) {
  const { rows } = await listAuditLogs(ctx, { entityId: id, pageSize: 100 });
  return (
    <Card>
      <CardHeader title="Activity" description="Append-only audit trail for this opportunity."
        action={<Link href={`/audit?entityId=${id}`} className="text-xs text-ink-subtle hover:text-ink">Open in audit log</Link>} />
      {rows.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No activity recorded.</p></CardBody> : (
        <ol className="divide-y divide-line">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3 text-sm">
              <span className="font-mono text-[11px] text-ink-subtle">{r.action}</span>
              <span className="text-ink">{r.summary}</span>
              <span className="ml-auto text-xs text-ink-subtle">{r.actorName ?? r.actorType} · {formatDateTime(r.createdAt)}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
