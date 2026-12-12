"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signInAction } from "../actions";
import { Field, Input } from "@/components/ui/form";
import { FormStatus, SubmitButton, v, type ClientActionState } from "@/components/forms/form-kit";

export function LoginForm({ next }: { next?: string }) {
  const [state, action] = useActionState<ClientActionState, FormData>(signInAction, {});
  return (
    <form action={action} className="space-y-4" key={state.nonce}>
      <input type="hidden" name="next" value={next ?? "/"} />
      <FormStatus state={state} />
      <Field label="Email" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={v(state, "email")} />
      </Field>
      <Field label="Password" htmlFor="password">
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <SubmitButton className="w-full" pendingLabel="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-xs text-ink-subtle">
        No account? <Link href="/signup" className="text-blue hover:underline">Create one</Link>
      </p>
    </form>
  );
}
