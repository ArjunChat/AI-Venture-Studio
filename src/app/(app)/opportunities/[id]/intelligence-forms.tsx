"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Textarea, Checkbox } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { BUSINESS_MODELS } from "@/lib/intelligence/business-models";
import { CRITERIA } from "@/lib/intelligence/evaluation";
import { EXPERIMENT_OUTCOMES, EXPERIMENT_TYPES } from "@/lib/intelligence/validation";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

/** One-click action that shows the server's message (success or error) inline. */
export function MessageActionButton({ action, label, pendingLabel, variant = "primary" }: { action: Action; label: React.ReactNode; pendingLabel: string; variant?: "primary" | "secondary" }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <SubmitButton size="sm" variant={variant} pendingLabel={pendingLabel}>{label}</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}

export function EvaluationForm({ action, initial, weights }: {
  action: Action;
  initial: { businessModel: string; criteria: { criterion: string; score: number | null; rationale: string | null }[]; cost: { buildUsdMin?: number | null; buildUsdMax?: number | null; monthlyUsd?: number | null; notes?: string | null } | null; notes: string | null } | null;
  weights: Record<string, Record<string, number>>;
}) {
  const [state, formAction] = useActionState(action, {});
  const [model, setModel] = useState(initial?.businessModel ?? "other");
  const byKey = new Map((initial?.criteria ?? []).map((c) => [c.criterion, c]));
  return (
    <form action={formAction} key={state.nonce} className="space-y-4">
      <FormStatus state={state} />
      <Field label="Business model" htmlFor="businessModel" hint="Weights adapt to the model so a service business is not judged like SaaS. Nothing defaults to AI." error={fe(state, "businessModel")} required>
        <Select id="businessModel" name="businessModel" value={model} onChange={(e) => setModel(e.target.value)}>
          {BUSINESS_MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </Field>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {CRITERIA.map((c) => {
          const cur = byKey.get(c.key);
          return (
            <li key={c.key} className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_110px]">
              <div className="min-w-0">
                <p className="text-sm text-ink">{c.label} <span className="text-[11px] text-ink-subtle tabular">weight ×{weights[model]?.[c.key] ?? 1}</span></p>
                <p className="text-xs text-ink-subtle">{c.question} <span className="whitespace-nowrap">(1 = {c.low.toLowerCase()}, 10 = {c.high.toLowerCase()})</span></p>
                <Textarea name={`rationale_${c.key}`} rows={1} className="mt-2" aria-label={`${c.label} rationale`} placeholder="Rationale — what is this judgement based on?" defaultValue={v(state, `rationale_${c.key}`, cur?.rationale)} />
              </div>
              <Select name={`score_${c.key}`} aria-label={`${c.label} score`} defaultValue={v(state, `score_${c.key}`, cur?.score)}>
                <option value="">Not assessed</option>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </Select>
            </li>
          );
        })}
      </ul>
      <fieldset className="space-y-3 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-ink-muted">Rough cost estimate (your planning numbers, USD)</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Build cost — low" htmlFor="buildUsdMin"><Input id="buildUsdMin" name="buildUsdMin" type="number" min={0} step="1" inputMode="numeric" defaultValue={v(state, "buildUsdMin", initial?.cost?.buildUsdMin)} /></Field>
          <Field label="Build cost — high" htmlFor="buildUsdMax" error={fe(state, "costEstimate.buildUsdMax")}><Input id="buildUsdMax" name="buildUsdMax" type="number" min={0} step="1" inputMode="numeric" defaultValue={v(state, "buildUsdMax", initial?.cost?.buildUsdMax)} /></Field>
          <Field label="Monthly running cost" htmlFor="monthlyUsd"><Input id="monthlyUsd" name="monthlyUsd" type="number" min={0} step="1" inputMode="numeric" defaultValue={v(state, "monthlyUsd", initial?.cost?.monthlyUsd)} /></Field>
        </div>
        <Field label="Cost notes" htmlFor="costNotes"><Textarea id="costNotes" name="costNotes" rows={2} defaultValue={v(state, "costNotes", initial?.cost?.notes)} /></Field>
      </fieldset>
      <Field label="Notes" htmlFor="notes"><Textarea id="notes" name="notes" rows={2} defaultValue={v(state, "notes", initial?.notes)} /></Field>
      <div className="flex justify-end"><SubmitButton>Save new version</SubmitButton></div>
    </form>
  );
}

export function ExperimentForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" htmlFor="x-type" required>
          <Select id="x-type" name="type" defaultValue={v(s, "type", "customer_discovery")}>{EXPERIMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select>
        </Field>
        <Field label="Title" htmlFor="x-title" error={fe(s, "title")} required><Input id="x-title" name="title" required defaultValue={v(s, "title")} /></Field>
      </div>
      <Field label="Hypothesis" htmlFor="x-h" error={fe(s, "hypothesis")} required><Textarea id="x-h" name="hypothesis" rows={2} required defaultValue={v(s, "hypothesis")} /></Field>
      <Field label="Target audience" htmlFor="x-a" error={fe(s, "targetAudience")} required><Input id="x-a" name="targetAudience" required defaultValue={v(s, "targetAudience")} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Method (one step per line)" htmlFor="x-m"><Textarea id="x-m" name="method" rows={3} defaultValue={v(s, "method")} /></Field>
        <Field label="Resources (one per line)" htmlFor="x-r"><Textarea id="x-r" name="resources" rows={3} defaultValue={v(s, "resources")} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Success criteria (decided in advance)" htmlFor="x-s" error={fe(s, "successCriteria")} required><Textarea id="x-s" name="successCriteria" rows={2} required defaultValue={v(s, "successCriteria")} /></Field>
        <Field label="Failure criteria (decided in advance)" htmlFor="x-f" error={fe(s, "failureCriteria")} required><Textarea id="x-f" name="failureCriteria" rows={2} required defaultValue={v(s, "failureCriteria")} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Cost — low (USD)" htmlFor="x-c1"><Input id="x-c1" name="estCostMinUsd" type="number" min={0} inputMode="numeric" defaultValue={v(s, "estCostMinUsd", 0)} /></Field>
        <Field label="Cost — high (USD)" htmlFor="x-c2" error={fe(s, "estCostMaxUsd")}><Input id="x-c2" name="estCostMaxUsd" type="number" min={0} inputMode="numeric" defaultValue={v(s, "estCostMaxUsd", 0)} /></Field>
        <Field label="Duration (days)" htmlFor="x-d"><Input id="x-d" name="durationDays" type="number" min={1} max={365} inputMode="numeric" defaultValue={v(s, "durationDays")} /></Field>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
        <Checkbox name="needsExternalContact" label="Contacts people outside the studio" defaultChecked={!!s.values?.needsExternalContact} />
        <Checkbox name="needsSpending" label="May spend money" defaultChecked={!!s.values?.needsSpending} />
      </div>
      {fe(s, "needsSpending") ? <p className="text-xs text-danger">{fe(s, "needsSpending")![0]}</p> : null}
      <p className="text-xs text-ink-subtle">Either box means an admin must approve before it can run.</p>
      <div className="flex justify-end"><SubmitButton>Plan experiment</SubmitButton></div>
    </form>
  );
}

const NEXT: Record<string, { value: string; label: string }[]> = {
  planned: [{ value: "approved", label: "Mark approved to run" }, { value: "running", label: "Mark running (it has started)" }, { value: "cancelled", label: "Cancel" }],
  approved: [{ value: "running", label: "Mark running (it has started)" }, { value: "cancelled", label: "Cancel" }],
  running: [{ value: "completed", label: "Record results & complete" }, { value: "cancelled", label: "Cancel" }],
  cancelled: [{ value: "planned", label: "Re-plan" }],
};

export function ExperimentStatusForm({ action, status }: { action: Action; status: string }) {
  const [state, formAction] = useActionState(action, {});
  const options = NEXT[status] ?? [];
  const [next, setNext] = useState(options[0]?.value ?? "");
  if (!options.length) return null;
  return (
    <form action={formAction} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select name="status" aria-label="Next status" value={next} onChange={(e) => setNext(e.target.value)} className="w-auto">
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        {next !== "completed" ? <Button type="submit" size="sm" variant="secondary">Update</Button> : null}
      </div>
      {next === "completed" ? (
        <div className="space-y-2 rounded-lg border border-line p-3">
          <Field label="Outcome" htmlFor="outcome" required>
            <Select id="outcome" name="outcome" defaultValue="">{[<option key="" value="">Choose…</option>, ...EXPERIMENT_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)]}</Select>
          </Field>
          <Field label="What actually happened" htmlFor="results" hint="Your record, attributed to you. Include numbers against the success/failure criteria." required>
            <Textarea id="results" name="results" rows={3} />
          </Field>
          <div className="flex justify-end"><SubmitButton size="sm">Record results</SubmitButton></div>
        </div>
      ) : null}
      {state.error ? <p className="text-xs text-danger" role="alert">{state.error}</p> : null}
    </form>
  );
}
