import Link from "next/link";
import { ExternalLink, Library, Plus, Search } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { evidenceStats, listEvidence } from "@/lib/services/evidence";
import { listOpportunities } from "@/lib/services/opportunities";
import { EVIDENCE_CATEGORIES, EVIDENCE_STATUSES, optionLabel } from "@/lib/domain/constants";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader, StatCard } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ConfidenceBadge, EvidenceStatusBadge } from "@/components/status";
import { formatDate, truncate } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

export const metadata = { title: "Evidence Library" };

type SP = { q?: string; category?: string; status?: string; opportunityId?: string; highlight?: string };
const UUID = /^[0-9a-f-]{36}$/i;

export default async function EvidencePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const filters = {
    q: sp.q?.trim() || undefined,
    category: EVIDENCE_CATEGORIES.some((c) => c.value === sp.category) ? sp.category : undefined,
    status: EVIDENCE_STATUSES.some((c) => c.value === sp.status) ? sp.status : undefined,
    opportunityId: sp.opportunityId && UUID.test(sp.opportunityId) ? sp.opportunityId : undefined,
  };
  const [items, stats, opps] = await Promise.all([
    listEvidence(ctx, filters),
    evidenceStats(ctx),
    listOpportunities(ctx, { includeArchived: true }),
  ]);
  const count = (s: string) => stats.find((x) => x.status === s)?.count ?? 0;
  const total = stats.reduce((a, b) => a + b.count, 0);
  const canWrite = can(ctx.role, "evidence.write");
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div>
      <PageHeader
        eyebrow="Opportunity Intelligence"
        title="Evidence Library"
        description="Every piece of research evidence across the studio, labelled by how far it can be trusted."
        actions={canWrite ? <Button asChild><Link href="/evidence/new"><Plus />Add evidence</Link></Button> : null}
      />
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="All evidence" value={total} icon={<Library />} />
        {EVIDENCE_STATUSES.map((s) => (
          <StatCard key={s.value} label={s.label} value={count(s.value)} tone={s.value === "verified_fact" ? "gold" : "default"} href={`/evidence?status=${s.value}`} />
        ))}
      </div>
      <form className="mb-5 grid gap-2 rounded-[var(--radius-card)] border border-line bg-surface/60 p-3 sm:grid-cols-2 lg:grid-cols-[1fr_180px_180px_220px_auto]" role="search">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input name="q" defaultValue={sp.q} placeholder="Search title, source, pain point…" className="pl-9" aria-label="Search evidence" />
        </div>
        <Select name="status" defaultValue={filters.status ?? ""} aria-label="Status">
          <option value="">All statuses</option>
          {EVIDENCE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Select name="category" defaultValue={filters.category ?? ""} aria-label="Category">
          <option value="">All categories</option>
          {EVIDENCE_CATEGORIES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Select name="opportunityId" defaultValue={filters.opportunityId ?? ""} aria-label="Opportunity">
          <option value="">All opportunities</option>
          {opps.map((o) => <option key={o.id} value={o.id}>{truncate(o.title, 40)}</option>)}
        </Select>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary">Apply</Button>
          {filtered ? <Button asChild variant="ghost"><Link href="/evidence">Clear</Link></Button> : null}
        </div>
      </form>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Library />}
            title={filtered ? "No evidence matches these filters" : "The evidence library is empty"}
            description={filtered ? "Try clearing filters." : "Evidence is only ever entered by your team — nothing here is generated or imported automatically."}
            action={canWrite && !filtered ? <Button asChild><Link href="/evidence/new"><Plus />Add the first item</Link></Button> : null}
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <Table>
            <THead>
              <TR><TH>Evidence</TH><TH>Status</TH><TH className="hidden md:table-cell">Category</TH><TH className="hidden lg:table-cell">Opportunity</TH><TH className="hidden md:table-cell">Collected</TH><TH /></TR>
            </THead>
            <TBody>
              {items.map((e) => (
                <TR key={e.id} className={cn(sp.highlight === e.id && "bg-blue/5")}>
                  <TD>
                    <p className="font-medium text-ink">{e.title}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-ink-subtle">
                      {e.sourceName ? <span>{e.sourceName}</span> : null}
                      {e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-blue hover:underline">source <ExternalLink className="size-3" /></a> : <span>no source link</span>}
                      {e.painPoint ? <span className="text-ink-muted">Pain: {truncate(e.painPoint, 80)}</span> : null}
                    </div>
                  </TD>
                  <TD>
                    <div className="flex flex-col items-start gap-1">
                      <EvidenceStatusBadge value={e.evidenceStatus} />
                      <ConfidenceBadge value={e.confidence} />
                    </div>
                  </TD>
                  <TD className="hidden md:table-cell"><Badge tone="slate">{optionLabel(EVIDENCE_CATEGORIES, e.category)}</Badge></TD>
                  <TD className="hidden lg:table-cell"><Link href={`/opportunities/${e.opportunityId}?tab=evidence`} className="text-ink-muted hover:text-ink">{truncate(e.opportunityTitle, 40)}</Link></TD>
                  <TD className="hidden text-xs text-ink-subtle md:table-cell">{formatDate(e.collectedAt)}</TD>
                  <TD className="text-right">{canWrite ? <Link href={`/evidence/${e.id}/edit`} className="text-xs text-ink-subtle hover:text-ink">Edit</Link> : null}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
