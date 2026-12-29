import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getSelectionRun } from "@/lib/services/validation";
import { SELECTION_CRITERIA } from "@/lib/customer-validation/selection";
import { profileLabel } from "@/lib/market/profiles";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "../../discovery/forms";
import { runSelectionAction } from "../actions";
import { READINESS_LABEL, READINESS_TONE, VALIDATION_TABS } from "../shared";

export const metadata = { title: "Validation comparison" };
export const dynamic = "force-dynamic";

export default async function ComparePage() {
  const ctx = await requireAuth();
  const run = await getSelectionRun(ctx);
  const s = run?.result ?? null;
  const cols = s?.compared.slice(0, 6) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Validation Workspace" title="Portfolio comparison"
        description="Candidates under validation or ready for selection, scored side by side on 17 criteria. Shortlist up to three; recommend a pilot only when every evidence gate is met."
        actions={can(ctx.role, "research.write") ? <ActionButton action={runSelectionAction} label="Run comparison" pendingLabel="Comparing…" variant="primary" /> : null} />
      <TabNav active="compare" tabs={VALIDATION_TABS} />

      {!s ? <EmptyState title="No comparison yet" description="Run a comparison once candidates are under validation. It is stored as a proposal for an admin to decide." /> : (
        <>
          <Callout tone={s.outcome === "pilot_recommended" ? "success" : "warning"} title={s.outcome === "pilot_recommended" ? "Pilot recommended — awaiting an admin's decision" : "No candidate is ready for a pilot"}>
            {s.outcome === "pilot_recommended" ? <>See the <Link className="text-gold" href="/validation/pilot">pilot recommendation</Link>.</> : s.noneReadyReason}
            <div className="mt-1 text-xs text-ink-subtle">Run {run!.status} · {formatDateTime(run!.createdAt)}{run!.createdBy ? ` · by ${run!.createdBy}` : ""}</div>
          </Callout>

          <Card data-testid="shortlist">
            <CardHeader title={`Shortlist (${s.shortlist.length} of ${s.compared.length})`} description="Ordered by readiness, then first-hand coverage, then weighted score. The score never qualifies a candidate on its own." />
            <CardBody>
              <ol className="space-y-3">
                {s.shortlist.map((x) => (
                  <li key={x.candidateId} className="rounded-lg border border-line p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-gold">#{x.rank}</span><Link className="font-medium text-ink hover:text-gold" href={`/validation/${x.candidateId}`}>{x.title}</Link>
                      <Badge tone={READINESS_TONE[x.readiness]}>{READINESS_LABEL[x.readiness]}</Badge><span className="text-xs text-ink-subtle">{x.weighted == null ? "no weighted score" : `${x.weighted}/5`}</span></div>
                    <ul className="mt-1 list-disc pl-5 text-ink-subtle">{x.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
                  </li>
                ))}
              </ol>
              {s.nextSteps.length ? <><h4 className="mt-4 text-sm font-medium text-ink">Next steps</h4><ul className="list-disc pl-5 text-sm text-ink-subtle">{s.nextSteps.map((n, i) => <li key={i}>{n}</li>)}</ul></> : null}
            </CardBody>
          </Card>

          <Card data-testid="comparison">
            <CardHeader title="Side by side" description="Score 1–5 (5 favourable); — is unknown. FH = first-hand evidence." />
            <CardBody className="overflow-x-auto">
              <Table>
                <THead><TR><TH>Criterion</TH>{cols.map((c) => <TH key={c.candidateId}><Link href={`/validation/${c.candidateId}`} className="hover:text-gold">{c.title}</Link><div className="text-xs font-normal text-ink-subtle">{profileLabel(c.profile)}</div></TH>)}</TR></THead>
                <TBody>
                  <TR><TD className="font-medium">Readiness</TD>{cols.map((c) => <TD key={c.candidateId}><Badge tone={READINESS_TONE[c.readiness]}>{READINESS_LABEL[c.readiness]}</Badge></TD>)}</TR>
                  <TR><TD className="font-medium">Weighted</TD>{cols.map((c) => <TD key={c.candidateId}>{c.weighted ?? "—"} <span className="text-xs text-ink-subtle">({c.coverage.scored}/{c.coverage.total}, {c.coverage.firstHand} FH)</span></TD>)}</TR>
                  <TR><TD className="font-medium">Gates met</TD>{cols.map((c) => <TD key={c.candidateId}>{c.gates.filter((g) => g.met).length}/{c.gates.length}</TD>)}</TR>
                  {SELECTION_CRITERIA.map((k) => (
                    <TR key={k.key}><TD>{k.label}</TD>{cols.map((c) => { const x = c.criteria.find((y) => y.key === k.key); return <TD key={c.candidateId} title={x?.basis}>{x?.score ?? "—"}{x?.source === "first_hand" ? <span className="ml-1 text-xs text-positive">FH</span> : null}</TD>; })}</TR>
                  ))}
                  <TR><TD className="font-medium">Blockers</TD>{cols.map((c) => <TD key={c.candidateId} className="text-xs text-ink-subtle">{c.blockers.slice(0, 3).join("; ") || "None"}</TD>)}</TR>
                </TBody>
              </Table>
            </CardBody>
          </Card>

          <Card><CardHeader title="Method" /><CardBody><ul className="list-disc pl-5 text-sm text-ink-subtle">{s.method.map((m, i) => <li key={i}>{m}</li>)}</ul></CardBody></Card>
        </>
      )}
    </div>
  );
}
