"use client";

/**
 * Forms for the venture project workspace (Phase 3.5): environment variable
 * NAMES (never values) and human review of quality evaluations.
 */
import { useActionState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (prev: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function EnvVarForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="env-var-form">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Variable name" htmlFor="env-name" error={fe(state, "name")} hint="UPPER_SNAKE_CASE. Names only — values are never stored in VentureOS.">
          <Input id="env-name" name="name" placeholder="PAYMENT_PROVIDER_KEY" defaultValue={v(state, "name")} required pattern="[A-Z][A-Z0-9_]{1,63}" autoComplete="off" />
        </Field>
        <Field label="What it is for" htmlFor="env-desc" error={fe(state, "description")}>
          <Input id="env-desc" name="description" placeholder="Server-side key for the payment provider" defaultValue={v(state, "description")} autoComplete="off" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-4">
        <Checkbox name="required" label="Required" defaultChecked />
        <Checkbox name="isSecret" label="Secret (value kept in a secrets manager)" />
      </div>
      <div className="flex justify-end"><SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">Record variable name</SubmitButton></div>
    </form>
  );
}

export function ReviewEvaluationForm({ action, id }: { action: Action; id: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2" data-testid={`review-${id}`}>
      <FormStatus state={state} />
      <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
        <Select aria-label="Review decision" name="decision" defaultValue="accepted">
          <option value="accepted">Accept</option>
          <option value="needs_revision">Needs revision</option>
          <option value="rejected">Reject</option>
        </Select>
        <Textarea aria-label="Review note" name="note" rows={1} placeholder="What you checked (required unless accepting)" />
      </div>
      <div className="flex justify-end"><SubmitButton size="sm" variant="secondary" pendingLabel="Recording…">Record review</SubmitButton></div>
    </form>
  );
}
