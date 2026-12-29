import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getValidationWorkspace } from "@/lib/services/validation";
import { listDiscoveryCandidates } from "@/lib/services/discovery";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { FieldsForm } from "./forms";
import { startValidationAction } from "./actions";
import { STATUS_LABEL, STATUS_TONE, VALIDATION_TABS, human } from "./shared";

export const metadata = { title: "Validation Workspace" };
export const dynamic = "force-dynamic";

export default async function ValidationPage() {
  const ctx = await requireAuth();
  const w = await getValidationWorkspace(ctx);
  const inValidation = new Set(w.rows.map((r) => r.id));
  const canWrite = can(ctx.role, "research.write");
  const open = canWrite ? (await listDiscoveryCandidates(ctx, null, 200)).filter((c) => ["pending_review", "research_requested", "accepted"].includes(c.status) && !inValidation.has(c.id)) : [];
  const c = w.counts;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Opportunity Intelligence" title="Validation Workspace"
        description="Validate ranked candidates with first-hand evidence, compare them and recommend at most one pilot — or none. Nothing here contacts anyone, publishes, spends or signs." />
      <TabNav active="overview" tabs={VALIDATION_TABS} />

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-7" data-testid="validation-counts">
        <StatCard label="Under validation" value={c.underValidation} />
        <StatCard label="Awaiting evidence" value={c.awaitingEvidence} hint="No first-hand record yet" tone={c.awaitingEvidence ? "warning" : "default"} />
        <StatCard label="Interviews" value={c.interviews} />
        <StatCard label="Experiments running" value={c.experimentsRunning} tone="blue" />
        <StatCard label="Experiments completed" value={c.experimentsCompleted} />
        <StatCard label="Ready for selection" value={c.readyForSelection} tone="gold" />
        <StatCard label="Rejected" value={c.rejected} />
      </div>

      <Callout tone="info" title="What counts as validation">
        Public discussion and published statistics describe a market; they do not validate a candidate. Only interviews you held, commercial evidence you recorded (kept distinct from interest), and completed experiments count as first-hand evidence.
      </Callout>

      <Card>
        <CardHeader title="Candidates in validation" description="Latest decision first. Open one to record evidence, prepare experiments and see its selection score." />
        <CardBody>
          {w.rows.length ? (
            <Table data-testid="validation-table">
              <THead><TR><TH>Candidate</TH><TH>Status</TH><TH>Interviews</TH><TH>Strongest payment evidence</TH><TH>Experiments</TH><TH>Updated</TH></TR></THead>
              <TBody>
                {w.rows.map((r) => (
                  <TR key={r.id}>
                    <TD><Link className="font-medium text-ink hover:text-gold" href={`/validation/${r.id}`}>{r.title}</Link>{r.industry ? <div className="text-xs text-ink-subtle">{r.industry}</div> : null}</TD>
                    <TD><Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge></TD>
                    <TD>{r.interviews} <span className="text-xs text-ink-subtle">({r.accounts} accounts)</span></TD>
                    <TD>{r.commercialTop ? human(r.commercialTop) : <span className="text-ink-subtle">None recorded</span>}</TD>
                    <TD>{r.experimentsRunning} running · {r.experimentsCompleted} done</TD>
                    <TD className="text-xs text-ink-subtle">{formatDateTime(r.updatedAt)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <EmptyState title="Nothing in validation yet" description="Start validation for a ranked discovery candidate below." />}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {canWrite ? (
          <Card>
            <CardHeader title="Start validation" description="Prepares the customer profile, hypotheses and interview guide. No one is contacted." />
            <CardBody>
              {open.length ? (
                <FieldsForm action={startValidationAction} testId="start-validation" submit="Start validation" pendingLabel="Starting…" fields={[
                  { name: "candidateId", label: "Candidate", type: "select", required: true, options: open.map((o) => ({ value: o.id, label: o.title })) },
                  { name: "reason", label: "Why validate it now", type: "textarea", required: true, rows: 2, placeholder: "e.g. Ranked high on public evidence; needs customers" },
                ]} />
              ) : <p className="text-sm text-ink-subtle">No open discovery candidate is waiting. Run discovery first.</p>}
            </CardBody>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Recent comparisons" action={<Link className="text-sm text-gold" href="/validation/compare">Compare →</Link>} />
          <CardBody>
            {w.runs.length ? (
              <ul className="space-y-2 text-sm">
                {w.runs.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <Badge tone={r.outcome === "pilot_recommended" ? "green" : "neutral"}>{r.outcome === "pilot_recommended" ? "Pilot recommended" : "None ready"}</Badge>
                    <Badge tone={r.status === "accepted" ? "gold" : r.status === "proposed" ? "blue" : "neutral"}>{r.status}</Badge>
                    <span>{r.title ?? `${r.compared} compared`}</span>
                    <span className="text-xs text-ink-subtle">{formatDateTime(r.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-ink-subtle">No comparison run yet.</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
