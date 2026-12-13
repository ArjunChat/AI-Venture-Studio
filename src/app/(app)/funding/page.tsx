import Link from "next/link";
import { Landmark } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listFundingAssessments, listFundingPrograms, listLegalEntities, summarizeAssessments } from "@/lib/services/funding";
import { amountLabel } from "./format";
import {
  ELIGIBILITY_STATUSES, FUNDING_APPLICATION_STATUSES, FUNDING_PROGRAM_TYPES, FUNDING_SOURCE_STATUSES, LEGAL_ENTITY_STATUSES, LEGAL_ENTITY_TYPES,
  optionLabel, optionTone,
} from "@/lib/domain/constants";
import { formatDate } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { EntityForm, ProgramForm } from "./funding-forms";
import { createProgramAction, saveEntityAction } from "./actions";

export const metadata = { title: "Funding Intelligence" };

export default async function FundingPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const tab = sp.tab === "programs" || sp.tab === "entities" ? sp.tab : "assessments";
  const ctx = await requireAuth();
  const [programs, assessments, entities] = await Promise.all([listFundingPrograms(ctx), listFundingAssessments(ctx), listLegalEntities(ctx)]);
  const sum = summarizeAssessments(assessments);
  const canWrite = can(ctx.role, "funding.write");
  const canEntity = can(ctx.role, "entity.manage");

  return (
    <div>
      <PageHeader eyebrow="Capital" title="Funding Intelligence"
        description="Non-dilutive funding research: programs as stated by their official sources, and an honest eligibility assessment for the entity that would actually apply." />
      <Callout tone="info" title="VentureOS never submits applications or makes legal representations." className="mb-5">
        Eligibility is never assumed from a future company structure. “Verified eligible” requires a verified official source, a verified applicant
        entity and a recorded basis; anything uncertain is marked as requiring professional or sponsor confirmation.
      </Callout>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Programs tracked" value={programs.length} hint={`${programs.filter((p) => p.sourceStatus === "verified").length} with verified sources`} icon={<Landmark />} />
        <StatCard label="Active pursuits" value={sum.active} tone="blue" />
        <StatCard label="Verified eligible" value={sum.verifiedEligible} tone="violet" />
        <StatCard label="Need confirmation" value={sum.needsConfirmation} hint={`${sum.potentiallyEligible} potentially eligible`} tone="warning" />
      </div>
      <TabNav active={tab} tabs={[
        { key: "assessments", label: "Assessments", href: "/funding", count: assessments.length },
        { key: "programs", label: "Programs", href: "/funding?tab=programs", count: programs.length },
        { key: "entities", label: "Applicant entities", href: "/funding?tab=entities", count: entities.length },
      ]} />

      {tab === "assessments" ? (
        assessments.length === 0 ? (
          <Card><EmptyState icon={<Landmark />} title="No assessments yet" description="Add a program, then assess it for a venture and its actual applicant entity." /></Card>
        ) : (
          <Card className="overflow-hidden">
            <Table>
              <THead><TR><TH>Program</TH><TH>Applicant / venture</TH><TH>Eligibility</TH><TH>Status</TH><TH className="hidden md:table-cell">Next</TH></TR></THead>
              <TBody>
                {assessments.map((a) => (
                  <TR key={a.id}>
                    <TD>
                      <Link href={`/funding/programs/${a.programId}`} className="text-ink hover:underline">{a.programName}</Link>
                      <p className="text-[11px] text-ink-subtle">{a.programDeadline ? `Deadline ${formatDate(a.programDeadline)}` : "No deadline recorded"} · {a.priority} priority</p>
                    </TD>
                    <TD className="text-xs">{a.legalEntityName ?? <span className="text-ink-subtle">Applicant not decided</span>}{a.ventureName ? <p className="text-ink-subtle">{a.ventureName}</p> : null}</TD>
                    <TD><Badge tone={optionTone(ELIGIBILITY_STATUSES, a.eligibilityStatus)} dot>{optionLabel(ELIGIBILITY_STATUSES, a.eligibilityStatus)}</Badge></TD>
                    <TD><Badge tone={optionTone(FUNDING_APPLICATION_STATUSES, a.applicationStatus)}>{optionLabel(FUNDING_APPLICATION_STATUSES, a.applicationStatus)}</Badge></TD>
                    <TD className="hidden text-xs text-ink-muted md:table-cell">{a.nextAction ?? "—"}{a.nextActionDue ? ` · ${formatDate(a.nextActionDue)}` : ""}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
        )
      ) : null}

      {tab === "programs" ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_460px]">
          <Card className="overflow-hidden">
            <CardHeader title="Programs" description="Only what the official source states. Unverified entries are research leads, not available funding." />
            {programs.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No programs recorded. None are pre-loaded: add each from its official source.</p></CardBody> : (
              <Table>
                <THead><TR><TH>Program</TH><TH>Amount</TH><TH className="hidden md:table-cell">Deadline</TH><TH>Source</TH></TR></THead>
                <TBody>
                  {programs.map((p) => (
                    <TR key={p.id}>
                      <TD>
                        <Link href={`/funding/programs/${p.id}`} className="text-ink hover:underline">{p.name}</Link>
                        <p className="text-[11px] text-ink-subtle">{optionLabel(FUNDING_PROGRAM_TYPES, p.programType)}{p.sponsor ? ` · ${p.sponsor}` : ""}{p.takesEquity ? " · takes equity" : ""}</p>
                      </TD>
                      <TD className="tabular text-xs">{amountLabel(p)}</TD>
                      <TD className="hidden text-xs md:table-cell">{p.deadline ? formatDate(p.deadline) : p.deadlineNote ?? "—"}</TD>
                      <TD><Badge tone={optionTone(FUNDING_SOURCE_STATUSES, p.sourceStatus)} dot>{optionLabel(FUNDING_SOURCE_STATUSES, p.sourceStatus)}</Badge></TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </Card>
          {canWrite ? <Card className="h-fit"><CardHeader title="Add a program" /><CardBody><ProgramForm action={createProgramAction} submitLabel="Add program" /></CardBody></Card> : null}
        </div>
      ) : null}

      {tab === "entities" ? (
        <div className="grid gap-5 lg:grid-cols-[1fr_460px]">
          <div className="space-y-3">
            {entities.length === 0 ? (
              <Card><EmptyState icon={<Landmark />} title="No applicant entities" description="Record who would actually apply — for now that may be an unincorporated founder. No legal entity is created." /></Card>
            ) : entities.map((e) => (
              <Card key={e.id}>
                <CardBody className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-ink">{e.name}</span>
                    <Badge tone="slate">{optionLabel(LEGAL_ENTITY_TYPES, e.entityType)}</Badge>
                    <Badge tone={optionTone(LEGAL_ENTITY_STATUSES, e.status)}>{optionLabel(LEGAL_ENTITY_STATUSES, e.status)}</Badge>
                    <Badge tone={e.detailsVerifiedAt ? "green" : "amber"} dot>{e.detailsVerifiedAt ? `Verified ${formatDate(e.detailsVerifiedAt)}${e.detailsVerifiedByName ? ` by ${e.detailsVerifiedByName}` : ""}` : "Details unverified"}</Badge>
                    <span className="ml-auto text-xs text-ink-subtle">{e.ventureCount} venture{e.ventureCount === 1 ? "" : "s"}</span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {[e.jurisdictionRegion, e.jurisdictionCountry].filter(Boolean).join(", ") || "Jurisdiction not recorded"}
                    {e.usOwnershipPct != null ? ` · ${e.usOwnershipPct}% US-owned` : ""}{e.employeeCount != null ? ` · ${e.employeeCount} employees` : ""}
                    {e.isForProfit == null ? "" : e.isForProfit ? " · for-profit" : " · not-for-profit"}
                  </p>
                  {canEntity ? (
                    <details className="pt-1">
                      <summary className="cursor-pointer text-xs text-blue">Edit</summary>
                      <div className="pt-3"><EntityForm action={saveEntityAction.bind(null, e.id)} initial={e as unknown as Record<string, unknown>} submitLabel="Save entity" /></div>
                    </details>
                  ) : null}
                </CardBody>
              </Card>
            ))}
          </div>
          {canEntity ? (
            <Card className="h-fit">
              <CardHeader title="Record an applicant entity" description="Facts only. VentureOS does not form, register or represent entities." />
              <CardBody><EntityForm action={saveEntityAction.bind(null, null)} submitLabel="Record entity" /></CardBody>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
