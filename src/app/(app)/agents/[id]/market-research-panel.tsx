import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { listEvidence } from "@/lib/services/evidence";
import { aggregateEvidence, GRADE_LABELS } from "@/lib/intelligence/evidence-quality";
import { DISCOVERY_SIGNALS, MARKET_RESEARCH_AGENT, MARKET_RESEARCH_CAPABILITIES, MARKET_RESEARCH_INSTRUCTIONS } from "@/lib/intelligence/market-research";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout } from "@/components/ui/misc";
import { discoverProblemsAction } from "../../opportunities/intelligence-actions";
import { DiscoverProblemsForm } from "./discover-form";

const MODE = {
  rule_based: { label: "Runs now (rule-based, $0)", tone: "green" },
  requires_model: { label: "Needs a model (blocked: $0 budget)", tone: "amber" },
  requires_sources: { label: "Needs a research source", tone: "amber" },
} as const;

/** Agent Command Center details for the first fully developed agent. */
export async function MarketResearchPanel({ ctx }: { ctx: AuthContext }) {
  const evidence = await listEvidence(ctx, {});
  const agg = aggregateEvidence(evidence.map((e) => ({ status: e.evidenceStatus, sourceUrl: e.sourceUrl })));
  const sections = ["A", "B", "C", "D"] as const;
  const sectionTitle = { A: "Problem discovery", B: "Market research", C: "Commercial validation", D: "Opportunity generation" };
  const canDiscover = can(ctx.role, "opportunity.write") && can(ctx.role, "agent.run");

  return (
    <div className="space-y-5">
      <Callout tone="info" title={`Market Research Agent v${MARKET_RESEARCH_AGENT.version}: rule-based mode is live; model research is not`}>
        Rule-based runs organise recorded evidence, plan research, grade evidence, state hypotheses and plan validation experiments, with no model and no web access.
        Run it from an opportunity&apos;s Intelligence tab. Live research is implemented in the agent runtime but blocked: no provider is wired and the paid AI budget is $0.
      </Callout>

      <Card>
        <CardHeader title="Capabilities" description="What runs today and what needs a model or a research source." />
        <CardBody className="space-y-4">
          {sections.map((sec) => (
            <div key={sec}>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wider text-ink-subtle">{sec}. {sectionTitle[sec]}</p>
              <ul className="space-y-1.5">
                {MARKET_RESEARCH_CAPABILITIES.filter((c) => c.section === sec).map((c) => (
                  <li key={c.key} className="flex flex-col gap-1 rounded-md border border-line px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm text-ink">{c.label}</p>
                      <p className="text-xs text-ink-subtle">{c.note}</p>
                    </div>
                    <Badge tone={MODE[c.mode].tone} className="shrink-0">{MODE[c.mode].label}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </CardBody>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader title="Sources" description="Where findings may come from." />
          <CardBody className="space-y-2 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="text-ink">VentureOS evidence library</span><Badge tone="green" dot>Available · offline</Badge></div>
            <div className="flex items-center justify-between gap-2"><span className="text-ink">Web search / research APIs</span><Badge tone="neutral" dot>Not configured</Badge></div>
            <p className="pt-1 text-xs text-ink-subtle">Workspace evidence: {agg.count} items · {agg.verifiedCount} verified · overall {GRADE_LABELS[agg.grade].toLowerCase()}.</p>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Approvals & cost" description="What a person must approve." />
          <CardBody className="space-y-1.5 text-sm text-ink-muted">
            <p>Rule-based run: <span className="text-ink">$0, no approval needed</span>.</p>
            <p>Live (model) run: pre-flight check, then <span className="text-ink">external spending approval</span> unless covered by budget (budget is $0).</p>
            <p>Experiments that contact people or spend money: <span className="text-ink">approved approval required</span> before they can run.</p>
            <p>Submitting an opportunity, creating a venture: <span className="text-ink">always a human decision</span>.</p>
          </CardBody>
        </Card>
      </div>

      {canDiscover ? (
        <Card>
          <CardHeader title="Problem discovery" description="Turn observations you have made into Inbox opportunities. Each becomes an unvalidated hypothesis; nothing is invented or researched online." />
          <CardBody className="space-y-4">
            <details className="text-sm">
              <summary className="cursor-pointer text-ink-muted">Where to look for problem signals</summary>
              <ul className="mt-2 space-y-2">
                {DISCOVERY_SIGNALS.map((s) => (
                  <li key={s.key} className="rounded-md border border-line p-2 text-xs text-ink-muted">
                    <p className="text-sm text-ink">{s.label}</p>
                    <p><span className="text-ink-subtle">Look at:</span> {s.whereToLook.join(", ")}</p>
                    <p><span className="text-ink-subtle">Counts as evidence:</span> {s.evidence}</p>
                    <p><span className="text-ink-subtle">Red flag:</span> {s.redFlag}</p>
                  </li>
                ))}
              </ul>
            </details>
            <DiscoverProblemsForm action={discoverProblemsAction} signals={DISCOVERY_SIGNALS.map((s) => ({ value: s.key, label: s.label }))} />
          </CardBody>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Instructions (live mode)" description="Sent to the model on a live run. Versioned with the agent." />
        <CardBody><pre className="overflow-x-auto whitespace-pre-wrap rounded-md bg-canvas/60 p-3 font-mono text-xs text-ink-muted">{MARKET_RESEARCH_INSTRUCTIONS}</pre></CardBody>
      </Card>
    </div>
  );
}
