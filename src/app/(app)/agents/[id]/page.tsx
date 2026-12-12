import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getAgent, listAgentTasks, listRuns, liveExecutionBlockers } from "@/lib/services/agents";
import { listOpportunities } from "@/lib/services/opportunities";
import { providerStatus } from "@/lib/agents/providers";
import { AGENT_CATEGORIES, optionLabel } from "@/lib/domain/constants";
import { formatUsd, timeAgo } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { ImplementationBadge, RunStatusBadge } from "@/components/status";
import { AgentConfigForm, RunForm, TaskForm, TaskStatusSelect } from "../agent-forms";
import { createTaskAction, startRunAction, updateAgentAction, updateTaskStatusAction } from "../actions";

export const metadata = { title: "Agent" };

export default async function AgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let agent;
  try {
    agent = await getAgent(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const [runs, tasks, opps] = await Promise.all([listRuns(ctx, { agentId: id, limit: 15 }), listAgentTasks(ctx, id), listOpportunities(ctx)]);
  const blockers = liveExecutionBlockers(agent);
  const oppOptions = opps.map((o) => ({ id: o.id, title: o.title }));
  const canRun = can(ctx.role, "agent.run");

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/agents" className="hover:text-ink">Agent Command Center</Link> / {agent.name}</div>
      <PageHeader eyebrow={optionLabel(AGENT_CATEGORIES, agent.category)} title={agent.name} description={agent.description ?? undefined} />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <ImplementationBadge value={agent.implementationStatus} />
        <Badge tone={agent.enabled ? "green" : "neutral"} dot>{agent.enabled ? "Enabled" : "Disabled"}</Badge>
        <Badge tone="slate">key: {agent.key}</Badge>
        <span className="text-xs text-ink-subtle">{agent.runCount} runs · {formatUsd(agent.costThisMonthUsd)} this month{agent.monthlyBudgetUsd != null ? ` of ${formatUsd(agent.monthlyBudgetUsd)} budget` : ""}</span>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Configuration" description="Model, prompt and limits used by the future runtime." />
            <CardBody><AgentConfigForm action={updateAgentAction.bind(null, id)} initial={agent} providerStatus={providerStatus()} readOnly={!can(ctx.role, "agent.configure")} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="Recent runs" action={<Link href={`/runs?agentId=${id}`} className="text-xs text-ink-subtle hover:text-ink">All runs</Link>} />
            {runs.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No runs yet.</p></CardBody> : (
              <ul className="divide-y divide-line">
                {runs.map((r) => (
                  <li key={r.id}>
                    <Link href={`/runs/${r.id}`} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm hover:bg-surface-2/40">
                      <RunStatusBadge value={r.status} />
                      <Badge tone={r.mode === "live" ? "violet" : "slate"}>{r.mode === "live" ? "Live" : "Dry run"}</Badge>
                      <span className="truncate text-ink-muted">{r.opportunityTitle ?? "No context"}</span>
                      <span className="ml-auto text-xs text-ink-subtle">{formatUsd(r.estimatedCostUsd ?? 0, { precise: true })} · {timeAgo(r.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <div className="space-y-5">
          {canRun ? (
            <Card className="border-blue/30">
              <CardHeader title="Run agent" />
              <CardBody><RunForm action={startRunAction.bind(null, id)} opportunities={oppOptions} blockers={blockers} /></CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Task queue" description="Work items for this agent. Tasks are tracked, not auto-executed." />
            <CardBody className="space-y-4">
              {canRun ? <TaskForm action={createTaskAction.bind(null, id)} opportunities={oppOptions} /> : null}
              {tasks.length === 0 ? <p className="text-sm text-ink-subtle">No tasks queued.</p> : (
                <ul className="space-y-2">
                  {tasks.map((t) => (
                    <li key={t.id} className="rounded-md border border-line px-3 py-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm text-ink">{t.title}</p>
                          <p className="text-[11px] text-ink-subtle">{t.priority} priority{t.opportunityTitle ? ` · ${t.opportunityTitle}` : ""}</p>
                        </div>
                        {canRun ? <TaskStatusSelect action={updateTaskStatusAction.bind(null, t.id)} current={t.status} /> : <Badge tone="slate">{t.status}</Badge>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
          {agent.responsibilities ? (
            <Card><CardHeader title="Responsibilities" /><CardBody><p className="whitespace-pre-wrap text-sm text-ink-muted">{agent.responsibilities}</p></CardBody></Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
