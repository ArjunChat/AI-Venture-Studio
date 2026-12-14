import Link from "next/link";
import { Columns3, FileCheck2, Lightbulb, Plus, Rows3, Search } from "lucide-react";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { listCategories, listOpportunities, listTags, type OpportunityListItem } from "@/lib/services/opportunities";
import { OPPORTUNITY_STAGES, PIPELINE_STAGES, optionLabel } from "@/lib/domain/constants";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ScorePill, StageBadge } from "@/components/status";
import { timeAgo, truncate } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";
import { getPipelineSignals, type PipelineSignal } from "@/lib/services/intelligence";
import { PHASE_LABELS } from "@/lib/intelligence/discovery";

type Signals = Record<string, PipelineSignal>;
const GRADE_SHORT: Record<string, string> = { strong: "strong", moderate: "sourced", weak: "weak", speculative: "speculative", none: "none" };
const VALIDATION_LABEL: Record<string, string> = { none: "No validation", planned: "Validation planned", approved: "Validation approved", running: "Validating", completed: "Validated (results in)" };

export const metadata = { title: "Opportunity Pipeline" };

type SP = { q?: string; stage?: string; category?: string; tag?: string; archived?: string; view?: string; sort?: string };

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const ctx = await requireAuth();
  const view = sp.view === "table" || (sp.stage && sp.view !== "board") ? "table" : "board";
  const validStage = OPPORTUNITY_STAGES.some((s) => s.value === sp.stage) ? sp.stage : undefined;
  const [items, categories, tags] = await Promise.all([
    listOpportunities(ctx, {
      q: sp.q || undefined,
      stage: validStage,
      categoryId: categories_safe(sp.category),
      tag: sp.tag || undefined,
      includeArchived: sp.archived === "1",
      sort: (["updated", "created", "title", "score"] as const).find((s) => s === sp.sort),
    }),
    listCategories(ctx),
    listTags(ctx),
  ]);
  const signals = await getPipelineSignals(ctx, items.map((i) => i.id));
  const filtered = !!(sp.q || validStage || sp.category || sp.tag || sp.archived);
  const qs = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, val]) => val) as [string, string][]);
    return `/opportunities?${p.toString()}`;
  };

  return (
    <div>
      <PageHeader
        eyebrow="Opportunity Intelligence"
        title="Opportunity Pipeline"
        description="Every opportunity from first signal to venture creation. Stages after scoring are gated by human approval."
        actions={
          <>
            <div className="flex rounded-lg border border-line-strong p-0.5">
              <Link href={qs({ view: "board" })} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs", view === "board" ? "bg-surface-2 text-ink" : "text-ink-subtle hover:text-ink")}><Columns3 className="size-3.5" />Board</Link>
              <Link href={qs({ view: "table" })} className={cn("flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs", view === "table" ? "bg-surface-2 text-ink" : "text-ink-subtle hover:text-ink")}><Rows3 className="size-3.5" />Table</Link>
            </div>
            {can(ctx.role, "opportunity.write") ? <Button asChild variant="primary"><Link href="/opportunities/new"><Plus />New opportunity</Link></Button> : null}
          </>
        }
      />

      <form className="mb-5 grid gap-2 rounded-xl border border-line bg-surface/60 p-3 md:grid-cols-[1fr_170px_170px_150px_150px_auto]" role="search">
        <input type="hidden" name="view" value={view} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-subtle" />
          <Input name="q" defaultValue={sp.q} placeholder="Search title, problem, customer, pain points…" className="pl-9" aria-label="Search opportunities" />
        </div>
        <Select name="stage" defaultValue={validStage ?? ""} aria-label="Stage">
          <option value="">All active stages</option>
          {OPPORTUNITY_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Select name="category" defaultValue={sp.category ?? ""} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select name="tag" defaultValue={sp.tag ?? ""} aria-label="Tag">
          <option value="">All tags</option>
          {tags.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
        </Select>
        <Select name="sort" defaultValue={sp.sort ?? "updated"} aria-label="Sort">
          <option value="updated">Recently updated</option>
          <option value="created">Newest</option>
          <option value="score">Highest score</option>
          <option value="title">Title A–Z</option>
        </Select>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 whitespace-nowrap text-xs text-ink-muted">
            <input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === "1"} className="accent-[#4f8cff]" />Archived
          </label>
          <Button type="submit" size="md">Apply</Button>
          {filtered ? <Link href={`/opportunities?view=${view}`} className="text-xs text-ink-subtle hover:text-ink">Clear</Link> : null}
        </div>
      </form>

      {items.length === 0 ? (
        <EmptyState
          icon={<Lightbulb />}
          title={filtered ? "No opportunities match these filters" : "No opportunities yet"}
          description={filtered ? "Try clearing filters or searching for a different term." : "Capture a problem you've observed. Attach evidence, record assumptions, and score it before requesting approval."}
          action={!filtered && can(ctx.role, "opportunity.write") ? <Button asChild variant="primary"><Link href="/opportunities/new"><Plus />Capture opportunity</Link></Button> : null}
        />
      ) : view === "board" ? (
        <Board items={items} signals={signals} />
      ) : (
        <OpportunityTable items={items} signals={signals} />
      )}
    </div>
  );
}

function categories_safe(v?: string) {
  return v && /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
}

function Board({ items, signals }: { items: OpportunityListItem[]; signals: Signals }) {
  const columns = PIPELINE_STAGES.map((stage) => ({ stage, items: items.filter((i) => i.stage === stage) }));
  const other = items.filter((i) => !PIPELINE_STAGES.includes(i.stage));
  return (
    <>
      <div className="-mx-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        <div className="grid min-w-max auto-cols-[272px] grid-flow-col gap-3">
          {columns.map((col) => (
            <section key={col.stage} className="flex flex-col rounded-xl border border-line bg-surface/50" aria-label={optionLabel(OPPORTUNITY_STAGES, col.stage)}>
              <header className="flex items-center justify-between border-b border-line px-3 py-2.5">
                <span className="text-xs font-medium text-ink-muted">{optionLabel(OPPORTUNITY_STAGES, col.stage)}</span>
                <span className="tabular rounded bg-surface-2 px-1.5 text-[11px] text-ink-subtle">{col.items.length}</span>
              </header>
              <div className="flex min-h-32 flex-col gap-2 p-2">
                {col.items.map((o) => <OpportunityCard key={o.id} o={o} signal={signals[o.id]} />)}
                {col.items.length === 0 ? <p className="px-2 py-6 text-center text-[11px] text-ink-subtle/70">Empty</p> : null}
              </div>
            </section>
          ))}
        </div>
      </div>
      {other.length ? (
        <div className="mt-4">
          <p className="mb-2 text-xs font-medium text-ink-muted">Rejected & archived</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{other.map((o) => <OpportunityCard key={o.id} o={o} signal={signals[o.id]} />)}</div>
        </div>
      ) : null}
    </>
  );
}

function OpportunityCard({ o, signal }: { o: OpportunityListItem; signal?: PipelineSignal }) {
  return (
    <Link href={`/opportunities/${o.id}`} className="group block rounded-lg border border-line bg-surface-2/60 p-3 transition-colors hover:border-line-strong hover:bg-elevated">
      <p className="text-[13px] font-medium leading-snug text-ink group-hover:text-white">{o.title}</p>
      {o.summary ? <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink-subtle">{o.summary}</p> : null}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {o.categoryName ? <Badge tone="violet">{o.categoryName}</Badge> : null}
        {o.tags.slice(0, 2).map((t) => <Badge key={t}>{t}</Badge>)}
        {!["inbox", "initial_research", "problem_validation", "market_validation", "opportunity_scored", "awaiting_approval", "approved", "venture_creation"].includes(o.stage) ? <StageBadge value={o.stage} /> : null}
      </div>
      <div className="mt-2.5 flex items-center justify-between border-t border-line pt-2">
        <ScorePill score={o.weightedScore} scored={o.scoredCount} total={o.activeDimensionCount} />
        <span className="flex items-center gap-1 text-[11px] text-ink-subtle" title="Evidence (verified / total)"><FileCheck2 className="size-3" />{o.verifiedEvidenceCount}/{o.evidenceCount}</span>
      </div>
      {signal ? <SignalLine s={signal} /> : null}
    </Link>
  );
}

function OpportunityTable({ items, signals }: { items: OpportunityListItem[]; signals: Signals }) {
  return (
    <Card>
      <Table>
        <THead>
          <TR className="hover:bg-transparent">
            <TH>Opportunity</TH><TH>Stage</TH><TH>Category</TH><TH>Score</TH><TH>Evaluation</TH><TH>Evidence</TH><TH>Validation</TH><TH>Next action</TH><TH>Updated</TH>
          </TR>
        </THead>
        <TBody>
          {items.map((o) => (
            <TR key={o.id}>
              <TD className="max-w-sm">
                <Link href={`/opportunities/${o.id}`} className="font-medium text-ink hover:text-blue">{o.title}</Link>
                {o.summary ? <p className="text-xs text-ink-subtle">{truncate(o.summary, 90)}</p> : null}
              </TD>
              <TD><StageBadge value={o.stage} /></TD>
              <TD>{o.categoryName ?? <span className="text-ink-subtle">—</span>}</TD>
              <TD><ScorePill score={o.weightedScore} scored={o.scoredCount} total={o.activeDimensionCount} /></TD>
              <TD><ScorePill score={signals[o.id]?.evaluationScore ?? null} /></TD>
              <TD className="tabular text-xs"><span className="text-positive">{o.verifiedEvidenceCount}</span> verified / {o.evidenceCount}{signals[o.id] ? <span className="block text-ink-subtle">quality: {GRADE_SHORT[signals[o.id].evidenceGrade]}</span> : null}</TD>
              <TD className="whitespace-nowrap text-xs">{signals[o.id] ? VALIDATION_LABEL[signals[o.id].validationStatus] : "—"}</TD>
              <TD className="max-w-48 text-xs">{signals[o.id]?.nextAction ?? "Human decision"}<span className="block text-ink-subtle">{signals[o.id] ? `${PHASE_LABELS[signals[o.id].phase]} · ${signals[o.id].completedSteps}/${signals[o.id].totalSteps}` : null}</span></TD>
              <TD className="whitespace-nowrap text-xs">{timeAgo(o.updatedAt)}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </Card>
  );
}

function SignalLine({ s }: { s: PipelineSignal }) {
  return (
    <div className="mt-2 space-y-1 text-[11px] text-ink-subtle">
      <div className="flex items-center justify-between gap-2">
        <span>{PHASE_LABELS[s.phase]} · {s.completedSteps}/{s.totalSteps}</span>
        <span title="Venture evaluation (14 criteria)">{s.evaluationScore != null ? `Eval ${s.evaluationScore.toFixed(1)}` : "Not evaluated"}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span>Evidence: {GRADE_SHORT[s.evidenceGrade]}</span>
        <span>{VALIDATION_LABEL[s.validationStatus]}</span>
      </div>
      {s.nextAction ? <p className="truncate text-ink-muted" title={s.nextAction}>Next: {s.nextAction}</p> : null}
    </div>
  );
}
