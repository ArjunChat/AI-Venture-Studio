import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getCompetitorProfile } from "@/lib/services/market-intel";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { KeyValue, PageHeader, TextBlock } from "@/components/ui/misc";
import { addObservationAction, linkCompetitorAction, saveCompetitorAction } from "../../actions";
import { CompetitorForm, LinkCompetitorForm, ObservationForm } from "../../forms";
import { IntelTabs, human, subjectOptions } from "../../ui";

export const metadata = { title: "Competitor" };
export const dynamic = "force-dynamic";

export default async function CompetitorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try { data = await getCompetitorProfile(ctx, id); } catch (e) { if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound(); throw e; }
  const { profile: p, links, observations } = data;
  const canWrite = can(ctx.role, "research.write");
  const subjects = canWrite ? (await subjectOptions(ctx)).all : [];
  const observed = observations.filter((o) => o.kind === "observed");
  const analysis = observations.filter((o) => o.kind === "analysis");
  return (
    <div>
      <PageHeader eyebrow="Competitor intelligence" title={p.name}
        description={<>{p.website ? <a className="text-blue" href={p.website} rel="noopener noreferrer nofollow" target="_blank">{p.website}</a> : "No website recorded"} · last researched {p.lastResearchedAt ? formatDateTime(p.lastResearchedAt) : "never"}</>} />
      <IntelTabs active="competitors" />
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card data-testid="competitor-observed">
          <CardHeader title={`Observed facts (${observed.length})`} description="What a source says, each with its URL and date. Not verified by us." />
          <CardBody>
            {observed.length === 0 ? <p className="text-sm text-ink-muted">No observed facts recorded.</p> : (
              <ul className="space-y-2 text-sm">{observed.map((o) => (
                <li key={o.id}><Badge tone="slate">{o.aspect}</Badge>{o.simulated ? <Badge tone="amber" className="ml-1">simulated</Badge> : null} <span className="text-ink">{o.statement}</span>
                  <span className="block break-all text-xs text-ink-subtle">{o.sourceUrl} · {formatDateTime(o.observedAt)}</span></li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card data-testid="competitor-analysis">
          <CardHeader title={`Analysis (${analysis.length})`} description="Your team's interpretation. Not a source." />
          <CardBody className="space-y-3 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <KeyValue label="Products"><TextBlock text={p.products} /></KeyValue>
              <KeyValue label="Target customers"><TextBlock text={p.targetCustomers} /></KeyValue>
              <KeyValue label="Pricing"><TextBlock text={p.pricing} /></KeyValue>
              <KeyValue label="Positioning"><TextBlock text={p.positioning} /></KeyValue>
              <KeyValue label="Channels"><TextBlock text={p.channels} /></KeyValue>
              <KeyValue label="Strengths"><TextBlock text={p.strengths} /></KeyValue>
              <KeyValue label="Weaknesses"><TextBlock text={p.weaknesses} /></KeyValue>
              <KeyValue label="Complaints"><TextBlock text={p.complaints} /></KeyValue>
              <KeyValue label="Differentiation opportunities"><TextBlock text={p.differentiation} /></KeyValue>
            </div>
            {analysis.length ? <ul className="space-y-1 border-t border-line pt-3">{analysis.map((o) => <li key={o.id}><Badge tone="violet">{o.aspect}</Badge> {o.statement} <span className="text-xs text-ink-subtle">· {o.createdByName ?? "system"}</span></li>)}</ul> : null}
          </CardBody>
        </Card>
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-2">
        <Card data-testid="competitor-links">
          <CardHeader title="Linked opportunities and ventures" />
          <CardBody className="space-y-4">
            {links.length === 0 ? <p className="text-sm text-ink-muted">Not linked yet.</p> : (
              <ul className="space-y-1 text-sm">{links.map((l) => (
                <li key={l.id}><Link className="text-ink hover:text-blue" href={l.opportunityId ? `/opportunities/${l.opportunityId}` : `/ventures/${l.ventureId}`}>{l.title}</Link> <Badge tone="neutral">{l.opportunityId ? "opportunity" : "venture"}</Badge> <span className="text-xs text-ink-subtle">{human(l.relationship)}</span></li>))}</ul>
            )}
            {canWrite ? <LinkCompetitorForm action={linkCompetitorAction.bind(null, p.id)} subjects={subjects} /> : null}
          </CardBody>
        </Card>
        {canWrite ? <Card><CardHeader title="Record an observation" /><CardBody><ObservationForm action={addObservationAction.bind(null, p.id)} /></CardBody></Card> : null}
      </div>
      {canWrite ? <Card><CardHeader title="Edit analysis" /><CardBody><CompetitorForm action={saveCompetitorAction.bind(null, p.id)} profile={p as unknown as Record<string, string | null>} /></CardBody></Card> : null}
    </div>
  );
}
