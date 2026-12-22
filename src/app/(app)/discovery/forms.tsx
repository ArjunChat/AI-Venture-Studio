"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
export interface ConnectorOption { id: string; label: string; fields: string[]; defaultCadenceMinutes: number; minCadenceMinutes: number; terms: string }

export function ActionButton({ action, label, pendingLabel, variant = "secondary" }: { action: Action; label: React.ReactNode; pendingLabel: string; variant?: "primary" | "secondary" }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="inline-flex flex-col gap-1">
      <SubmitButton size="sm" variant={variant} pendingLabel={pendingLabel}>{label}</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}

export function NewSourceForm({ action, connectors }: { action: Action; connectors: ConnectorOption[] }) {
  const [state, formAction] = useActionState(action, {});
  const [id, setId] = useState(v(state, "connectorId", connectors[0]?.id));
  const c = connectors.find((x) => x.id === id) ?? connectors[0];
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-3" data-testid="new-source-form">
      <FormStatus state={state} />
      <Field label="Connector" htmlFor="ds-connector" required error={fe(state, "connectorId")} hint={c?.terms}>
        <Select id="ds-connector" name="connectorId" value={id} onChange={(e) => setId(e.target.value)}>
          {connectors.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </Select>
      </Field>
      <Field label="Name" htmlFor="ds-label" required error={fe(state, "label")}>
        <Input id="ds-label" name="label" defaultValue={v(state, "label")} placeholder="e.g. Invoice reconciliation complaints" />
      </Field>
      {c?.fields.includes("terms") ? (
        <Field label="Search terms" htmlFor="ds-terms" hint="One per line (up to 10). Each is searched separately and incrementally." error={fe(state, "terms")}>
          <Textarea id="ds-terms" name="terms" rows={3} defaultValue={v(state, "terms")} placeholder={"invoice reconciliation\nprior authorization"} />
        </Field>
      ) : null}
      {c?.fields.includes("urls") ? (
        <Field label="Feed or page URLs" htmlFor="ds-urls" hint="One per line. Public http(s) only; robots.txt is respected." error={fe(state, "urls")}>
          <Textarea id="ds-urls" name="urls" rows={3} defaultValue={v(state, "urls")} placeholder="https://www.federalregister.gov/documents/search.rss" />
        </Field>
      ) : null}
      {c?.fields.includes("forms") ? (
        <Field label="SEC form types" htmlFor="ds-forms" hint="Default 10-K." error={fe(state, "forms")}>
          <Input id="ds-forms" name="forms" defaultValue={v(state, "forms")} placeholder="10-K" />
        </Field>
      ) : null}
      <Field label="Refresh every (minutes)" htmlFor="ds-cadence" hint={`Minimum ${c?.minCadenceMinutes ?? 60}; default ${c?.defaultCadenceMinutes ?? 1440}. Runs only while a worker is running.`} error={fe(state, "cadenceMinutes")}>
        <Input id="ds-cadence" name="cadenceMinutes" type="number" min={c?.minCadenceMinutes ?? 60} defaultValue={v(state, "cadenceMinutes", c?.defaultCadenceMinutes)} />
      </Field>
      <SubmitButton pendingLabel="Adding…">Add source</SubmitButton>
    </form>
  );
}

export function NoteForm({ action, label, pendingLabel, placeholder, variant = "secondary" }: { action: Action; label: string; pendingLabel: string; placeholder?: string; variant?: "primary" | "secondary" }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <FormStatus state={state} />
      <Textarea name="note" rows={2} placeholder={placeholder ?? "Optional note"} defaultValue={v(state, "note")} />
      <SubmitButton size="sm" variant={variant} pendingLabel={pendingLabel}>{label}</SubmitButton>
    </form>
  );
}

export function MergeForm({ action, opportunities }: { action: Action; opportunities: { id: string; title: string }[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <FormStatus state={state} />
      <Select name="opportunityId" defaultValue="" aria-label="Opportunity to merge into">
        <option value="" disabled>Choose an opportunity…</option>
        {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
      </Select>
      <SubmitButton size="sm" variant="secondary" pendingLabel="Merging…" disabled={!opportunities.length}>Merge into opportunity</SubmitButton>
    </form>
  );
}
