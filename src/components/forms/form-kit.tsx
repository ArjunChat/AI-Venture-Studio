"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Callout } from "@/components/ui/misc";

export interface ClientActionState {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  values?: Record<string, unknown>;
  nonce?: number;
}

export function SubmitButton({ children, pendingLabel, ...props }: ButtonProps & { pendingLabel?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" disabled={pending || props.disabled} {...props}>
      {pending ? <Loader2 className="animate-spin" /> : null}
      {pending ? (pendingLabel ?? "Saving…") : children}
    </Button>
  );
}

export function FormStatus({ state }: { state: ClientActionState | undefined }) {
  if (!state) return null;
  if (state.error) return <Callout tone="danger" title={state.error} />;
  if (state.ok && state.message) return <Callout tone="success" title={state.message} />;
  return null;
}

/** Value to show in a field: echoed submission after an error, else the initial value. */
export function v(state: ClientActionState | undefined, name: string, initial?: string | number | null): string {
  const echoed = state?.values?.[name];
  if (state?.error && echoed !== undefined) return String(echoed ?? "");
  return initial == null ? "" : String(initial);
}

export function fe(state: ClientActionState | undefined, name: string) {
  return state?.fieldErrors?.[name];
}
