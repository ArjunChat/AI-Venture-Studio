import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getDecisionHistory } from "@/lib/services/validation";
import { PROFILE_KEYS, profileLabel } from "@/lib/market/profiles";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "../../discovery/forms";
import { FieldsForm } from "../forms";
import { decideWeightsAction, proposeWeightsAction } from "../actions";
import { VALIDATION_TABS, human } from "../shared";

export const metadata = { title: "Validation decision history" };
export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const ctx = await requireAuth();
  const h = await getDecisionHistory(ctx);
  const settings = can(ctx.role, "settings.manage");

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Validation Workspace" title="Decision history" description="Every validation decision and comparison, append-only, and the versioned selection weights. Agents never change weights." />
      <TabNav active="history" tabs={VALIDATION_TABS} />

      <Card data-testid="history-decisions">
        <CardHeader title="Validation decisions" />
        <CardBody>
          <Table>
            <THead><TR><TH>When</TH><TH>Candidate</TH><TH>Decision</TH><TH>Status</TH><TH>By</TH><TH>Reason</TH></TR></THead>
            <TBody>{h.decisions.map((d) => (
              <TR key={d.id}>
                <TD className="text-xs">{formatDateTime(d.createdAt)}</TD><TD><Link className="hover:text-gold" href={`/validation/${d.candidateId}`}>{d.title}</Link></TD>
                <TD><Badge>{human(d.decision)}</Badge></TD><TD className="text-xs">{d.fromStatus ? `${human(d.fromStatus)} → ` : ""}{human(d.toStatus)}</TD>
                <TD className="text-xs">{d.by ?? "—"}</TD><TD className="text-xs text-ink-subtle">{d.reason}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Comparison runs" />
        <CardBody>
          <Table>
            <THead><TR><TH>When</TH><TH>Outcome</TH><TH>Status</TH><TH>Recommended</TH><TH>Compared</TH><TH>Decision</TH></TR></THead>
            <TBody>{h.runs.map((r) => (
              <TR key={r.id}>
                <TD className="text-xs">{formatDateTime(r.createdAt)}</TD><TD>{r.outcome === "pilot_recommended" ? "Pilot recommended" : "None ready"}</TD>
                <TD><Badge>{r.status}</Badge></TD><TD>{r.title ?? "—"}</TD><TD>{r.compared}</TD><TD className="text-xs text-ink-subtle">{r.comment ?? "—"}</TD>
              </TR>
            ))}</TBody>
          </Table>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Selection weights" description="Proposals need at least 12 validation outcomes, move any weight by at most ±0.25 per version, must improve a held-out backtest, and take effect only when an admin applies them." />
        <CardBody className="space-y-4">
          {h.weights.length ? (
            <Table>
              <THead><TR><TH>Profile</TH><TH>Version</TH><TH>Status</TH><TH>Outcomes</TH><TH>Created</TH>{settings ? <TH /> : null}</TR></THead>
              <TBody>{h.weights.map((w) => (
                <TR key={w.id}>
                  <TD>{profileLabel(w.profile)}</TD><TD>v{w.version}</TD><TD><Badge tone={w.status === "applied" ? "green" : w.status === "proposed" ? "gold" : "neutral"}>{w.status}</Badge></TD>
                  <TD>{w.outcomesCount}</TD><TD className="text-xs">{formatDateTime(w.createdAt)}</TD>
                  {settings ? <TD>{w.status === "proposed" ? <div className="flex gap-2"><ActionButton action={decideWeightsAction.bind(null, w.id, "apply")} label="Apply" pendingLabel="Applying…" /><ActionButton action={decideWeightsAction.bind(null, w.id, "reject")} label="Reject" pendingLabel="Rejecting…" /></div> : null}</TD> : null}
                </TR>
              ))}</TBody>
            </Table>
          ) : <p className="text-sm text-ink-subtle">Default weights in use for every profile.</p>}
          {settings ? (
            <FieldsForm action={proposeWeightsAction} testId="propose-weights" submit="Propose new weights" pendingLabel="Analysing…" variant="secondary" fields={[
              { name: "profile", label: "Business-model profile", type: "select", required: true, options: PROFILE_KEYS.map((k) => ({ value: k, label: profileLabel(k) })) },
            ]} />
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}
