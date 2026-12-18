import Link from "next/link";
import { Network } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { agentOsOverview, listMissions } from "@/lib/services/agent-missions";
import { listOpportunities } from "@/lib/services/opportunities";
import { listVentures } from "@/lib/services/ventures";
import { timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { startMissionAction } from "./actions";
import { NewMissionForm } from "./forms";
import { MissionStatus } from "./ui";

export const metadata = { title: "Agent Missions" };

export default async function MissionsPage() {
  const ctx = await requireAuth();
  const [os, missions, opps, vens] = await Promise.all([agentOsOverview(ctx), listMissions(ctx), listOpportunities(ctx, {}), listVentures(ctx)]);
  const canRun = can(ctx.role, "agent.run");
  const subjects = [...opps.map((o) => ({ value: `opportunity:${o.id}`, label: o.title })), ...vens.map((x) => ({ value: `venture:${x.id}`, label: x.name }))];
  const escalated = missions.filter((m) => m.status === "escalated");
  const active = missions.filter((m) => ["queued", "running", "awaiting_children"].includes(m.status));

  return (
    <div>
      <PageHeader eyebrow="Agent Operations" title="Agent missions"
        description="Agents run as configurations of one shared runtime and follow the same 13-step execution contract. They read records and draft; a person decides."
        actions={<Link href="/agents" className="text-sm text-ink-subtle hover:text-ink">Agent registry</Link>} />
      <Callout tone="info" title="Rule-based runtime · $0 AI cost · runs on the background worker" className="mb-5">
        Missions make no model call. Tools that send, pay, deploy or advertise are never granted; a plan that needs one is escalated to you.
        Delegated missions receive a subset of their parent&apos;s tools and budget, at most {os.maxDepth} levels deep. Start a worker with <code>npm run worker</code> to process the queue.
      </Callout>
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Missions (roots)" value={missions.length} icon={<Network />} />
        <StatCard label="Active" value={active.length} tone="blue" />
        <StatCard label="Escalated to a person" value={escalated.length} tone="gold" />
        <StatCard label="AI cost" value="$0" hint="No model calls" tone="violet" />
      </div>

      {escalated.length ? (
        <Card className="mb-5" data-testid="escalations">
          <CardHeader title="Needs your decision" />
          <CardBody className="space-y-3">
            {escalated.slice(0, 10).map((m) => (
              <Link key={m.id} href={`/agents/missions/${m.id}`} className="block rounded-lg border border-line p-3 hover:border-line-strong">
                <p className="text-sm text-ink">{m.objective}</p>
                <p className="mt-1 text-xs text-warning">{m.escalationReason}</p>
              </Link>
            ))}
          </CardBody>
        </Card>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Missions" />
          {missions.length === 0 ? <EmptyState icon={<Network />} title="No missions yet" description="Queue one to see the contract in action." /> : (
            <ul className="divide-y divide-line" data-testid="mission-list">
              {missions.map((m) => (
                <li key={m.id}>
                  <Link href={`/agents/missions/${m.id}`} className="flex items-start justify-between gap-3 px-5 py-3 hover:bg-surface-2/50">
                    <div className="min-w-0">
                      <p className="truncate text-sm text-ink">{m.objective}</p>
                      <p className="mt-0.5 text-xs text-ink-subtle">{m.agentKey.replace(/_/g, " ")} · {m.opportunityTitle ?? m.ventureName ?? "no subject"} · {timeAgo(m.createdAt)}</p>
                    </div>
                    <MissionStatus status={m.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="space-y-5">
          {canRun ? (
            <Card>
              <CardHeader title="Queue a mission" />
              <CardBody>
                {subjects.length ? (
                  <NewMissionForm action={startMissionAction} subjects={subjects}
                    agents={os.agents.map((a) => ({ key: a.key, title: a.title, description: a.description, grantable: a.grantable, maxToolCalls: a.budget.maxToolCalls }))} />
                ) : <p className="text-sm text-ink-subtle">Create an opportunity first: missions work on an opportunity or venture.</p>}
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Capability registry and health (30 days)" />
            <CardBody className="space-y-3 text-sm">
              {os.agents.map((a) => (
                <div key={a.key} className="rounded-lg border border-line p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-ink">{a.title} <span className="text-xs text-ink-subtle">v{a.version}</span></p>
                    <Badge tone={a.health.status === "healthy" ? "green" : a.health.status === "degraded" ? "red" : "neutral"} dot>{a.health.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-ink-subtle">Tools: {a.tools.join(", ")}{a.delegatesTo.length ? ` · delegates to ${a.delegatesTo.join(", ")}` : ""}</p>
                  <details className="mt-1 text-xs text-ink-muted" data-testid={`contract-${a.key}`}>
                    <summary className="cursor-pointer text-ink-subtle">Contract: {a.contract.objective}</summary>
                    <dl className="mt-2 space-y-1">
                      <div><dt className="inline font-medium text-ink">Input: </dt><dd className="inline">{a.contract.inputContract.join("; ")}</dd></div>
                      <div><dt className="inline font-medium text-ink">Output: </dt><dd className="inline">{a.contract.outputSchema.join("; ")}</dd></div>
                      <div><dt className="inline font-medium text-ink">Escalates when: </dt><dd className="inline">{a.contract.escalation.join("; ")}</dd></div>
                      <div><dt className="inline font-medium text-ink">Quality: </dt><dd className="inline">{a.contract.quality.join("; ")}</dd></div>
                    </dl>
                  </details>
                  <p className="mt-1 text-xs text-ink-subtle">{a.health.total} mission(s): {a.health.succeeded} succeeded, {a.health.escalated} escalated, {a.health.failed} failed{a.health.avgSeconds != null ? ` · avg ${a.health.avgSeconds.toFixed(1)}s` : ""}</p>
                </div>
              ))}
              <p className="text-xs text-ink-subtle">Never granted: {os.tools.filter((t) => !t.grantable).map((t) => t.label.toLowerCase()).join(", ")}.</p>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
