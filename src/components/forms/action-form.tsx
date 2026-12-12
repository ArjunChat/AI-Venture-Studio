"use client";

import * as React from "react";
import { useActionState } from "react";
import type { ClientActionState } from "./form-kit";

/**
 * Small form wrapper for one-click actions (archive, delete, stage change…)
 * that surfaces server-side errors inline instead of throwing.
 */
export function ActionForm({
  action, children, className, confirmMessage,
}: {
  action: (prev: ClientActionState, fd: FormData) => Promise<ClientActionState>;
  children: React.ReactNode;
  className?: string;
  confirmMessage?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirmMessage && !window.confirm(confirmMessage)) e.preventDefault();
      }}
    >
      {children}
      {state.error ? <p className="mt-1 text-xs text-danger" role="alert">{state.error}</p> : null}
    </form>
  );
}
