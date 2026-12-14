import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, Gavel, Pencil, Trash2 } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getVenture, monthlyProfit } from "@/lib/services/ventures";
import { listApprovals } from "@/lib/services/approvals";
import { listCostEvents } from "@/lib/services/finance";
import { listAuditLogs } from "@/lib/services/audit";
import { APPROVAL_TYPES, DOCUMENT_TYPES, PRODUCT_STAGES, optionLabel } from "@/lib/domain/constants";
import { formatDate, formatDateTime, formatNumber, formatUsd } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { KeyValue, PageHeader, TabNav, TextBlock } from "@/components/ui/misc";
import { ApprovalStatusBadge, VentureStatusBadge } from "@/components/status";
import { ActionForm } from "@/components/forms/action-form";
import { DocumentForm } from "../venture-forms";
import { addVentureDocumentAction, removeDocumentAction } from "../actions";
import { GTM_SECTIONS, GtmTab, type GtmSection } from "./gtm-tab";
import { BUILD_SECTIONS, BuildTab, type BuildSection } from "./build-tab";

export const metadata = { title: "Venture" };

const money = (v: number | null) => (v == null ? <span className="text-ink-subtle">Not reported</span> : <span className="tabular">{formatUsd(v)}</span>);

export default async function VenturePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; section?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const tab = sp.tab === "gtm" || sp.tab === "build" ? sp.tab : "overview";
  const section: GtmSection = GTM_SECTIONS.some((s) => s.key === sp.section) ? (sp.section as GtmSection) : "overview";
  const buildSection: BuildSection = BUILD_SECTIONS.some((s) => s.key === sp.section) ? (sp.section as BuildSection) : "overview";
  const ctx = await requireAuth();
  let data;
  try {
    data = await getVenture(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  const { venture: v, documents } = data;
  const [approvals, costs, activity] = await Promise.all([
    listApprovals(ctx, { ventureId: id }),
    listCostEvents(ctx, { ventureId: id, limit: 20 }),
    listAuditLogs(ctx, { entityType: "venture", entityId: id, pageSize: 30 }),
  ]);
  const canWrite = can(ctx.role, "venture.write");
  const canDocs = can(ctx.role, "research.write");

  return (
    <div>
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/ventures" className="hover:text-ink">Venture Portfolio</Link> / {v.name}</div>
      <PageHeader
        eyebrow={v.industry ?? "Venture"}
        title={v.name}
        description={v.description ?? undefined}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(ctx.role, "approval.request") ? <Button asChild variant="secondary" size="sm"><Link href={`/approvals/new?ventureId=${id}${v.status === "proposed" ? "&type=venture_creation" : "&type=budget_allocation"}`}><Gavel />Request approval</Link></Button> : null}
            {canWrite ? <Button asChild variant="secondary" size="sm"><Link href={`/ventures/${id}/edit`}><Pencil />Edit</Link></Button> : null}
          </div>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <VentureStatusBadge value={v.status} />
        <Badge tone="slate">{optionLabel(PRODUCT_STAGES, v.productStage)}</Badge>
        {v.website ? <a href={v.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs text-blue hover:underline">{v.website} <ExternalLink className="size-3" /></a> : null}
        {v.opportunityId ? <Link href={`/opportunities/${v.opportunityId}`} className="text-xs text-ink-muted hover:text-ink">From opportunity: {v.opportunityTitle}</Link> : null}
      </div>
      <TabNav
        active={tab}
        tabs={[
          { key: "overview", label: "Overview", href: `/ventures/${id}` },
          { key: "gtm", label: "GTM & revenue", href: `/ventures/${id}?tab=gtm` },
          { key: "build", label: "Build & launch", href: `/ventures/${id}?tab=build` },
        ]}
      />
      {tab === "build" ? <BuildTab ctx={ctx} ventureId={id} section={buildSection} /> : tab === "gtm" ? <GtmTab ctx={ctx} ventureId={id} section={section} /> : (
      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Reported metrics" description={v.metricsAsOf ? `As of ${formatDate(v.metricsAsOf)} · manually reported` : "Manually reported; nothing is inferred."} />
            <CardBody className="grid gap-5 sm:grid-cols-4">
              <KeyValue label="Monthly revenue">{money(v.monthlyRevenueUsd)}</KeyValue>
              <KeyValue label="Monthly operating cost">{money(v.monthlyOperatingCostUsd)}</KeyValue>
              <KeyValue label="Monthly profit">{money(monthlyProfit(v))}</KeyValue>
              <KeyValue label="Customers">{v.customerCount == null ? <span className="text-ink-subtle">Not reported</span> : formatNumber(v.customerCount)}</KeyValue>
              <KeyValue label="Launched">{v.launchedAt ? formatDate(v.launchedAt) : <span className="text-ink-subtle">Not launched</span>}</KeyValue>
              <KeyValue label="Tracked AI/tool cost (month)"><span className="tabular">{formatUsd(v.trackedCostThisMonthUsd)}</span></KeyValue>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Business" />
            <CardBody className="grid gap-5 sm:grid-cols-2">
              <KeyValue label="Business model"><TextBlock text={v.businessModel} /></KeyValue>
              <KeyValue label="Target customer"><TextBlock text={v.targetCustomer} /></KeyValue>
              <KeyValue label="Applicant legal entity">{v.legalEntityName ? <Link href="/funding?tab=entities" className="hover:underline">{v.legalEntityName}</Link> : <span className="text-ink-subtle">Not decided</span>}</KeyValue>
              <KeyValue label="Ownership & control"><TextBlock text={v.ownershipNotes} empty="Not recorded." /></KeyValue>
              <KeyValue label="Notes" className="sm:col-span-2"><TextBlock text={v.notes} /></KeyValue>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Cost events" description="Costs attributed to this venture." action={<Link href="/finance" className="text-xs text-ink-subtle hover:text-ink">Finance</Link>} />
            {costs.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No costs recorded for this venture.</p></CardBody> : (
              <ul className="divide-y divide-line text-sm">
                {costs.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-5 py-2.5">
                    <span className="text-ink">{c.description}</span>
                    {c.isEstimate ? <Badge tone="amber">Estimate</Badge> : null}
                    <span className="ml-auto tabular text-ink">{formatUsd(c.costUsd, { precise: true })}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Activity" />
            {activity.rows.length === 0 ? <CardBody><p className="text-sm text-ink-subtle">No activity.</p></CardBody> : (
              <ol className="divide-y divide-line">
                {activity.rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap gap-x-3 px-5 py-2.5 text-sm">
                    <span className="text-ink">{r.summary}</span>
                    <span className="ml-auto text-xs text-ink-subtle">{r.actorName ?? r.actorType} · {formatDateTime(r.createdAt)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <CardHeader title="Approvals" />
            <CardBody className="space-y-2">
              {approvals.length === 0 ? <p className="text-sm text-ink-subtle">No approvals linked.</p> : approvals.map((a) => (
                <Link key={a.id} href={`/approvals/${a.id}`} className="block rounded-md border border-line px-3 py-2 hover:bg-surface-2/40">
                  <div className="flex items-center justify-between gap-2"><span className="truncate text-sm text-ink">{a.title}</span><ApprovalStatusBadge value={a.status} /></div>
                  <p className="text-[11px] text-ink-subtle">{optionLabel(APPROVAL_TYPES, a.approvalType)}</p>
                </Link>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Documents" description={`${documents.length} linked`} />
            <CardBody className="space-y-4">
              {documents.length ? (
                <ul className="space-y-2">
                  {documents.map((d) => (
                    <li key={d.id} className="flex items-start gap-2 rounded-md border border-line px-3 py-2">
                      <div className="min-w-0 flex-1">
                        {d.url ? <a href={d.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sm text-blue hover:underline">{d.title}</a> : <span className="text-sm text-ink">{d.title}</span>}
                        <p className="text-[11px] text-ink-subtle">{optionLabel(DOCUMENT_TYPES, d.docType)}{d.description ? ` · ${d.description}` : ""}</p>
                      </div>
                      {canDocs ? (
                        <ActionForm action={removeDocumentAction.bind(null, d.id)} confirmMessage={`Remove "${d.title}"?`}>
                          <button type="submit" className="rounded p-1 text-ink-subtle hover:text-danger" aria-label={`Remove ${d.title}`}><Trash2 className="size-3.5" /></button>
                        </ActionForm>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {canDocs ? <DocumentForm action={addVentureDocumentAction.bind(null, id)} /> : null}
            </CardBody>
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
