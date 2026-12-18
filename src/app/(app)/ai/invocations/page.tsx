import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { listInvocations } from "@/lib/services/ai-intelligence";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader, TabNav } from "@/components/ui/misc";
import { CostCell, InvocationStatus } from "../ui";

export const metadata = { title: "AI calls" };
const FILTERS = ["", "succeeded", "failed", "invalid_output", "refused"] as const;

export default async function InvocationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const ctx = await requireAuth();
  const active = (FILTERS as readonly string[]).includes(status) ? status : "";
  const rows = await listInvocations(ctx, { status: active, limit: 200 });
  return (
    <div>
      <PageHeader eyebrow="AI Intelligence" title="AI calls"
        description="Every model call attempt: refused ones too. Each retry is its own row and passed its own budget check. Prompts are not stored, only a hash." />
      <p className="mb-3 text-sm"><Link href="/ai" className="underline">← AI Intelligence</Link></p>
      <TabNav active={active || "all"} tabs={FILTERS.map((f) => ({ key: f || "all", label: f ? f.replace(/_/g, " ") : "All", href: f ? `/ai/invocations?status=${f}` : "/ai/invocations" }))} />
      <Card>
        {rows.length === 0 ? <EmptyState title="No AI call recorded" description="Model calls appear here once a mission with model reasoning runs." className="m-5" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm" data-testid="invocations-table">
              <thead><tr className="text-left text-xs text-ink-subtle">
                <th className="px-5 py-2">Call</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Model</th><th className="px-3 py-2">Tokens</th><th className="px-3 py-2">Latency</th><th className="px-3 py-2">Cost</th><th className="px-3 py-2">Review</th>
              </tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-2">
                      <Link href={`/ai/invocations/${i.id}`} className="underline">{i.purpose}</Link>
                      <p className="text-xs text-ink-subtle">{i.taskType} · attempt {i.attempt} · {formatDateTime(i.createdAt)}{i.agentMissionId ? <> · <Link href={`/agents/missions/${i.agentMissionId}`} className="underline">mission</Link></> : null}</p>
                      {i.error ? <p className="text-xs text-ink-muted">{i.error.slice(0, 160)}</p> : null}
                    </td>
                    <td className="px-3 py-2"><InvocationStatus status={i.status} /></td>
                    <td className="px-3 py-2 text-xs text-ink-muted">{i.provider ?? "—"}<br />{i.modelName ?? ""}</td>
                    <td className="px-3 py-2 text-xs text-ink-muted">{i.inputTokens != null ? `${i.inputTokens} / ${i.outputTokens ?? "?"}` : "—"}</td>
                    <td className="px-3 py-2 text-xs text-ink-muted">{i.latencyMs != null ? `${i.latencyMs} ms` : "—"}</td>
                    <td className="px-3 py-2"><CostCell row={i} /></td>
                    <td className="px-3 py-2">{i.verificationStatus ? <Badge tone={i.verificationStatus === "accepted" ? "green" : i.verificationStatus === "rejected" ? "red" : "gold"}>{i.verificationStatus.replace(/_/g, " ")}</Badge> : <span className="text-xs text-ink-subtle">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
