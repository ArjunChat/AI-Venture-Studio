import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { getInvocation } from "@/lib/services/ai-intelligence";
import { EXECUTION_LABELS } from "@/lib/ai/labels";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader } from "@/components/ui/misc";
import { reviewAction } from "../../actions";
import { ReviewForm } from "../../forms";
import { CostCell, InvocationStatus } from "../../ui";

export const metadata = { title: "AI call" };

interface Claim { statement: string; kind: string; evidenceRefs: string[]; confidence: number }
interface Analysis {
  summary?: string; claims?: Claim[]; hypotheses?: { statement: string; test: string }[]; researchQuestions?: string[]; gaps?: string[]; contradictions?: string[];
  recommendation?: { action: string; reasoning: string; evidenceRefs: string[] }; confidence?: number; calls?: { kind: string; tool?: string; agent?: string; purpose: string }[]; rationale?: string;
}

const KIND_TONE: Record<string, "green" | "blue" | "amber" | "red" | "neutral"> = { evidence_backed: "green", assumption: "neutral", hypothesis: "blue", unverified_claim: "amber" };

export default async function InvocationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  const { invocation: i, chain, evaluation: e } = await getInvocation(ctx, id);
  const a = (i.output ?? {}) as Analysis;
  const label = EXECUTION_LABELS[e?.verificationStatus === "accepted" ? "human_reviewed" : "model_backed"];
  const routing = i.routing as { why?: string; candidates?: { model: string; provider: string; score: number; reasons: string[] }[]; rejected?: { model: string; reasons: string[] }[] };
  const preflight = i.preflight as { decision?: string; blockers?: string[] };
  const g = (e?.grounding ?? {}) as { downgraded?: number; invalidCitations?: number; simulatedCitations?: number; flagged?: string[] };

  return (
    <div>
      <PageHeader eyebrow="AI call" title={i.purpose}
        description={<span className="inline-flex flex-wrap items-center gap-2"><InvocationStatus status={i.status} /> {i.status === "succeeded" ? <Badge tone={label.tone}>{label.label}</Badge> : null} {i.taskType} · attempt {i.attempt} · {formatDateTime(i.createdAt)}</span>} />
      <p className="mb-4 text-sm"><Link href="/ai/invocations" className="underline">← All AI calls</Link>{i.agentMissionId ? <> · <Link href={`/agents/missions/${i.agentMissionId}`} className="underline">Mission</Link></> : null}</p>
      {i.error ? <Callout tone={i.status === "refused" ? "info" : "danger"} title={i.status === "refused" ? "Refused before any call was made" : "The call did not produce a usable result"} className="mb-5">{i.error}</Callout> : null}

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <div className="space-y-5">
          {e ? (
            <Card>
              <CardHeader title="Quality checks" />
              <CardBody className="space-y-3 text-sm">
                <p className="text-ink-muted">Verdict <Badge tone={e.verdict === "pass" ? "green" : e.verdict === "warn" ? "amber" : "red"}>{e.verdict}</Badge>. Automated checks never certify a result: a person must accept or reject it.</p>
                <ul className="space-y-1.5" data-testid="quality-dimensions">
                  {Object.entries(e.dimensions).map(([k, d]) => (
                    <li key={k} className="flex gap-2">
                      <Badge tone={d.status === "pass" ? "green" : d.status === "warn" ? "amber" : "red"}>{d.status}</Badge>
                      <span><span className="text-ink">{k.replace(/_/g, " ")}</span>{d.notes?.length ? <span className="text-ink-muted"> — {d.notes.join(" ")}</span> : null}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-ink-subtle">Grounding: {g.downgraded ?? 0} claim(s) downgraded for lack of evidence · {g.invalidCitations ?? 0} invalid citation(s) · {g.simulatedCitations ?? 0} citation(s) of simulated data.</p>
              </CardBody>
            </Card>
          ) : null}

          {a.summary || a.calls ? (
            <Card>
              <CardHeader title={a.calls ? "Proposed plan" : "Model analysis"} />
              <CardBody className="space-y-4 text-sm">
                {a.rationale ? <p className="text-ink-muted">{a.rationale}</p> : null}
                {a.calls ? <ul className="list-disc pl-5 text-ink-muted">{a.calls.map((c, n) => <li key={n}>{c.kind === "tool" ? c.tool : `delegate to ${c.agent}`}: {c.purpose}</li>)}</ul> : null}
                {a.summary ? <p className="text-ink">{a.summary}</p> : null}
                {a.recommendation ? <p className="text-ink-muted"><span className="font-medium text-ink">Recommendation: {a.recommendation.action}.</span> {a.recommendation.reasoning}</p> : null}
                {a.claims?.length ? (
                  <div>
                    <p className="mb-1 font-medium text-ink">Claims (as the model typed them; grounding may have downgraded some — see the mission result)</p>
                    <ul className="space-y-1" data-testid="claims">{a.claims.map((c, n) => <li key={n} className="text-ink-muted"><Badge tone={KIND_TONE[c.kind] ?? "neutral"}>{c.kind.replace(/_/g, " ")}</Badge> {c.statement} {c.evidenceRefs.length ? <span className="font-mono text-xs text-ink-subtle">[{c.evidenceRefs.join(", ")}]</span> : null}</li>)}</ul>
                  </div>
                ) : null}
                {a.hypotheses?.length ? <div><p className="mb-1 font-medium text-ink">Hypotheses</p><ul className="list-disc pl-5 text-ink-muted">{a.hypotheses.map((h, n) => <li key={n}>{h.statement} <span className="text-ink-subtle">Test: {h.test}</span></li>)}</ul></div> : null}
                {a.contradictions?.length ? <div><p className="mb-1 font-medium text-ink">Contradictions</p><ul className="list-disc pl-5 text-ink-muted">{a.contradictions.map((c, n) => <li key={n}>{c}</li>)}</ul></div> : null}
                {a.gaps?.length ? <div><p className="mb-1 font-medium text-ink">Gaps</p><ul className="list-disc pl-5 text-ink-muted">{a.gaps.map((c, n) => <li key={n}>{c}</li>)}</ul></div> : null}
                {a.researchQuestions?.length ? <div><p className="mb-1 font-medium text-ink">Research questions</p><ul className="list-disc pl-5 text-ink-muted">{a.researchQuestions.map((c, n) => <li key={n}>{c}</li>)}</ul></div> : null}
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Routing and pre-flight" />
            <CardBody className="space-y-3 text-sm text-ink-muted">
              {routing.why ? <p>{routing.why}</p> : null}
              {routing.candidates?.length ? <ul className="list-disc pl-5">{routing.candidates.map((c, n) => <li key={n}>{c.provider} {c.model} (score {c.score}): {c.reasons.join("; ")}</li>)}</ul> : null}
              {routing.rejected?.length ? <ul className="list-disc pl-5 text-ink-subtle">{routing.rejected.map((c, n) => <li key={n}>Not used: {c.model} — {c.reasons.join("; ")}</li>)}</ul> : null}
              <p>Pre-flight: {preflight.decision ?? "—"}{preflight.blockers?.length ? ` — ${preflight.blockers.join(" ")}` : ""}</p>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-5">
          {e ? (
            <Card>
              <CardHeader title="Human review" />
              <CardBody className="space-y-3 text-sm">
                {e.verificationStatus === "pending_review" ? (
                  can(ctx.role, "approval.decide") ? <ReviewForm action={reviewAction.bind(null, e.id)} /> : <p className="text-ink-muted">Waiting for an admin to accept or reject this result.</p>
                ) : (
                  <div data-testid="review-decision">
                    <Badge tone={e.verificationStatus === "accepted" ? "green" : "red"}>{e.verificationStatus}</Badge>
                    <p className="mt-2 text-ink-muted">By {e.reviewedByName ?? "—"} · {formatDateTime(e.reviewedAt)}</p>
                    {e.reviewNote ? <p className="mt-1 text-ink-muted">{e.reviewNote}</p> : null}
                  </div>
                )}
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Accounting" />
            <CardBody>
              <dl className="grid grid-cols-2 gap-4 text-sm">
                <KeyValue label="Provider">{i.provider ?? "—"}</KeyValue>
                <KeyValue label="Model">{i.modelName ?? "—"}{i.servedModel && i.servedModel !== i.modelName ? ` (served: ${i.servedModel})` : ""}</KeyValue>
                <KeyValue label="Tokens in / out">{i.inputTokens ?? "—"} / {i.outputTokens ?? "—"} <span className="text-ink-subtle">(est. {i.inputTokensEstimate ?? "—"} in)</span></KeyValue>
                <KeyValue label="Latency">{i.latencyMs != null ? `${i.latencyMs} ms` : "—"}</KeyValue>
                <KeyValue label="Cost"><CostCell row={i} /></KeyValue>
                <KeyValue label="Request hash"><span className="font-mono text-xs">{i.requestHash ?? "—"}</span></KeyValue>
              </dl>
            </CardBody>
          </Card>
          {chain.length > 1 ? (
            <Card>
              <CardHeader title="Attempts in this call" />
              <ul className="divide-y divide-line text-sm">
                {chain.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                    <Link href={`/ai/invocations/${c.id}`} className={c.id === i.id ? "font-medium text-ink" : "underline"}>#{c.attempt} {c.modelName ?? "no model"}</Link>
                    <InvocationStatus status={c.status} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
