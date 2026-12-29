import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getSelectionRun } from "@/lib/services/validation";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, KeyValue, PageHeader, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { FieldsForm } from "../forms";
import { decideSelectionAction } from "../actions";
import { VALIDATION_TABS } from "../shared";

export const metadata = { title: "Pilot recommendation" };
export const dynamic = "force-dynamic";

const List = ({ xs }: { xs: string[] }) => (xs.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{xs.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-sm text-ink-subtle">None.</p>);

export default async function PilotPage() {
  const ctx = await requireAuth();
  const run = await getSelectionRun(ctx);
  const r = run?.result.recommendation ?? null;
  const admin = can(ctx.role, "approval.decide");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Validation Workspace" title="Pilot recommendation"
        description="At most one candidate, and only when every evidence gate is met. Accepting selects it for a pilot; creating a venture, contacting anyone, spending or signing each needs its own approval." />
      <TabNav active="pilot" tabs={VALIDATION_TABS} />

      {!run ? <EmptyState title="No comparison yet" description={<>Run one on the <Link className="text-gold" href="/validation/compare">comparison page</Link>.</>} /> : !r ? (
        <Callout tone="warning" title="None ready — no pilot is recommended">
          <span data-testid="none-ready">{run.result.noneReadyReason}</span>
          <ul className="mt-2 list-disc pl-5 text-sm">{run.result.nextSteps.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </Callout>
      ) : (
        <>
          <Card data-testid="pilot-recommendation">
            <CardHeader title={<Link href={`/validation/${r.candidateId}`} className="hover:text-gold">{r.title}</Link>} description={r.thesis}
              action={<Badge tone={run.status === "accepted" ? "green" : run.status === "proposed" ? "gold" : "neutral"}>{run.status}</Badge>} />
            <CardBody className="grid gap-4 md:grid-cols-2">
              <KeyValue label="Target customer">{r.targetCustomer}</KeyValue>
              <KeyValue label="Problem">{r.problem}</KeyValue>
              <KeyValue label="Commercial opportunity">{r.commercialOpportunity}</KeyValue>
              <KeyValue label="Positioning">{r.positioning}</KeyValue>
              <KeyValue label="Business model">{r.businessModel}</KeyValue>
              <KeyValue label="Proposed">{formatDateTime(run.createdAt)}{run.createdBy ? ` by ${run.createdBy}` : ""}{run.decidedBy ? ` · decided by ${run.decidedBy}` : ""}</KeyValue>
            </CardBody>
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card><CardHeader title="Market evidence" /><CardBody><List xs={r.marketEvidence} /></CardBody></Card>
            <Card><CardHeader title="MVP scope" /><CardBody><List xs={r.mvpScope} /></CardBody></Card>
            <Card><CardHeader title="Go-to-market" /><CardBody><List xs={r.goToMarket} /></CardBody></Card>
            <Card>
              <CardHeader title="Operating costs (estimates)" />
              <CardBody>
                <Table><THead><TR><TH>Item</TH><TH>USD / month</TH><TH>Basis</TH></TR></THead>
                  <TBody>{r.operatingCosts.map((c) => <TR key={c.item}><TD>{c.item}</TD><TD>{c.monthlyUsd}</TD><TD className="text-xs text-ink-subtle">{c.basis}</TD></TR>)}</TBody></Table>
              </CardBody>
            </Card>
            <Card><CardHeader title="Assumptions" /><CardBody><List xs={r.assumptions} /></CardBody></Card>
            <Card><CardHeader title="Risks" /><CardBody><List xs={r.risks} /></CardBody></Card>
            <Card>
              <CardHeader title="Milestones" />
              <CardBody><ul className="space-y-1 text-sm">{r.milestones.map((m) => <li key={m.label}><span className="font-medium">Week {m.byWeek}:</span> {m.label} <span className="text-xs text-ink-subtle">— {m.measure}</span></li>)}</ul></CardBody>
            </Card>
            <Card><CardHeader title="Needs approval before it happens" /><CardBody><List xs={r.requiresApproval} /></CardBody></Card>
            <Card><CardHeader title="Reasons to proceed" /><CardBody><List xs={r.reasonsToProceed} /></CardBody></Card>
            <Card><CardHeader title="Reasons to reject" /><CardBody><List xs={r.reasonsToReject} /></CardBody></Card>
          </div>
          {admin && run.status === "proposed" ? (
            <Card>
              <CardHeader title="Decide" description="Accept selects this candidate for a pilot. Nothing is contacted, spent, signed or created." />
              <CardBody>
                <FieldsForm action={decideSelectionAction.bind(null, run.id)} testId="selection-decision" submit="Record decision" pendingLabel="Recording…" fields={[
                  { name: "decision", label: "Decision", type: "select", required: true, options: [{ value: "accept", label: "Accept — select for pilot" }, { value: "decline", label: "Decline" }] },
                  { name: "comment", label: "Reason", type: "textarea", required: true, rows: 2 },
                ]} />
              </CardBody>
            </Card>
          ) : run.decisionComment ? <Callout tone="info" title={`Decision: ${run.status}`}>{run.decisionComment}</Callout> : null}
        </>
      )}
    </div>
  );
}
