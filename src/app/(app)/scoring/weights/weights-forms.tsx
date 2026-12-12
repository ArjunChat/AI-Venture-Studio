"use client";

import { useActionState } from "react";
import { Field, Input, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
interface Dim { id: string; name: string; description: string | null; weight: number; isActive: boolean }

export function WeightsForm({ action, dimensions }: { action: Action; dimensions: Dim[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      <div className="divide-y divide-line rounded-lg border border-line">
        {dimensions.map((d) => (
          <div key={d.id} className="grid items-center gap-3 px-4 py-3 sm:grid-cols-[1fr_120px_90px]">
            <input type="hidden" name="dimension_ids" value={d.id} />
            <div>
              <p className="text-sm font-medium text-ink">{d.name}</p>
              {d.description ? <p className="text-xs text-ink-subtle">{d.description}</p> : null}
            </div>
            <label className="text-[11px] text-ink-subtle">Weight
              <Input name={`weight_${d.id}`} type="number" min={0} max={100} step="0.25" defaultValue={d.weight} className="mt-1 h-9 tabular" />
            </label>
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input type="checkbox" name={`active_${d.id}`} defaultChecked={d.isActive} className="accent-[var(--color-blue)]" /> Active
            </label>
          </div>
        ))}
      </div>
      <div className="flex justify-end"><SubmitButton>Save weights</SubmitButton></div>
    </form>
  );
}

export function NewDimensionForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-3">
      <FormStatus state={state} />
      <Field label="Name" htmlFor="d-name" error={fe(s, "name")} required><Input id="d-name" name="name" required defaultValue={v(s, "name")} /></Field>
      <Field label="Weight" htmlFor="d-weight" error={fe(s, "weight")}><Input id="d-weight" name="weight" type="number" min={0} max={100} step="0.25" defaultValue={v(s, "weight", 1)} /></Field>
      <Field label="Description" htmlFor="d-desc"><Textarea id="d-desc" name="description" rows={2} defaultValue={v(s, "description")} /></Field>
      <Field label="Scoring guidance" htmlFor="d-guide" hint="What a 1, 5 and 10 mean. 10 must always be the most favourable."><Textarea id="d-guide" name="scoringGuidance" rows={3} defaultValue={v(s, "scoringGuidance")} /></Field>
      <div className="flex justify-end"><SubmitButton size="sm">Add dimension</SubmitButton></div>
    </form>
  );
}
