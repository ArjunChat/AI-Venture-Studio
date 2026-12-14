"use client";

import { useActionState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function DiscoverProblemsForm({ action, signals }: { action: Action; signals: { value: string; label: string }[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Customer segment" htmlFor="segment" error={fe(state, "segment")} required>
          <Input id="segment" name="segment" required placeholder="e.g. Independent veterinary clinics in the UK" defaultValue={v(state, "segment")} />
        </Field>
        <Field label="Signal type" htmlFor="signal">
          <Select id="signal" name="signal" defaultValue={v(state, "signal")}>
            <option value="">Not specified</option>
            {signals.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Observations (one per line)" htmlFor="observations" error={fe(state, "observations")} hint="What you saw or were told. Each line becomes one Inbox opportunity." required>
        <Textarea id="observations" name="observations" rows={4} required defaultValue={v(state, "observations")} placeholder={"Reception staff re-type lab results into the practice system.\nAppointment reminders are phoned manually."} />
      </Field>
      <div className="flex justify-end"><SubmitButton pendingLabel="Adding…">Add to Inbox</SubmitButton></div>
    </form>
  );
}
