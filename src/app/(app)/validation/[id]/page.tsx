import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";
import { getCandidateValidation } from "@/lib/services/validation";
import { VALIDATION_EXPERIMENT_TYPES, APPROVAL_GATE_LABELS } from "@/lib/customer-validation/experiments";
import {
  AUTHORITY, BUDGET, COMMERCIAL_KINDS, COMMERCIAL_LABELS, COMMITMENT_KINDS, COMPETITOR_CATEGORIES, COMPETITOR_CATEGORY_LABELS, FREQUENCY, PROBLEM_CONFIRMATION, URGENCY,
  VALIDATION_OUTCOMES, VALIDATION_OUTCOME_LABELS,
} from "@/lib/customer-validation/types";
import { formatDateTime } from "@/lib/utils/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Callout, KeyValue, PageHeader, TabNav } from "@/components/ui/misc";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton } from "../../discovery/forms";
import { FieldsForm } from "../forms";
import {
  createExperimentAction, decideValidationAction, deleteContactAction, recordCommercialAction, recordInterviewAction, recordOutcomeAction, regenerateProgrammeAction,
  requestExperimentApprovalAction, requestReviewAction, saveCompetitorAction, updateExperimentAction, verifyCommercialAction,
} from "../actions";
import { CLASS_LABEL, CLASS_TONE, READINESS_LABEL, READINESS_TONE, SOURCE_LABEL, STATUS_LABEL, STATUS_TONE, VALIDATION_TABS, human } from "../shared";

export const metadata = { title: "Opportunity validation" };
export const dynamic = "force-dynamic";

const opts = <T extends string>(xs: readonly T[], label: (x: T) => string = human) => xs.map((x) => ({ value: x, label: label(x) }));
const usd = (n: number | null | undefined) => (n == null ? "—" : `$${Math.round(n).toLocaleString("en-US")}`);
const SECTIONS = [["evidence", "Evidence"], ["customers", "Customers"], ["wtp", "Willingness to pay"], ["competition", "Competition"], ["experiments", "Experiments"], ["selection", "Selection score"], ["decisions", "Decisions"]] as const;

export default async function CandidateValidationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAuth();
  let data;
  try { data = await getCandidateValidation(ctx, id); } catch (e) { if (e instanceof AppError && (e.code === "not_found" || e.code === "validation")) notFound(); throw e; }
  const { candidate: c, review, programme, interviews, commercial, entries, experiments, wtp, competition, score, decisions, interviewsWithContact, nextExperiments } = data;
  const analyst = can(ctx.role, "research.write");
  const admin = can(ctx.role, "approval.decide");
  const active = c.validationStatus === "under_validation";
  const contacts = new Set(interviewsWithContact ?? []);

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Validation Workspace" title={c.title}
        description={c.problem ?? undefined}
        actions={<div className="flex flex-wrap items-center gap-2">
          {c.validationStatus ? <Badge tone={STATUS_TONE[c.validationStatus]}>{STATUS_LABEL[c.validationStatus]}</Badge> : <Badge>Not in validation</Badge>}
          <Badge tone={READINESS_TONE[score.readiness]}>{READINESS_LABEL[score.readiness]}</Badge>
          <Link href={`/discovery/candidates/${c.id}`} className="text-sm text-gold">Assessment →</Link>
        </div>} />
      <TabNav active="overview" tabs={VALIDATION_TABS} />
      <nav className="flex flex-wrap gap-3 text-sm" aria-label="Sections">{SECTIONS.map(([k, l]) => <a key={k} href={`#${k}`} className="text-ink-subtle hover:text-gold">{l}</a>)}</nav>

      {!review.firstHandEvidence ? (
        <Callout tone="warning" title="No first-hand evidence yet">{review.note}</Callout>
      ) : null}

      {analyst && c.validationStatus ? (
        <Card>
          <CardHeader title="Agent review" description="The Opportunity analyst delegates to seven validation specialists on the background worker. Read and draft only; deterministic and $0 unless model reasoning is allowed by your AI controls." />
          <CardBody className="flex flex-wrap gap-3">
            <ActionButton action={requestReviewAction.bind(null, c.id)} label="Queue validation review" pendingLabel="Queuing…" />
            <ActionButton action={regenerateProgrammeAction.bind(null, c.id)} label="New programme version" pendingLabel="Preparing…" />
            <Link href="/agents" className="self-center text-sm text-gold">Missions →</Link>
          </CardBody>
        </Card>
      ) : null}

      {/* ---------------- Evidence ---------------- */}
      <Card id="evidence" data-testid="evidence-review">
        <CardHeader title="Evidence review" description={`${review.items.length} item(s); ${review.independentPublicSources} independent public source(s); copies of one source count once.`} />
        <CardBody className="space-y-4">
          <Table>
            <THead><TR><TH>Claim</TH><TH>Classification</TH><TH>Independent sources</TH><TH>What would strengthen it</TH></TR></THead>
            <TBody>
              {review.claims.map((x) => (
                <TR key={x.key}>
                  <TD><div className="text-sm text-ink">{x.statement}</div><div className="text-xs text-ink-subtle">{x.basis}</div></TD>
                  <TD><Badge tone={CLASS_TONE[x.classification]}>{CLASS_LABEL[x.classification]}</Badge></TD>
                  <TD>{x.independentSources}</TD>
                  <TD className="text-xs text-ink-subtle">{x.toStrengthen ?? "—"}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="grid gap-4 md:grid-cols-3 text-sm">
            <div><h4 className="font-medium text-ink">Conflicts</h4>{review.conflicts.length ? <ul className="mt-1 space-y-1">{review.conflicts.map((x) => <li key={x.key}><Badge tone={x.blocking ? "red" : "amber"}>{x.blocking ? "Blocking" : "Conflict"}</Badge> {x.topic}<div className="text-xs text-ink-subtle">{x.positions.join(" · ")}</div></li>)}</ul> : <p className="text-ink-subtle">None detected.</p>}</div>
            <div><h4 className="font-medium text-ink">Duplicates and stale items</h4><p className="text-ink-subtle">{review.duplicates.length} duplicate(s) counted once; {review.stale.length} stale item(s).</p></div>
            <div><h4 className="font-medium text-ink">Unsupported claims</h4>{review.unsupported.length ? <ul className="mt-1 list-disc pl-4 text-ink-subtle">{review.unsupported.slice(0, 6).map((u) => <li key={u.key}>{u.statement} <span className="text-xs">({u.reason})</span></li>)}</ul> : <p className="text-ink-subtle">None.</p>}</div>
          </div>
        </CardBody>
      </Card>

      {/* ---------------- Customers ---------------- */}
      <div id="customers" className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Ideal customer profile" description={data.programmeMeta ? `Programme v${data.programmeMeta.version} · ${formatDateTime(data.programmeMeta.createdAt)}` : "Draft (not stored until validation starts)"} />
          <CardBody>
            {programme ? (
              <dl className="grid gap-3 sm:grid-cols-2" data-testid="icp">
                {Object.entries(programme.icp).map(([k, f]) => Array.isArray(f) ? (
                  <KeyValue key={k} label="Segments">
                    {f.length ? f.map((x) => <div key={x.label}>{x.label}{x.establishments != null ? ` — ${x.establishments.toLocaleString("en-US")} establishments` : ""} <Badge tone={x.basis === "fact" ? "green" : "neutral"}>{x.basis}</Badge></div>) : "Unknown"}
                  </KeyValue>
                ) : (
                  <KeyValue key={k} label={human(k.replace(/([A-Z])/g, "_$1").toLowerCase())}>
                    <span>{f.value ?? "Unknown"}</span> <Badge tone={f.basis === "fact" ? "green" : f.basis === "assumption" ? "violet" : "neutral"}>{f.basis}</Badge>
                    {f.validateBy ? <div className="text-xs text-ink-subtle">Validate: {f.validateBy}</div> : null}
                  </KeyValue>
                ))}
              </dl>
            ) : <p className="text-sm text-ink-subtle">No discovery intelligence.</p>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Problem hypotheses" description="All untested until interviews and experiments say otherwise." />
          <CardBody>
            <ul className="space-y-2 text-sm">{programme?.hypotheses.map((h) => <li key={h.key}><span className="font-medium text-ink">{h.label}:</span> {h.statement} <Badge tone="gold">{h.status}</Badge></li>)}</ul>
          </CardBody>
        </Card>
      </div>

      {programme ? (
        <Card>
          <CardHeader title={`Interview guide (${programme.questions.length} non-leading questions)`} description={programme.sampleSize.rationale} />
          <CardBody>
            <ol className="list-decimal space-y-1 pl-5 text-sm" data-testid="interview-questions">{programme.questions.map((q) => <li key={q.n}>{q.question} <span className="text-xs text-ink-subtle">— listen for: {q.listenFor}</span></li>)}</ol>
            <ul className="mt-3 list-disc pl-5 text-xs text-ink-subtle">{programme.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </CardBody>
        </Card>
      ) : null}

      <Card data-testid="interviews">
        <CardHeader title={`Interviews (${interviews.length}, ${new Set(interviews.map((i) => i.accountLabel.toLowerCase())).size} accounts)`} description="Recorded by the person who held them. Account labels only; contact details are stored separately and only admins can see them." />
        <CardBody className="space-y-4">
          {interviews.length ? (
            <Table>
              <THead><TR><TH>Date</TH><TH>Account · role</TH><TH>Problem</TH><TH>Frequency</TH><TH>Spend / yr</TH><TH>Budget · authority</TH>{admin ? <TH>Contact</TH> : null}</TR></THead>
              <TBody>
                {interviews.map((i) => (
                  <TR key={i.id}>
                    <TD className="text-xs">{i.interviewDate}</TD>
                    <TD>{i.accountLabel}<div className="text-xs text-ink-subtle">{i.intervieweeRole}{i.segment ? ` · ${i.segment}` : ""}</div></TD>
                    <TD><Badge tone={i.problemConfirmed === "confirmed" ? "green" : i.problemConfirmed === "not_confirmed" ? "red" : "amber"}>{human(i.problemConfirmed)}</Badge></TD>
                    <TD>{human(i.frequency)}</TD>
                    <TD>{usd(i.existingSpendUsdPerYear)}</TD>
                    <TD className="text-xs">{human(i.budget)} · {human(i.authority)}</TD>
                    {admin ? <TD>{contacts.has(i.id) ? <ActionButton action={deleteContactAction.bind(null, i.id)} label="Delete contact" pendingLabel="Deleting…" /> : <span className="text-xs text-ink-subtle">None</span>}</TD> : null}
                  </TR>
                ))}
              </TBody>
            </Table>
          ) : <p className="text-sm text-ink-subtle">No interview recorded. Interviews are held by a person; VentureOS never contacts anyone.</p>}
          {analyst && active ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">Record an interview you held</summary>
              <div className="mt-3">
                <FieldsForm action={recordInterviewAction.bind(null, c.id)} testId="interview-form" submit="Record interview" pendingLabel="Recording…" fields={[
                  { name: "interviewDate", label: "Date", type: "date", required: true, half: true, defaultValue: new Date().toISOString().slice(0, 10) },
                  { name: "accountLabel", label: "Account label", required: true, half: true, placeholder: "e.g. Broker A (no names)", hint: "A label you can map back offline; not the company's name." },
                  { name: "intervieweeRole", label: "Interviewee role", required: true, half: true, placeholder: "e.g. Operations lead" },
                  { name: "segment", label: "Segment", half: true },
                  { name: "companySize", label: "Company size", half: true },
                  { name: "problemConfirmed", label: "Problem confirmed?", type: "select", required: true, half: true, options: opts(PROBLEM_CONFIRMATION) },
                  { name: "frequency", label: "Frequency", type: "select", half: true, options: opts(FREQUENCY) },
                  { name: "urgency", label: "Urgency", type: "select", half: true, options: opts(URGENCY) },
                  { name: "budget", label: "Budget", type: "select", half: true, options: opts(BUDGET) },
                  { name: "authority", label: "Purchasing authority", type: "select", half: true, options: opts(AUTHORITY) },
                  { name: "existingSpendUsdPerYear", label: "Existing spend (USD / year)", type: "number", half: true, hint: "Only what they said." },
                  { name: "problemCostUsdPerYear", label: "Cost of the problem (USD / year)", type: "number", half: true },
                  { name: "currentSolution", label: "Current solution or workaround", type: "textarea", rows: 2 },
                  { name: "statements", label: "Key statements", type: "textarea", hint: "One per line, in their words." },
                  { name: "objections", label: "Objections", type: "textarea", rows: 2, hint: "One per line." },
                  { name: "followUp", label: "Follow-up", type: "textarea", rows: 2 },
                  { name: "attachments", label: "Attachments", type: "textarea", rows: 2, hint: "One per line: label | https link (optional)." },
                  ...(admin ? [
                    { name: "contactName", label: "Contact name (admin only)", half: true },
                    { name: "contactEmail", label: "Contact email (admin only)", half: true },
                    { name: "organizationName", label: "Organization (admin only)", half: true },
                    { name: "consent", label: "The interviewee consented to storing these contact details", type: "checkbox" as const },
                  ] : []),
                ]} />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      {/* ---------------- Willingness to pay ---------------- */}
      <Card id="wtp" data-testid="wtp">
        <CardHeader title="Willingness to pay" description={wtp.summary} action={<Badge tone={wtp.strength === "paid" || wtp.strength === "committed" ? "green" : wtp.strength === "stated" ? "amber" : "neutral"}>{human(wtp.strength)}</Badge>} />
        <CardBody className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Table>
              <THead><TR><TH>Evidence</TH><TH>Records</TH><TH>Accounts</TH><TH>Total as recorded</TH></TR></THead>
              <TBody>{wtp.ladder.map((l) => <TR key={l.kind}><TD>{l.label}{l.commitment ? <Badge tone="gold" className="ml-2">commitment</Badge> : null}</TD><TD>{l.records}</TD><TD>{l.accounts}</TD><TD>{usd(l.amountUsd)}</TD></TR>)}</TBody>
            </Table>
            <dl className="grid gap-2 text-sm">
              {wtp.factors.map((f) => <KeyValue key={f.key} label={f.label}>{f.value ?? "Unknown"} <span className="text-xs text-ink-subtle">({f.strength}) {f.basis}</span></KeyValue>)}
              <KeyValue label="Committed (annualised)">{usd(wtp.committedUsdPerYear)}</KeyValue>
              <KeyValue label="Money received (verified)">{usd(wtp.paidUsd)}</KeyValue>
            </dl>
          </div>
          <ul className="list-disc pl-5 text-xs text-ink-subtle">{wtp.caveats.map((x, i) => <li key={i}>{x}</li>)}</ul>
          {commercial.length ? (
            <Table>
              <THead><TR><TH>Kind</TH><TH>Account</TH><TH>Amount</TH><TH>Reference</TH><TH>Verified</TH></TR></THead>
              <TBody>{commercial.map((k) => (
                <TR key={k.id}>
                  <TD>{COMMERCIAL_LABELS[k.kind]}<div className="text-xs text-ink-subtle">{k.description}</div></TD><TD>{k.accountLabel}</TD>
                  <TD>{k.amountUsd != null ? `${usd(k.amountUsd)} ${human(k.period)}` : "—"}</TD><TD className="text-xs">{k.reference ?? "—"}</TD>
                  <TD>{k.verified ? <Badge tone="green">verified</Badge> : admin && k.reference ? <ActionButton action={verifyCommercialAction.bind(null, k.id)} label="Verify" pendingLabel="Verifying…" /> : <span className="text-xs text-ink-subtle">no</span>}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : null}
          {analyst && c.validationStatus && c.validationStatus !== "rejected" ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">Record commercial evidence</summary>
              <div className="mt-3">
                <FieldsForm action={recordCommercialAction.bind(null, c.id)} testId="commercial-form" submit="Record" pendingLabel="Recording…"
                  note={`Letters of intent, agreements, deposits and revenue are recorded by an admin with a document reference${admin ? "" : " (you are not an admin)"}. Nothing is invoiced or charged.`}
                  fields={[
                    { name: "kind", label: "Kind", type: "select", required: true, half: true, options: COMMERCIAL_KINDS.filter((k) => admin || !COMMITMENT_KINDS.includes(k)).map((k) => ({ value: k, label: COMMERCIAL_LABELS[k] })) },
                    { name: "accountLabel", label: "Account label", required: true, half: true },
                    { name: "amountUsd", label: "Amount (USD)", type: "number", half: true },
                    { name: "period", label: "Period", type: "select", half: true, options: [{ value: "", label: "—" }, { value: "monthly", label: "Monthly" }, { value: "annual", label: "Annual" }, { value: "one_time", label: "One time" }] },
                    { name: "description", label: "What exactly was said or signed", type: "textarea", required: true, rows: 2 },
                    { name: "reference", label: "Document reference", hint: "Required for commitments; where the signed document is kept. Do not paste the document." },
                  ]} />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      {/* ---------------- Competition ---------------- */}
      <Card id="competition" data-testid="competition">
        <CardHeader title="Competitive validation" description={`${competition.intensity.band} intensity — ${competition.intensity.basis}`} />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">{competition.byCategory.map((b) => <Badge key={b.category} tone={b.count ? "blue" : "neutral"}>{b.label}: {b.count}</Badge>)}</div>
          {competition.cards.length ? (
            <Table>
              <THead><TR><TH>Alternative</TH><TH>Category</TH><TH>Pricing</TH><TH>Unknown</TH></TR></THead>
              <TBody>{competition.cards.map((x) => (
                <TR key={x.name}>
                  <TD>{x.name}<div className="text-xs text-ink-subtle">{x.origin === "recorded_by_person" ? "Recorded by a person" : "Named in sources"}</div></TD>
                  <TD>{COMPETITOR_CATEGORY_LABELS[x.category]}</TD>
                  <TD className="text-xs">{x.pricing ? <>{x.pricing.statement}{x.pricing.sourceUrl ? <> · <a className="text-gold" href={x.pricing.sourceUrl} rel="noopener noreferrer nofollow" target="_blank">source</a></> : null}</> : "Unknown"}</TD>
                  <TD className="text-xs text-ink-subtle">{x.unknown.map(human).join(", ") || "—"}</TD>
                </TR>
              ))}</TBody>
            </Table>
          ) : <p className="text-sm text-ink-subtle">No alternative recorded.</p>}
          {competition.differentiation.length ? <ul className="list-disc pl-5 text-sm">{competition.differentiation.map((d, i) => <li key={i}>{d.opportunity} <span className="text-xs text-ink-subtle">({d.basis})</span></li>)}</ul> : null}
          {analyst ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">Record an alternative ({entries.length} recorded)</summary>
              <div className="mt-3">
                <FieldsForm action={saveCompetitorAction.bind(null, c.id)} testId="competitor-form" submit="Save" pendingLabel="Saving…" fields={[
                  { name: "name", label: "Name", required: true, half: true },
                  { name: "category", label: "Category", type: "select", required: true, half: true, options: opts(COMPETITOR_CATEGORIES, (k) => COMPETITOR_CATEGORY_LABELS[k]) },
                  { name: "product", label: "Product", half: true }, { name: "targetCustomer", label: "Target customer", half: true },
                  { name: "pricing", label: "Pricing (as published)", half: true }, { name: "pricingSourceUrl", label: "Pricing source (https)", half: true, hint: "Required with a price. Never estimate one." },
                  { name: "positioning", label: "Positioning", half: true }, { name: "distribution", label: "Distribution", half: true },
                  { name: "strengths", label: "Strengths", type: "textarea", rows: 2, half: true }, { name: "weaknesses", label: "Weaknesses", type: "textarea", rows: 2, half: true },
                  { name: "complaints", label: "Customer complaints", type: "textarea", rows: 2 }, { name: "sources", label: "Source links (https, space-separated)" },
                ]} />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      {/* ---------------- Experiments ---------------- */}
      <Card id="experiments" data-testid="experiments">
        <CardHeader title="Experiments" description={`Prepared here at $0 by default. Contacting people, publishing, spending, commitments and personal data need an approved approval before an experiment can run. Suggested next: ${nextExperiments.map(human).join(", ") || "—"}.`} />
        <CardBody className="space-y-4">
          {experiments.map((x) => {
            const gates = ([["needsExternalContact", "external_communication"], ["needsPublishing", "publishing"], ["needsSpending", "spending"], ["needsCommitment", "commercial_commitment"], ["needsPersonalData", "personal_data"]] as const).filter(([k]) => x[k]).map(([, g]) => g);
            return (
              <div key={x.id as string} className="rounded-lg border border-line p-3 text-sm" data-testid="experiment">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">{x.title}</span><Badge>{human(x.type)}</Badge><Badge tone={x.status === "completed" ? "green" : x.status === "running" ? "blue" : "neutral"}>{x.status}</Badge>
                  {x.outcome ? <Badge tone={x.outcome === "supported" ? "green" : x.outcome === "refuted" ? "red" : "amber"}>{x.outcome}</Badge> : null}
                  {x.approvalStatus ? <Badge tone={x.approvalStatus === "approved" ? "green" : "gold"}>approval {String(x.approvalStatus)}</Badge> : null}
                  <span className="text-xs text-ink-subtle">≤ {usd(x.estCostMaxUsd as number)} · {x.durationDays as number} days · sample {x.sampleSize as number ?? "—"}</span>
                </div>
                <p className="mt-1 text-ink-subtle">{x.hypothesis}</p>
                <div className="mt-1 grid gap-1 text-xs sm:grid-cols-2"><div>Success: {x.successCriteria as string}</div><div>Failure: {x.failureCriteria as string}</div></div>
                {gates.length ? <p className="mt-1 text-xs">Needs approval: {gates.map((g) => APPROVAL_GATE_LABELS[g]).join("; ")}</p> : <p className="mt-1 text-xs text-ink-subtle">No approval gate.</p>}
                {x.results ? <p className="mt-1 text-xs"><span className="font-medium">Results:</span> {x.results as string}{x.conclusion ? <> · <span className="font-medium">Conclusion:</span> {x.conclusion as string}</> : null}</p> : null}
                {analyst && x.status !== "completed" && x.status !== "cancelled" ? (
                  <div className="mt-2 flex flex-wrap gap-3">
                    {gates.length && x.status === "planned" && x.approvalStatus !== "pending" && x.approvalStatus !== "approved" ? <ActionButton action={requestExperimentApprovalAction.bind(null, x.id as string)} label="Request approval" pendingLabel="Requesting…" /> : null}
                    <details><summary className="cursor-pointer text-xs text-gold">Update status / record results</summary>
                      <div className="mt-2 w-full min-w-[18rem]">
                        <FieldsForm action={updateExperimentAction.bind(null, x.id as string)} testId="experiment-update" submit="Save" pendingLabel="Saving…" variant="secondary" fields={[
                          { name: "status", label: "Status", type: "select", half: true, defaultValue: x.status as string, options: ["planned", "approved", "running", "completed", "cancelled"].map((s) => ({ value: s, label: s })) },
                          { name: "outcome", label: "Outcome (when completed)", type: "select", half: true, options: [{ value: "", label: "—" }, { value: "supported", label: "Supported" }, { value: "refuted", label: "Refuted" }, { value: "inconclusive", label: "Inconclusive" }] },
                          { name: "results", label: "What actually happened", type: "textarea", rows: 2 },
                          { name: "conclusion", label: "Conclusion", type: "textarea", rows: 2 },
                        ]} />
                      </div>
                    </details>
                  </div>
                ) : null}
              </div>
            );
          })}
          {!experiments.length ? <p className="text-sm text-ink-subtle">No experiment prepared.</p> : null}
          {analyst && active ? (
            <details className="rounded-lg border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium text-ink">Prepare an experiment</summary>
              <div className="mt-3">
                <FieldsForm action={createExperimentAction.bind(null, c.id)} testId="experiment-form" submit="Prepare experiment" pendingLabel="Preparing…" fields={[
                  { name: "type", label: "Type", type: "select", required: true, half: true, defaultValue: nextExperiments[0], options: VALIDATION_EXPERIMENT_TYPES.map((t) => ({ value: t.value, label: t.label })) },
                  { name: "segment", label: "Segment", half: true, placeholder: "Defaults to the target customer" },
                  { name: "title", label: "Title (optional)", half: true }, { name: "estCostMaxUsd", label: "Maximum cost (USD)", type: "number", half: true, defaultValue: 0, hint: "Default $0. Any cost needs a spending approval." },
                  { name: "hypothesis", label: "Hypothesis (optional; the builder writes one)", type: "textarea", rows: 2 },
                ]} />
              </div>
            </details>
          ) : null}
        </CardBody>
      </Card>

      {/* ---------------- Selection score ---------------- */}
      <Card id="selection" data-testid="selection-score">
        <CardHeader title="Selection score" description={`${score.profile.replace(/_/g, " ")} weights · ${score.coverage.scored}/${score.coverage.total} criteria scored, ${score.coverage.firstHand} from first-hand evidence${score.weighted == null ? " · no weighted score below 9 criteria" : ` · weighted ${score.weighted}/5`}`} />
        <CardBody className="space-y-4">
          <ul className="grid gap-2 sm:grid-cols-2 text-sm" data-testid="gates">{score.gates.map((g) => <li key={g.key}><Badge tone={g.met ? "green" : "red"}>{g.met ? "Met" : "Not met"}</Badge> {g.label} <span className="text-xs text-ink-subtle">({g.detail})</span></li>)}</ul>
          <Table>
            <THead><TR><TH>Criterion</TH><TH>Score (1–5)</TH><TH>Weight</TH><TH>Source</TH><TH>Basis</TH></TR></THead>
            <TBody>{score.criteria.map((x) => <TR key={x.key}><TD>{x.label}</TD><TD>{x.score ?? "—"}</TD><TD>{x.weight}</TD><TD><Badge tone={x.source === "first_hand" ? "green" : x.source === "unknown" ? "neutral" : x.source === "heuristic" ? "violet" : "blue"}>{SOURCE_LABEL[x.source]}</Badge></TD><TD className="text-xs text-ink-subtle">{x.basis}</TD></TR>)}</TBody>
          </Table>
        </CardBody>
      </Card>

      {/* ---------------- Decisions ---------------- */}
      <div id="decisions" className="grid gap-6 lg:grid-cols-2">
        <Card data-testid="decisions">
          <CardHeader title="Decision history" description="Append-only. The latest decision is the current status." />
          <CardBody>
            {decisions.length ? <ul className="space-y-2 text-sm">{decisions.map((d) => <li key={d.id}><Badge>{human(d.decision)}</Badge> {d.fromStatus ? `${human(d.fromStatus)} → ` : ""}{human(d.toStatus)} · {d.by ?? "—"} · {formatDateTime(d.createdAt)}<div className="text-xs text-ink-subtle">{d.reason}</div></li>)}</ul> : <p className="text-sm text-ink-subtle">Not in validation.</p>}
          </CardBody>
        </Card>
        {c.validationStatus && analyst ? (
          <Card>
            <CardHeader title="Decide" description="Pause: analyst. Resume, ready for selection and reject: admin. A pilot is selected from the comparison page." />
            <CardBody className="space-y-4">
              <FieldsForm action={decideValidationAction.bind(null, c.id)} testId="decision-form" submit="Record decision" pendingLabel="Recording…" variant="secondary" fields={[
                { name: "decision", label: "Decision", type: "select", required: true, options: [
                  ...(c.validationStatus === "under_validation" ? [{ value: "pause", label: "Pause" }] : []),
                  ...(admin && c.validationStatus === "under_validation" ? [{ value: "ready_for_selection", label: "Ready for selection" }] : []),
                  ...(admin && ["paused", "ready_for_selection", "rejected"].includes(c.validationStatus) ? [{ value: "resume", label: "Resume validation" }] : []),
                  ...(admin && ["under_validation", "paused", "ready_for_selection"].includes(c.validationStatus) ? [{ value: "reject", label: "Reject" }] : []),
                ] },
                { name: "reason", label: "Reason", type: "textarea", required: true, rows: 2 },
              ]} />
              {admin ? (
                <FieldsForm action={recordOutcomeAction.bind(null, c.id)} testId="outcome-form" submit="Record outcome" pendingLabel="Recording…" variant="secondary"
                  note="Outcomes feed the selection-weight learning (proposals need at least 12 outcomes and an admin's approval)." fields={[
                    { name: "outcome", label: "Validation outcome", type: "select", required: true, options: VALIDATION_OUTCOMES.map((o) => ({ value: o, label: VALIDATION_OUTCOME_LABELS[o] })) },
                    { name: "reason", label: "What showed it", type: "textarea", required: true, rows: 2 },
                  ]} />
              ) : null}
            </CardBody>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
