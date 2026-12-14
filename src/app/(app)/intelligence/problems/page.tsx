import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listProblems } from "@/lib/services/market-intel";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, PageHeader } from "@/components/ui/misc";
import { saveProblemAction } from "../actions";
import { ProblemForm } from "../forms";
import { IntelTabs, StatusBadge, human, subjectOptions } from "../ui";

export const metadata = { title: "Customer problems" };
export const dynamic = "force-dynamic";

const linkHref = (l: { kind: string; id: string }) => (l.kind === "opportunity" ? `/opportunities/${l.id}` : l.kind === "venture" ? `/ventures/${l.id}` : null);

export default async function ProblemsPage() {
  const ctx = await requireAuth();
  const rows = await listProblems(ctx);
  const canWrite = can(ctx.role, "research.write");
  const subjects = canWrite ? (await subjectOptions(ctx)).all : [];
  return (
    <div>
      <PageHeader eyebrow="Intelligence engine" title="Customer problem database"
        description="Problems by segment with frequency, severity, workaround, existing spend, willingness to pay, alternatives, evidence quality and validation status." />
      <Callout tone="info" title="Unknown stays unknown" className="mb-5">Frequency and severity are &quot;unknown&quot; until a source or a person establishes them. Research can only draft problems; validating one is a person&apos;s decision.</Callout>
      <IntelTabs active="problems" />
      {canWrite ? <Card className="mb-5"><CardHeader title="Record a problem" /><CardBody><ProblemForm action={saveProblemAction.bind(null, null)} problem={null} subjects={subjects} /></CardBody></Card> : null}
      <div className="space-y-4" data-testid="problem-list">
        {rows.length === 0 ? <p className="text-sm text-ink-muted">No problems recorded yet.</p> : rows.map((p) => (
          <Card key={p.id}>
            <CardHeader title={p.description} description={<span className="flex flex-wrap items-center gap-2"><span>{p.segment}</span><StatusBadge s={p.validationStatus} />
              <Badge tone="slate">evidence {p.evidenceQuality}</Badge><Badge tone="neutral">frequency {p.frequency}</Badge><Badge tone="neutral">severity {p.severity}</Badge>
              {p.source === "research" ? <Badge tone="violet">from research</Badge> : null}</span>} />
            <CardBody className="space-y-3 text-sm">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <p><span className="text-xs text-ink-subtle">Workaround</span><br />{p.workaround ?? <span className="italic text-ink-subtle">unknown</span>}</p>
                <p><span className="text-xs text-ink-subtle">Existing spend</span><br />{p.existingSpend ?? <span className="italic text-ink-subtle">unknown</span>}</p>
                <p><span className="text-xs text-ink-subtle">Willingness to pay</span><br />{p.wtpEvidence ?? <span className="italic text-ink-subtle">no evidence</span>}</p>
                <p><span className="text-xs text-ink-subtle">Alternatives</span><br />{p.alternatives ?? <span className="italic text-ink-subtle">unknown</span>}</p>
              </div>
              {p.personas.length ? <p className="text-xs text-ink-muted">Personas: {p.personas.join(", ")}</p> : null}
              {p.links.length ? <p className="flex flex-wrap gap-2 text-xs">{p.links.map((l) => {
                const href = linkHref(l);
                return <span key={`${l.kind}${l.id}`}><Badge tone="neutral">{human(l.kind)}</Badge> {href ? <Link className="text-blue" href={href}>{l.title ?? l.id.slice(0, 8)}</Link> : (l.title ?? l.id.slice(0, 8))}</span>;
              })}</p> : null}
              {p.validatedByName ? <p className="text-xs text-ink-subtle">Decided by {p.validatedByName}</p> : null}
              {canWrite ? <details><summary className="cursor-pointer text-xs text-blue">Edit</summary><div className="mt-3"><ProblemForm action={saveProblemAction.bind(null, p.id)} problem={p as unknown as Record<string, unknown>} subjects={subjects} /></div></details> : null}
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}
