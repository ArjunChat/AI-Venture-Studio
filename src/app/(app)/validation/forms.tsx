"use client";

import { useActionState } from "react";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export interface FieldSpec {
  name: string;
  label: string;
  type?: "text" | "textarea" | "select" | "number" | "date" | "checkbox" | "hidden";
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
  placeholder?: string;
  defaultValue?: string | number;
  rows?: number;
  /** Half width on wide screens. */
  half?: boolean;
}

/** A small declarative form: every field echoes its value back after an error. */
export function FieldsForm({ action, fields, submit, pendingLabel, testId, variant = "primary", note }: {
  action: Action; fields: FieldSpec[]; submit: string; pendingLabel: string; testId?: string; variant?: "primary" | "secondary"; note?: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-3" data-testid={testId}>
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map((f) => {
          const id = `${testId ?? "f"}-${f.name}`;
          if (f.type === "hidden") return <input key={f.name} type="hidden" name={f.name} value={String(f.defaultValue ?? "")} />;
          const val = v(state, f.name, f.defaultValue ?? null);
          const wrap = f.half ? "" : "sm:col-span-2";
          if (f.type === "checkbox") {
            return (
              <label key={f.name} className={`flex items-start gap-2 text-sm text-ink ${wrap}`}>
                <input id={id} type="checkbox" name={f.name} defaultChecked={val === "on" || val === "true"} className="mt-1" />
                <span>{f.label}{f.hint ? <span className="block text-xs text-ink-subtle">{f.hint}</span> : null}{fe(state, f.name) ? <span className="block text-xs text-danger">{fe(state, f.name)}</span> : null}</span>
              </label>
            );
          }
          return (
            <div key={f.name} className={wrap}>
              <Field label={f.label} htmlFor={id} required={f.required} hint={f.hint} error={fe(state, f.name)}>
                {f.type === "select" ? (
                  <Select id={id} name={f.name} defaultValue={val}>
                    {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                ) : f.type === "textarea" ? (
                  <Textarea id={id} name={f.name} rows={f.rows ?? 3} defaultValue={val} placeholder={f.placeholder} />
                ) : (
                  <Input id={id} name={f.name} type={f.type ?? "text"} defaultValue={val} placeholder={f.placeholder} step={f.type === "number" ? "any" : undefined} />
                )}
              </Field>
            </div>
          );
        })}
      </div>
      {note ? <div className="text-xs text-ink-subtle">{note}</div> : null}
      <SubmitButton size="sm" variant={variant} pendingLabel={pendingLabel}>{submit}</SubmitButton>
    </form>
  );
}
