import Link from "next/link";
import { ScrollText, Search } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { AUDIT_ENTITY_TYPES, listAuditLogs } from "@/lib/services/audit";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";

export const metadata = { title: "Activity & Audit Logs" };

type SP = { entityType?: string; entityId?: string; action?: string; q?: string; page?: string };

const ENTITY_HREF: Record<string, (id: string) => string> = {
  opportunity: (id) => `/opportunities/${id}`,
  approval: (id) => `/approvals/${id}`,
  venture: (id) => `/ventures/${id}`,
  agent: (id) => `/agents/${id}`,
  agent_run: (id) => `/runs/${id}`,
  research_document: (id) => `/research/${id}`,
  evidence: (id) => `/evidence/${id}/edit`,
};

function fmt(v: unknown): string {
  if (v == null || v === "") return "∅";
  if (typeof v === "object") return JSON.stringify(v);
  const s = String(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const { rows, total, pageSize } = await listAuditLogs(ctx, { entityType: sp.entityType, entityId: sp.entityId, action: sp.action, q: sp.q, page, pageSize: 50 });
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const qs = (patch: Partial<SP>) => `/audit?${new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][])}`;

  return (
    <div>
      <PageHeader eyebrow="Governance" title="Activity & Audit Logs"
        description="Append-only record of every material action. Entries are written in the same database transaction as the change and cannot be edited or deleted — not even by owners." />
      <form className="mb-5 grid gap-2 rounded-[var(--radius-card)] border border-line bg-surface/60 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_200px_200px_auto]" role="search">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input name="q" defaultValue={sp.q} placeholder="Search summaries…" className="pl-9" aria-label="Search audit log" />
        </div>
        <Select name="entityType" defaultValue={sp.entityType ?? ""} aria-label="Entity type">
          <option value="">All entities</option>
          {AUDIT_ENTITY_TYPES.map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </Select>
        <Input name="action" defaultValue={sp.action} placeholder="Action prefix, e.g. approval." aria-label="Action prefix" />
        {sp.entityId ? <input type="hidden" name="entityId" value={sp.entityId} /> : null}
        <div className="flex gap-2"><Button type="submit" variant="secondary">Apply</Button>{Object.values(sp).some(Boolean) ? <Button asChild variant="ghost"><Link href="/audit">Clear</Link></Button> : null}</div>
      </form>
      {sp.entityId ? <p className="mb-3 text-xs text-ink-subtle">Filtered to one record: <span className="font-mono">{sp.entityId}</span></p> : null}
      {rows.length === 0 ? (
        <Card><EmptyState icon={<ScrollText />} title="No matching entries" /></Card>
      ) : (
        <Card className="overflow-hidden">
          <ol className="divide-y divide-line">
            {rows.map((r) => {
              const href = r.entityId && ENTITY_HREF[r.entityType]?.(r.entityId);
              return (
                <li key={r.id} className="px-5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-blue">{r.action}</span>
                    <Badge tone={r.actorType === "user" ? "slate" : r.actorType === "agent" ? "violet" : "amber"}>{r.actorType}</Badge>
                    <span className="ml-auto text-xs text-ink-subtle">{formatDateTime(r.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-sm text-ink">{href ? <Link href={href} className="hover:text-blue">{r.summary}</Link> : r.summary}</p>
                  <p className="text-xs text-ink-subtle">{r.actorName ?? (r.actorType === "system" ? "System" : "Unknown actor")} · {r.entityType.replace(/_/g, " ")}</p>
                  {r.changes && Object.keys(r.changes).length ? (
                    <dl className="mt-2 grid gap-1 rounded-md bg-canvas/50 px-3 py-2 font-mono text-[11px]">
                      {Object.entries(r.changes).map(([k, c]) => (
                        <div key={k} className="flex flex-wrap gap-x-2"><dt className="text-ink-subtle">{k}</dt><dd className="text-danger/80 line-through">{fmt(c.from)}</dd><dd className="text-positive">{fmt(c.to)}</dd></div>
                      ))}
                    </dl>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </Card>
      )}
      <div className="mt-4 flex items-center justify-between text-xs text-ink-subtle">
        <span className="tabular">{total} entries · page {page} of {pages}</span>
        <div className="flex gap-2">
          {page > 1 ? <Button asChild variant="secondary" size="sm"><Link href={qs({ page: String(page - 1) })}>Previous</Link></Button> : null}
          {page < pages ? <Button asChild variant="secondary" size="sm"><Link href={qs({ page: String(page + 1) })}>Next</Link></Button> : null}
        </div>
      </div>
    </div>
  );
}
