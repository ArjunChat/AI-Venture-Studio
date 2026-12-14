"use client";

/**
 * Client forms for the Intelligence Engine. Each form posts to a server
 * action that validates with the same zod schemas the API uses.
 */
import { useActionState, useState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { RESEARCH_DIMENSIONS } from "@/lib/research/types";
import { INSIGHT_KINDS, INSIGHT_KIND_LABELS } from "@/lib/intelligence/learning";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
export interface SubjectOption { value: string; label: string }

function SubjectSelect({ id, name = "subject", subjects, defaultValue, empty }: { id: string; name?: string; subjects: SubjectOption[]; defaultValue?: string; empty?: string }) {
  const opps = subjects.filter((s) => s.value.startsWith("opportunity:"));
  const vens = subjects.filter((s) => s.value.startsWith("venture:"));
  return (
    <Select id={id} name={name} defaultValue={defaultValue ?? ""}>
      {empty ? <option value="">{empty}</option> : null}
      {opps.length ? <optgroup label="Opportunities">{opps.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</optgroup> : null}
      {vens.length ? <optgroup label="Ventures">{vens.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</optgroup> : null}
    </Select>
  );
}

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------
export function NewResearchForm({ action, opportunities, ventures, webEnabled }: { action: Action; opportunities: SubjectOption[]; ventures: SubjectOption[]; webEnabled: boolean }) {
  const [state, formAction] = useActionState(action, {});
  const [mode, setMode] = useState(v(state, "mode", "simulated"));
  return (
    <form action={formAction} className="space-y-4" data-testid="new-research-form">
      <FormStatus state={state} />
      <Field label="Market or customer segment" htmlFor="rs-segment" required error={fe(state, "segment")} hint="Any industry. Discovery is not limited to AI businesses.">
        <Input id="rs-segment" name="segment" defaultValue={v(state, "segment")} placeholder="e.g. independent veterinary clinics" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Provider mode" htmlFor="rs-mode" error={fe(state, "mode")}
          hint={mode === "simulated" ? "Fictional fixture corpus. Clearly labelled; never evidence." : mode === "internal" ? "Your organization's own sourced evidence records." : "Fetches only the URLs you list (robots.txt, rate and size limits). No search API, $0."}>
          <Select id="rs-mode" name="mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="simulated">Simulated (demo — not real research)</option>
            <option value="internal">Internal evidence</option>
            <option value="web" disabled={!webEnabled}>Listed URLs (web){webEnabled ? "" : " — disabled by admin"}</option>
          </Select>
        </Field>
        <Field label="Link to opportunity or venture" htmlFor="rs-subject" hint="Optional. Internal mode then uses only that opportunity's evidence.">
          <Select id="rs-subject" name="opportunityId" defaultValue={v(state, "opportunityId")}>
            <option value="">None — open discovery</option>
            {opportunities.map((o) => <option key={o.value} value={o.value.split(":")[1]}>{o.label}</option>)}
          </Select>
        </Field>
      </div>
      {ventures.length ? (
        <Field label="Or a venture" htmlFor="rs-venture">
          <Select id="rs-venture" name="ventureId" defaultValue={v(state, "ventureId")}>
            <option value="">None</option>
            {ventures.map((o) => <option key={o.value} value={o.value.split(":")[1]}>{o.label}</option>)}
          </Select>
        </Field>
      ) : null}
      {mode === "web" ? (
        <Field label="URLs to fetch (one per line, max 25)" htmlFor="rs-urls" required error={fe(state, "seedUrls")} hint="Public pages you are allowed to read. Disallowed by robots.txt → skipped and recorded.">
          <Textarea id="rs-urls" name="seedUrls" rows={4} defaultValue={v(state, "seedUrls")} placeholder="https://example.com/forum/thread" />
        </Field>
      ) : null}
      <Field label="Problem hypotheses (optional, one per line)" htmlFor="rs-hyp" error={fe(state, "hypotheses")} hint="Left empty, hypotheses are generated from templates and labelled as hypotheses.">
        <Textarea id="rs-hyp" name="hypotheses" rows={3} defaultValue={v(state, "hypotheses")} />
      </Field>
      <Field label="Known competitors (optional, one per line)" htmlFor="rs-comp">
        <Textarea id="rs-comp" name="knownCompetitors" rows={2} defaultValue={v(state, "knownCompetitors")} />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Research dimensions</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {RESEARCH_DIMENSIONS.map((d) => <Checkbox key={d.key} name="dimensions" value={d.key} defaultChecked label={d.label} />)}
        </div>
      </fieldset>
      <div className="flex justify-end"><SubmitButton pendingLabel="Queuing…">Queue research run</SubmitButton></div>
    </form>
  );
}

export function PromoteFindingForm({ action, needsOpportunity, opportunities }: { action: Action; needsOpportunity: boolean; opportunities: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      {needsOpportunity ? (
        <Select aria-label="Opportunity" name="opportunityId" className="h-8 max-w-56 text-xs" defaultValue="">
          <option value="">Choose opportunity…</option>
          {opportunities.map((o) => <option key={o.value} value={o.value.split(":")[1]}>{o.label}</option>)}
        </Select>
      ) : null}
      <SubmitButton size="sm" variant="secondary" pendingLabel="Recording…">Record as unverified evidence</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}

// ---------------------------------------------------------------------------
// Competitors
// ---------------------------------------------------------------------------
const PROFILE_FIELDS = [
  ["products", "Products"], ["targetCustomers", "Target customers"], ["pricing", "Pricing"], ["positioning", "Positioning"], ["channels", "Channels"],
  ["strengths", "Strengths"], ["weaknesses", "Weaknesses"], ["complaints", "Customer complaints"], ["differentiation", "Differentiation opportunities"],
] as const;

export function CompetitorForm({ action, profile }: { action: Action; profile: Record<string, string | null> | null }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4" data-testid="competitor-form">
      <FormStatus state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="cp-name" required error={fe(state, "name")}><Input id="cp-name" name="name" defaultValue={v(state, "name", profile?.name)} /></Field>
        <Field label="Website" htmlFor="cp-web" error={fe(state, "website")}><Input id="cp-web" name="website" defaultValue={v(state, "website", profile?.website)} placeholder="https://" /></Field>
      </div>
      <Field label="Description" htmlFor="cp-desc"><Textarea id="cp-desc" name="description" rows={2} defaultValue={v(state, "description", profile?.description)} /></Field>
      <p className="text-xs text-ink-subtle">These fields are your team&apos;s ANALYSIS. Record what a source says as an observed fact (with its URL) below.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {PROFILE_FIELDS.map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`cp-${k}`} error={fe(state, k)}><Textarea id={`cp-${k}`} name={k} rows={2} defaultValue={v(state, k, profile?.[k])} /></Field>
        ))}
      </div>
      <div className="flex justify-end"><SubmitButton>{profile ? "Save analysis" : "Add competitor"}</SubmitButton></div>
    </form>
  );
}

export function ObservationForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" key={state.ok ? state.nonce : undefined}>
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kind" htmlFor="ob-kind">
          <Select id="ob-kind" name="kind" defaultValue={v(state, "kind", "observed")}>
            <option value="observed">Observed fact (a source says it)</option>
            <option value="analysis">Analysis (our interpretation)</option>
          </Select>
        </Field>
        <Field label="Aspect" htmlFor="ob-aspect">
          <Select id="ob-aspect" name="aspect" defaultValue={v(state, "aspect", "product")}>
            {["product", "pricing", "customers", "positioning", "channels", "strength", "weakness", "complaint", "differentiation", "other"].map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Statement" htmlFor="ob-st" required error={fe(state, "statement")}><Textarea id="ob-st" name="statement" rows={2} defaultValue={v(state, "statement")} /></Field>
      <Field label="Source URL" htmlFor="ob-url" error={fe(state, "sourceUrl")} hint="Required for an observed fact."><Input id="ob-url" name="sourceUrl" defaultValue={v(state, "sourceUrl")} /></Field>
      <div className="flex justify-end"><SubmitButton size="sm">Record</SubmitButton></div>
    </form>
  );
}

export function LinkCompetitorForm({ action, subjects }: { action: Action; subjects: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <Field label="Opportunity or venture" htmlFor="cl-subject" error={fe(state, "opportunityId")}><SubjectSelect id="cl-subject" subjects={subjects} empty="Choose…" /></Field>
        <Field label="Relationship" htmlFor="cl-rel">
          <Select id="cl-rel" name="relationship" defaultValue="direct">
            {["direct", "indirect", "alternative", "status_quo"].map((r) => <option key={r} value={r}>{r.replace(/_/g, " ")}</option>)}
          </Select>
        </Field>
      </div>
      <div className="flex justify-end"><SubmitButton size="sm">Link</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Customer problems
// ---------------------------------------------------------------------------
export function ProblemForm({ action, problem, subjects }: { action: Action; problem: Record<string, unknown> | null; subjects: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  const p = (k: string) => (problem?.[k] == null ? null : Array.isArray(problem[k]) ? (problem[k] as string[]).join(", ") : String(problem[k]));
  const id = problem ? String(problem.id).slice(0, 8) : "new";
  return (
    <form action={formAction} className="space-y-3" data-testid={`problem-form-${id}`} key={!problem && state.ok ? state.nonce : undefined}>
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Segment" htmlFor={`pr-seg-${id}`} required error={fe(state, "segment")}><Input id={`pr-seg-${id}`} name="segment" defaultValue={v(state, "segment", p("segment"))} /></Field>
        <Field label="Personas (comma-separated)" htmlFor={`pr-per-${id}`}><Input id={`pr-per-${id}`} name="personas" defaultValue={v(state, "personas", p("personas"))} /></Field>
      </div>
      <Field label="Problem description" htmlFor={`pr-desc-${id}`} required error={fe(state, "description")}><Textarea id={`pr-desc-${id}`} name="description" rows={2} defaultValue={v(state, "description", p("description"))} /></Field>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Frequency" htmlFor={`pr-fr-${id}`}><Select id={`pr-fr-${id}`} name="frequency" defaultValue={v(state, "frequency", p("frequency") ?? "unknown")}>{["unknown", "daily", "weekly", "monthly", "occasional"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label="Severity" htmlFor={`pr-sv-${id}`}><Select id={`pr-sv-${id}`} name="severity" defaultValue={v(state, "severity", p("severity") ?? "unknown")}>{["unknown", "low", "medium", "high"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label="Evidence quality" htmlFor={`pr-eq-${id}`}><Select id={`pr-eq-${id}`} name="evidenceQuality" defaultValue={v(state, "evidenceQuality", p("evidenceQuality") ?? "none")}>{["none", "weak", "moderate", "strong"].map((x) => <option key={x}>{x}</option>)}</Select></Field>
        <Field label="Validation" htmlFor={`pr-vs-${id}`}><Select id={`pr-vs-${id}`} name="validationStatus" defaultValue={v(state, "validationStatus", p("validationStatus") ?? "unvalidated")}>{["unvalidated", "partially_validated", "validated", "invalidated"].map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}</Select></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Current workaround" htmlFor={`pr-wa-${id}`}><Textarea id={`pr-wa-${id}`} name="workaround" rows={2} defaultValue={v(state, "workaround", p("workaround"))} /></Field>
        <Field label="Existing spend" htmlFor={`pr-sp-${id}`}><Textarea id={`pr-sp-${id}`} name="existingSpend" rows={2} defaultValue={v(state, "existingSpend", p("existingSpend"))} /></Field>
        <Field label="Willingness-to-pay evidence" htmlFor={`pr-wtp-${id}`}><Textarea id={`pr-wtp-${id}`} name="wtpEvidence" rows={2} defaultValue={v(state, "wtpEvidence", p("wtpEvidence"))} /></Field>
        <Field label="Alternatives" htmlFor={`pr-alt-${id}`}><Textarea id={`pr-alt-${id}`} name="alternatives" rows={2} defaultValue={v(state, "alternatives", p("alternatives"))} /></Field>
      </div>
      <Field label="Severity evidence" htmlFor={`pr-se-${id}`}><Input id={`pr-se-${id}`} name="severityEvidence" defaultValue={v(state, "severityEvidence", p("severityEvidence"))} /></Field>
      {!problem ? (
        <Field label="Link to" htmlFor="pr-subject" hint="Optional. Links to experiments, evidence and findings are added from those records.">
          <SubjectSelect id="pr-subject" name="subjectLink" subjects={subjects} empty="Nothing" />
        </Field>
      ) : null}
      <div className="flex justify-end"><SubmitButton size="sm">{problem ? "Save problem" : "Record problem"}</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Decisions
// ---------------------------------------------------------------------------
export function GenerateRecommendationForm({ action, subjects }: { action: Action; subjects: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3" data-testid="generate-recommendation">
      <Field label="Opportunity or venture" htmlFor="gr-subject" className="min-w-64 flex-1"><SubjectSelect id="gr-subject" subjects={subjects} empty="Choose…" /></Field>
      <SubmitButton pendingLabel="Evaluating…">Generate recommendation</SubmitButton>
      <div className="w-full"><FormStatus state={state} /></div>
    </form>
  );
}

export function ReviewRecommendationForm({ accept, reject, canAccept, blockedReason }: { accept: Action; reject: Action; canAccept: boolean; blockedReason: string | null }) {
  const [sa, acceptAction] = useActionState(accept, {});
  const [sr, rejectAction] = useActionState(reject, {});
  return (
    <div className="space-y-2">
      <form action={acceptAction} className="flex flex-wrap items-end gap-2">
        <Field label="Note (optional)" htmlFor="rr-note" className="min-w-48 flex-1"><Input id="rr-note" name="note" /></Field>
        <SubmitButton size="sm" disabled={!canAccept} pendingLabel="Recording…">Accept</SubmitButton>
        <SubmitButton size="sm" variant="secondary" formAction={rejectAction} pendingLabel="Recording…">Reject</SubmitButton>
      </form>
      {blockedReason ? <p className="text-xs text-warning">{blockedReason}</p> : null}
      <FormStatus state={sa.error || sa.ok ? sa : sr} />
    </div>
  );
}

export function StrategicFitForm({ action, subjects }: { action: Action; subjects: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <Field label="Opportunity or venture" htmlFor="sf-subject"><SubjectSelect id="sf-subject" subjects={subjects} empty="Choose…" /></Field>
        <Field label="Fit (1–10)" htmlFor="sf-fit" error={fe(state, "strategicFit")}><Input id="sf-fit" name="strategicFit" type="number" min={1} max={10} placeholder="unknown" /></Field>
      </div>
      <Field label="Rationale" htmlFor="sf-rat"><Input id="sf-rat" name="rationale" /></Field>
      <div className="flex justify-end"><SubmitButton size="sm">Save fit</SubmitButton></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Knowledge
// ---------------------------------------------------------------------------
export function InsightForm({ action, opportunities }: { action: Action; opportunities: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="insight-form" key={state.ok ? state.nonce : undefined}>
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
        <Field label="Kind" htmlFor="in-kind"><Select id="in-kind" name="kind" defaultValue={v(state, "kind", "experiment")}>{INSIGHT_KINDS.map((k) => <option key={k} value={k}>{INSIGHT_KIND_LABELS[k]}</option>)}</Select></Field>
        <Field label="Lesson" htmlFor="in-title" required error={fe(state, "title")}><Input id="in-title" name="title" defaultValue={v(state, "title")} /></Field>
      </div>
      <Field label="Details" htmlFor="in-body"><Textarea id="in-body" name="body" rows={2} defaultValue={v(state, "body")} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Effect" htmlFor="in-eff"><Select id="in-eff" name="effect" defaultValue={v(state, "effect", "supports")}><option value="supports">Supports</option><option value="warns">Warns</option></Select></Field>
        <Field label="Tags (comma-separated)" htmlFor="in-tags" hint="Context it applies to, e.g. segment words."><Input id="in-tags" name="tags" defaultValue={v(state, "tags")} /></Field>
        <Field label="Opportunity (scopes it to that one)" htmlFor="in-opp">
          <Select id="in-opp" name="opportunityId" defaultValue={v(state, "opportunityId")}>
            <option value="">None</option>
            {opportunities.map((o) => <option key={o.value} value={o.value.split(":")[1]}>{o.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Source URL" htmlFor="in-src" error={fe(state, "sourceUrl")}><Input id="in-src" name="sourceUrl" defaultValue={v(state, "sourceUrl")} /></Field>
      <div className="flex justify-end"><SubmitButton size="sm">Record draft lesson</SubmitButton></div>
    </form>
  );
}

export function InsightUpdateForm({ action, status, scope, cases }: { action: Action; status: string; scope: string; cases: number }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-2">
      <Select aria-label="Status" name="status" defaultValue={status} className="h-8 w-32 text-xs">{["draft", "validated", "retired"].map((x) => <option key={x}>{x}</option>)}</Select>
      <Select aria-label="Scope" name="scope" defaultValue={scope} className="h-8 w-44 text-xs">{["this_venture_only", "similar_context", "general"].map((x) => <option key={x} value={x}>{x.replace(/_/g, " ")}</option>)}</Select>
      <Input aria-label="Cases" name="cases" type="number" min={1} defaultValue={cases} className="h-8 w-20 text-xs" />
      <SubmitButton size="sm" variant="secondary">Update</SubmitButton>
      <div className="w-full"><FormStatus state={state} /></div>
    </form>
  );
}
