import Link from "next/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getResearchDocument } from "@/lib/services/evidence";
import { RESEARCH_DOC_TYPES, optionLabel } from "@/lib/domain/constants";
import { formatDateTime } from "@/lib/utils/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { DocStatusBadge } from "@/components/status";

export const metadata = { title: "Research document" };

export default async function ResearchDocPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let doc;
  try {
    doc = await getResearchDocument(ctx, id);
  } catch (e) {
    if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound();
    throw e;
  }
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3 text-xs text-ink-subtle"><Link href="/research" className="hover:text-ink">Research Workspace</Link> / Document</div>
      <PageHeader
        eyebrow={optionLabel(RESEARCH_DOC_TYPES, doc.docType)}
        title={doc.title}
        description={doc.opportunityId ? <>Linked to <Link className="text-blue hover:underline" href={`/opportunities/${doc.opportunityId}?tab=research`}>{doc.opportunityTitle}</Link></> : "Not linked to an opportunity"}
        actions={can(ctx.role, "research.write") ? <Button asChild variant="secondary"><Link href={`/research/${id}/edit`}><Pencil />Edit</Link></Button> : null}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-ink-subtle">
        <DocStatusBadge value={doc.status} />
        <Badge tone="slate">{doc.authorName ?? "Unknown author"}</Badge>
        <span>Updated {formatDateTime(doc.updatedAt)}</span>
      </div>
      <Card>
        <CardBody>
          {doc.content.trim() ? (
            <div className="whitespace-pre-wrap text-[15px] leading-7 text-ink-muted">{doc.content}</div>
          ) : (
            <p className="text-sm text-ink-subtle">This document is empty.</p>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
