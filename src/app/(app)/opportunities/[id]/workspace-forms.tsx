"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { ASSUMPTION_KINDS, ASSUMPTION_STATUSES, ASSUMPTION_TOPICS, COMPETITOR_TYPES, RESEARCH_STAGES, OPPORTUNITY_STAGES } from "@/lib/domain/constants";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function NoteForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} key={state.nonce} className="space-y-2">
      <Textarea name="body" rows={3} required placeholder="Add a note — observations, call summaries, next steps…" defaultValue={state.error ? v(state, "body") : ""} aria-label="Note" />
      <div className="flex items-center justify-between">
        {state.error ? <p className="text-xs text-danger">{state.error}</p> : <span />}
        <SubmitButton size="sm">Add note</SubmitButton>
      </div>
    </form>
  );
}

export function AssumptionForm({ action, initial, compact, onDone }: {
  action: Action;
  initial?: { statement: string; kind: string; topic: string; status: string; validationMethod: string | null; resultNotes: string | null };
  compact?: boolean;
  onDone?: () => void;
}) {
  const [state, formAction] = useActionState(async (p: ClientActionState, fd: FormData) => {
    const r = await action(p, fd);
    if (r.ok) onDone?.();
    return r;
  }, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="space-y-3">
      <FormStatus state={state.ok ? undefined : state} />
      <Field label="Statement" htmlFor={`statement-${initial ? "e" : "n"}`} error={fe(s, "statement")} required>
        <Textarea id={`statement-${initial ? "e" : "n"}`} name="statement" rows={2} required defaultValue={v(s, "statement", initial?.statement)} placeholder="e.g. Clinic managers would pay $200/month to eliminate manual reconciliation" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Type" htmlFor="kind">
          <Select id="kind" name="kind" defaultValue={v(s, "kind", initial?.kind ?? "assumption")}>{ASSUMPTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        </Field>
        <Field label="Topic" htmlFor="topic">
          <Select id="topic" name="topic" defaultValue={v(s, "topic", initial?.topic ?? "other")}>{ASSUMPTION_TOPICS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        </Field>
        <Field label="Validation status" htmlFor="status">
          <Select id="status" name="status" defaultValue={v(s, "status", initial?.status ?? "untested")}>{ASSUMPTION_STATUSES.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select>
        </Field>
      </div>
      {!compact || initial ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="How it will be / was tested" htmlFor="validationMethod">
            <Textarea id="validationMethod" name="validationMethod" rows={2} defaultValue={v(s, "validationMethod", initial?.validationMethod)} />
          </Field>
          <Field label="Result notes" htmlFor="resultNotes">
            <Textarea id="resultNotes" name="resultNotes" rows={2} defaultValue={v(s, "resultNotes", initial?.resultNotes)} />
          </Field>
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        {onDone && initial ? <Button type="button" variant="ghost" size="sm" onClick={onDone}>Cancel</Button> : null}
        <SubmitButton size="sm">{initial ? "Save" : "Record"}</SubmitButton>
      </div>
    </form>
  );
}

export function EditableAssumption({ action, initial, children }: { action: Action; initial: Parameters<typeof AssumptionForm>[0]["initial"]; children: React.ReactNode }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <div className="rounded-lg border border-line-strong bg-surface-2/40 p-3"><AssumptionForm action={action} initial={initial} onDone={() => setEditing(false)} /></div>;
  return (
    <div className="group relative">
      {children}
      <button type="button" onClick={() => setEditing(true)} className="absolute right-3 top-3 rounded-md px-2 py-1 text-[11px] text-ink-subtle opacity-0 transition-opacity hover:bg-surface-2 hover:text-ink group-hover:opacity-100 focus:opacity-100">Edit</button>
    </div>
  );
}

export function CompetitorForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state.ok ? undefined : state} /></div>
      <Field label="Name" htmlFor="c-name" error={fe(s, "name")} required><Input id="c-name" name="name" required defaultValue={v(s, "name")} /></Field>
      <Field label="Website" htmlFor="c-website" error={fe(s, "website")}><Input id="c-website" name="website" type="url" placeholder="https://" defaultValue={v(s, "website")} /></Field>
      <Field label="Type" htmlFor="c-type"><Select id="c-type" name="competitorType" defaultValue={v(s, "competitorType", "direct")}>{COMPETITOR_TYPES.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</Select></Field>
      <Field label="Pricing notes" htmlFor="c-pricing"><Input id="c-pricing" name="pricingNotes" defaultValue={v(s, "pricingNotes")} /></Field>
      <Field label="Description" htmlFor="c-desc" className="sm:col-span-2"><Textarea id="c-desc" name="description" rows={2} defaultValue={v(s, "description")} /></Field>
      <Field label="Strengths" htmlFor="c-str"><Textarea id="c-str" name="strengths" rows={2} defaultValue={v(s, "strengths")} /></Field>
      <Field label="Weaknesses / gaps" htmlFor="c-weak"><Textarea id="c-weak" name="weaknesses" rows={2} defaultValue={v(s, "weaknesses")} /></Field>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Add competitor</SubmitButton></div>
    </form>
  );
}

export function StageSelect({ action, current }: { action: Action; current: string }) {
  const [state, formAction] = useActionState(action, {});
  const editable = (RESEARCH_STAGES as string[]).includes(current) || current === "rejected";
  if (!editable) return null;
  return (
    <form action={formAction} className="flex items-center gap-2">
      <Select name="stage" defaultValue={current} className="h-8 w-48 text-xs" aria-label="Move to stage">
        {OPPORTUNITY_STAGES.filter((s) => (RESEARCH_STAGES as string[]).includes(s.value) || s.value === "rejected").map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
      </Select>
      <SubmitButton size="sm" variant="secondary" pendingLabel="Moving…">Move</SubmitButton>
      {state.error ? <span className="text-xs text-danger">{state.error}</span> : null}
    </form>
  );
}
