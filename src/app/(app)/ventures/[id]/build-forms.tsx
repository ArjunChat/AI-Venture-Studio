"use client";

/**
 * Client forms for the venture Build & launch workspace (Phase 3). Each form
 * posts to a server action that validates with the same schema as the API.
 */
import { useActionState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export interface BlueprintInputsValue {
  capabilities: string[]; entities: string[]; nonFunctional: string[]; platforms: string[]; risks: string[];
  launchMilestones: { title: string; targetDate: string | null }[];
}

export function BlueprintInputsForm({ action, value }: { action: Action; value: BlueprintInputsValue }) {
  const [state, formAction] = useActionState(action, {});
  const area = (name: keyof BlueprintInputsValue, label: string, hint: string, initial: string) => (
    <Field label={label} htmlFor={`bp-${name}`} hint={hint} error={fe(state, name)?.[0]}>
      <Textarea id={`bp-${name}`} name={name} rows={3} defaultValue={v(state, name, initial)} />
    </Field>
  );
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      {state.fieldErrors ? (
        <ul className="list-disc pl-5 text-xs text-danger">
          {Object.entries(state.fieldErrors).slice(0, 8).map(([k, msgs]) => <li key={k}><span className="font-mono">{k}</span>: {msgs[0]}</li>)}
        </ul>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {area("capabilities", "Core capabilities", "One per line. Each becomes a functional requirement.", value.capabilities.join("\n"))}
        {area("entities", "Key data entities", "One per line, e.g. Invoice. Letters, digits, spaces, - or _.", value.entities.join("\n"))}
        {area("nonFunctional", "Non-functional requirements", "One per line (performance, compliance, accessibility).", value.nonFunctional.join("\n"))}
        {area("platforms", "Platforms", "One per line, e.g. Web, iOS.", value.platforms.join("\n"))}
        {area("risks", "Additional risks", "One per line. Added to the evaluation's red flags.", value.risks.join("\n"))}
        {area("launchMilestones", "Launch milestones", "One per line: title | YYYY-MM-DD (date optional).",
          value.launchMilestones.map((m) => (m.targetDate ? `${m.title} | ${m.targetDate}` : m.title)).join("\n"))}
      </div>
      <div className="flex justify-end"><SubmitButton pendingLabel="Generating…">Save inputs and generate blueprint</SubmitButton></div>
    </form>
  );
}

const TASK_STATUSES = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "blocked", label: "Blocked" },
  { value: "done", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

export function TaskStatusForm({ action, status, blockedReason, taskKey }: { action: Action; status: string; blockedReason: string | null; taskKey: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={`Status of ${taskKey}`} name="status" defaultValue={status} className="w-36">
          {TASK_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Input aria-label={`Blocked reason for ${taskKey}`} name="blockedReason" placeholder="Reason if blocked" defaultValue={blockedReason ?? ""} className="min-w-40 flex-1" />
        <SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">Update</SubmitButton>
      </div>
      <FormStatus state={state} />
    </form>
  );
}

export function ExternalTestRunForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <Field label="Result" htmlFor="ext-status">
          <Select id="ext-status" name="status" defaultValue={v(state, "status", "passed")}>
            <option value="passed">Passed</option>
            <option value="failed">Failed</option>
          </Select>
        </Field>
        <Field label="Link to the CI run or report (https)" htmlFor="ext-ref" error={fe(state, "externalRef")?.[0]}>
          <Input id="ext-ref" name="externalRef" placeholder="https://…" defaultValue={v(state, "externalRef")} />
        </Field>
      </div>
      <Field label="Notes" htmlFor="ext-notes">
        <Textarea id="ext-notes" name="notes" rows={2} defaultValue={v(state, "notes")} />
      </Field>
      <div className="flex justify-end"><SubmitButton size="sm" pendingLabel="Recording…">Record test run</SubmitButton></div>
    </form>
  );
}

export function AttestationForm({ action, itemKey, label, canBeNotApplicable }: { action: Action; itemKey: string; label: string; canBeNotApplicable: boolean }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2 rounded-md border border-line p-3">
      <input type="hidden" name="itemKey" value={itemKey} />
      <div className="text-xs font-medium text-ink">Attest: {label}</div>
      <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
        <Select aria-label={`Attestation status for ${label}`} name="status" defaultValue="completed">
          <option value="completed">Completed</option>
          {canBeNotApplicable ? <option value="not_applicable">Not applicable</option> : null}
        </Select>
        <Input aria-label={`Evidence link for ${label}`} name="evidenceUrl" placeholder="Evidence link (https, optional)" />
      </div>
      <Textarea aria-label={`Attestation note for ${label}`} name="note" rows={2} placeholder="What you checked and how (required)" required minLength={3} />
      <FormStatus state={state} />
      <div className="flex justify-end"><SubmitButton size="sm" variant="secondary" pendingLabel="Recording…">Record attestation</SubmitButton></div>
    </form>
  );
}

export function StartPipelineForm({ action, steps }: { action: Action; steps: { key: string; label: string }[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <Field label="Executor" htmlFor="pl-executor" hint="Live model execution is refused while the AI spending limit is $0.">
        <Select id="pl-executor" name="executor" defaultValue="rule_based">
          <option value="rule_based">Rule-based (no model calls, $0)</option>
          <option value="live_model">Live model (refused under the $0 limit)</option>
        </Select>
      </Field>
      <Field label="Run on" htmlFor="pl-dispatch" hint="Background pipelines wait until a separately started worker process claims them (npm run worker).">
        <Select id="pl-dispatch" name="dispatch" defaultValue="request">
          <option value="request">This request (runs now)</option>
          <option value="worker">Background worker (queued)</option>
        </Select>
      </Field>
      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-xs font-medium text-ink">Require human approval before these steps</legend>
        {steps.map((s) => <Checkbox key={s.key} name={`approve_${s.key}`} label={s.label} />)}
      </fieldset>
      <div className="flex justify-end"><SubmitButton pendingLabel="Running…">Queue and run pipeline</SubmitButton></div>
    </form>
  );
}
