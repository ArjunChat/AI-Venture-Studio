import Link from "next/link";
import { Radar } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getIntelligenceDashboard } from "@/lib/services/research";
import { formatNumber, timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { MessageActionButton } from "../ventures/[id]/gtm-forms";
import { cancelResearchAction, reviewCandidateAction, setWebRetrievalAction, startResearchAction } from "./actions";
import { NewResearchForm } from "./forms";
import { IntelTabs, ModeBadge, StatusBadge, subjectOptions } from "./ui";

export const metadata = { title: "Intelligence engine" };
export const dynamic = "force-dynamic";

export default async function IntelligencePage() {
  const ctx = await requireAuth();
  const d = await getIntelligenceDashboard(ctx);
  const canRun = can(ctx.role, "agent.run") && can(ctx.role, "research.write");
  const isAdmin = can(ctx.role, "settings.manage");
  const canReview = can(ctx.role, "venture.write");
  const subjects = canRun ? await subjectOptions(ctx) : null;
  const c = d.counts;
  return (
    <div>
      <PageHeader eyebrow="Opportunity Intelligence" title="Intelligence engine"
        description="Evidence-driven discovery across any industry: research runs, findings with provenance, competitors, customer problems, recommendations and lessons. A person reviews every consequential step." />
      <Callout tone="warning" title="What this engine does and does not do" className="mb-5">
        No live web search has been performed. Research runs use a labelled <strong>simulated</strong> corpus, your own recorded evidence, or (only if an admin enables it) pages
        at URLs a person lists. No paid API or model is called. Simulated findings are never evidence and never feed recommendations.
      </Callout>
      <IntelTabs active="overview" />

      <div className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-testid="intel-stats">
        <StatCard label="Research runs" value={formatNumber(c.runs)} hint={`${c.activeRuns} queued or running`} tone="blue" />
        <StatCard label="Real findings" value={formatNumber(c.realFindings)} hint={`${c.simulatedFindings} simulated (not evidence)`} />
        <StatCard label="Competitors" value={formatNumber(c.competitors)} href="/intelligence/competitors" />
        <StatCard label="Customer problems" value={formatNumber(c.problems)} href="/intelligence/problems" />
        <StatCard label="Pending recommendations" value={formatNumber(c.pendingRecs)} tone={c.pendingRecs ? "gold" : "default"} href="/intelligence/decisions" />
        <StatCard label="Lessons" value={formatNumber(c.insights)} hint={`${c.validatedInsights} validated`} href="/intelligence/knowledge" />
      </div>

      <div className="mb-5 grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Card data-testid="research-queue">
          <CardHeader title="Research queue" description="Runs execute on the background worker (collect → synthesize → assess), never inside a web request." />
          <CardBody>
            {d.runs.length === 0 ? <EmptyState icon={<Radar />} title="No research runs yet" description="Queue one with the form. Start in simulated mode to see the workflow without any real source." /> : (
              <ul className="divide-y divide-line">{d.runs.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <StatusBadge s={r.status} />
                  <Link href={`/intelligence/research/${r.id}`} className="font-medium text-ink hover:text-blue">{r.segment}</Link>
                  <ModeBadge mode={r.mode} />
                  <span className="text-xs text-ink-subtle">{r.opportunityTitle ?? r.ventureName ?? "open discovery"} · {timeAgo(r.createdAt)}</span>
                  {canRun && ["queued", "running"].includes(r.status) ? <span className="ml-auto"><MessageActionButton action={cancelResearchAction.bind(null, r.id)} label="Cancel" pendingLabel="Cancelling…" /></span> : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Providers" description="Which research providers exist and whether they are active." />
          <CardBody className="space-y-3 text-sm">
            <div className="flex items-center gap-2"><Badge tone="amber">active</Badge><span>Simulated corpus — labelled demo data, never evidence</span></div>
            <div className="flex items-center gap-2"><Badge tone="green">active</Badge><span>Internal evidence — your sourced records</span></div>
            <div className="flex flex-wrap items-center gap-2" data-testid="web-retrieval-status">
              <Badge tone={d.webRetrieval ? "green" : "neutral"}>{d.webRetrieval ? "enabled" : "off"}</Badge><span>Listed-URL retrieval (robots.txt, rate and size limits)</span>
              {isAdmin ? <span className="ml-auto"><MessageActionButton action={setWebRetrievalAction.bind(null, !d.webRetrieval)} label={d.webRetrieval ? "Disable" : "Enable"} pendingLabel="Saving…" /></span> : null}
            </div>
            {d.externalProviders.map((p) => (
              <div key={p.id} className="flex items-start gap-2"><Badge tone="slate">not configured</Badge><span>{p.label}{p.paid ? " (may be paid)" : ""}<span className="block text-xs text-ink-subtle">{p.reason}</span></span></div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card data-testid="pending-candidates">
          <CardHeader title="Opportunity candidates awaiting review" description="Built only from real findings. Accepting creates an opportunity at the first stage; nothing is approved automatically." />
          <CardBody>
            {d.candidates.length === 0 ? <p className="text-sm text-ink-muted">No candidates waiting.</p> : (
              <ul className="divide-y divide-line">{d.candidates.map((cand) => (
                <li key={cand.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/intelligence/research/${cand.runId}`} className="font-medium text-ink hover:text-blue">{cand.title}</Link>
                    <Badge tone="slate">{cand.sources} source(s)</Badge>
                    {cand.duplicateTitle ? <Badge tone="amber">possible duplicate of {cand.duplicateTitle}</Badge> : null}
                  </div>
                  <p className="text-xs text-ink-muted">{cand.problemStatement}</p>
                  {canReview ? (
                    <div className="flex gap-2">
                      <MessageActionButton action={reviewCandidateAction.bind(null, cand.id, "accepted")} label="Accept as opportunity" pendingLabel="Creating…" variant="primary" />
                      <MessageActionButton action={reviewCandidateAction.bind(null, cand.id, "rejected")} label="Reject" pendingLabel="Rejecting…" />
                    </div>
                  ) : null}
                </li>))}</ul>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="New research run" description="Queued for the background worker. Identical submissions within a minute return the same run." />
          <CardBody>
            {subjects ? <NewResearchForm action={startResearchAction} opportunities={subjects.opportunities} ventures={subjects.ventures} webEnabled={d.webRetrieval} />
              : <p className="text-sm text-ink-muted">Analysts and admins can queue research.</p>}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
