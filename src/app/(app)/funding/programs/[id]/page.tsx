import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Trash2 } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listFundingAssessments, listFundingPrograms, listLegalEntities } from "@/lib/services/funding";
import { listVentures } from "@/lib/services/ventures";
import { ELIGIBILITY_STATUSES, FUNDING_APPLICATION_STATUSES, FUNDING_PROGRAM_TYPES, FUNDING_SOURCE_STATUSES, optionLabel, optionTone } from "@/lib/domain/constants";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader, TextBlock } from "@/components/ui/misc";
import { ActionForm } from "@/components/forms/action-form";
import { AssessmentForm, ProgramForm, RequestApprovalForm } from "../../funding-forms";
import { deleteProgramAction, requestApplicationApprovalAction, saveAssessmentAction, updateProgramAction } from "../../actions";
import { amountLabel } from "../../format";

export const metadata = { title: "Funding program" };

export default async function FundingProgramPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  const programs = await listFundingPrograms(ctx);
  const p = programs.find((x) => x.id === id);
  if (!p) notFound();
  const [assessments, ventures, entities] = await Promise.all([listFundingAssessments(ctx, { programId: id }), listVentures(ctx), listLegalEntities(ctx)]);
  const canWrite = can(ctx.role, "funding.write");
  const canRequest = can(ctx.role, "approval.request");
  const ventureOpts = ventures.map((v) => ({ id: v.id, name: v.name }));
  const entityOpts = entities.map((e) => ({ id: e.id, name: e.name, verified: !!e.detailsVerifiedAt }));
  const rows: [string, string | null][] = [
    ["Eligibility rules", p.eligibilityRules], ["Company structure", p.entityRequirements], ["Ownership & control", p.ownershipRequirements],
    ["Geography", p.geographicRestrictions], ["Permitted use of funds", p.permittedUseOfFunds], ["Matching", p.matchingRequirements],
    ["Reporting", p.reportingRequirements], ["Notes", p.notes],
  ];

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/funding?tab=programs" className="hover:text-ink">Funding Intelligence</Link> / {p.name}</div>
      <PageHeader eyebrow={optionLabel(FUNDING_PROGRAM_TYPES, p.programType)} title={p.name} description={p.sponsor ?? undefined}
        actions={can(ctx.role, "funding.delete") ? (
          <ActionForm action={deleteProgramAction.bind(null, id)} confirmMessage="Remove this program and its assessments?">
            <button type="submit" className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-ink-subtle hover:text-danger"><Trash2 className="size-3.5" />Remove</button>
          </ActionForm>
        ) : null} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge tone={optionTone(FUNDING_SOURCE_STATUSES, p.sourceStatus)} dot>{optionLabel(FUNDING_SOURCE_STATUSES, p.sourceStatus)}</Badge>
        {p.takesEquity ? <Badge tone="red">Takes equity</Badge> : <Badge tone="slate">Non-dilutive (as recorded)</Badge>}
        {p.officialUrl ? <a href={p.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-blue hover:underline">Official page <ExternalLink className="size-3" /></a> : null}
        {p.sourceVerifiedAt ? <span className="text-xs text-ink-subtle">Last verified {formatDateTime(p.sourceVerifiedAt)}{p.sourceVerifiedByName ? ` by ${p.sourceVerifiedByName}` : ""}{p.sourceNote ? ` — ${p.sourceNote}` : ""}</span> : null}
      </div>
      {p.sourceStatus !== "verified" ? (
        <Callout tone="warning" title="Not verified against the official source" className="mb-5">Treat every detail below as unconfirmed. Do not rely on availability, amounts or deadlines until someone checks the sponsor&apos;s page.</Callout>
      ) : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_460px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Program terms (as stated by the sponsor)" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <KeyValue label="Amount / benefit">{amountLabel(p)}{p.benefitDescription ? <TextBlock text={p.benefitDescription} /> : null}</KeyValue>
              <KeyValue label="Deadline">{p.deadline ? formatDate(p.deadline) : "—"}{p.deadlineNote ? <p className="text-xs text-ink-subtle">{p.deadlineNote}</p> : null}</KeyValue>
              {rows.map(([label, text]) => <KeyValue key={label} label={label} className="sm:col-span-2"><TextBlock text={text} /></KeyValue>)}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Assessments" description="One per venture / actual applicant entity." />
            <CardBody className="space-y-4">
              {assessments.length === 0 ? <p className="text-sm text-ink-subtle">Not assessed yet.</p> : assessments.map((a) => (
                <div key={a.id} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm text-ink">{a.legalEntityName ?? "Applicant not decided"}{a.ventureName ? ` · ${a.ventureName}` : ""}</span>
                    <Badge tone={optionTone(ELIGIBILITY_STATUSES, a.eligibilityStatus)} dot>{optionLabel(ELIGIBILITY_STATUSES, a.eligibilityStatus)}</Badge>
                    <Badge tone={optionTone(FUNDING_APPLICATION_STATUSES, a.applicationStatus)}>{optionLabel(FUNDING_APPLICATION_STATUSES, a.applicationStatus)}</Badge>
                    {a.approvalId ? <Link href={`/approvals/${a.approvalId}`} className="text-xs text-blue hover:underline">Approval: {a.approvalStatus}</Link> : null}
                  </div>
                  {a.eligibilityVerifiedAt ? <p className="mt-1 text-[11px] text-ink-subtle">Eligibility verified {formatDateTime(a.eligibilityVerifiedAt)}{a.eligibilityVerifiedByName ? ` by ${a.eligibilityVerifiedByName}` : ""}: {a.eligibilityBasis}</p> : null}
                  {a.eligibilityRationale ? <p className="mt-2 whitespace-pre-wrap text-xs text-ink-muted">{a.eligibilityRationale}</p> : null}
                  {a.openQuestions ? <p className="mt-1 whitespace-pre-wrap text-xs text-warning">Open: {a.openQuestions}</p> : null}
                  {canWrite ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-xs text-blue">Edit assessment</summary>
                      <div className="pt-3">
                        <AssessmentForm action={saveAssessmentAction.bind(null, a.id)} programId={id} initial={a as unknown as Record<string, unknown>} ventures={ventureOpts} entities={entityOpts} submitLabel="Save assessment" />
                      </div>
                    </details>
                  ) : null}
                  {canRequest && a.eligibilityStatus !== "ineligible" && !(a.approvalStatus && ["pending", "approved"].includes(a.approvalStatus)) ? (
                    <div className="mt-3 border-t border-line pt-3"><RequestApprovalForm action={requestApplicationApprovalAction.bind(null, a.id)} /></div>
                  ) : null}
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-5">
          {canWrite ? (
            <Card className="h-fit">
              <CardHeader title="New assessment" />
              <CardBody><AssessmentForm action={saveAssessmentAction.bind(null, null)} programId={id} ventures={ventureOpts} entities={entityOpts} submitLabel="Add assessment" /></CardBody>
            </Card>
          ) : null}
          {canWrite ? (
            <Card className="h-fit">
              <CardHeader title="Edit program" description="Changing terms of a verified program without re-verifying marks it as needing a re-check." />
              <CardBody><ProgramForm action={updateProgramAction.bind(null, id)} initial={p as unknown as Record<string, unknown>} submitLabel="Save program" /></CardBody>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
