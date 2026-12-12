"use client";

import { useActionState } from "react";
import Link from "next/link";
import { signUpAction } from "../actions";
import { Field, Input } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

export function SignupForm() {
  const [state, action] = useActionState<ClientActionState, FormData>(signUpAction, {});
  return (
    <form action={action} className="space-y-4" key={state.nonce}>
      <FormStatus state={state} />
      <Field label="Full name" htmlFor="fullName" error={fe(state, "fullName")} required>
        <Input id="fullName" name="fullName" autoComplete="name" required defaultValue={v(state, "fullName")} />
      </Field>
      <Field label="Work email" htmlFor="email" error={fe(state, "email")} required>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={v(state, "email")} />
      </Field>
      <Field label="Password" htmlFor="password" error={fe(state, "password")} hint="At least 10 characters." required>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
      </Field>
      <Field label="Studio / organization name" htmlFor="organizationName" hint="You'll be the owner. You can also create it later." error={fe(state, "name")}>
        <Input id="organizationName" name="organizationName" placeholder="e.g. Northwind Ventures" defaultValue={v(state, "organizationName")} />
      </Field>
      <SubmitButton className="w-full" pendingLabel="Creating account…">Create account</SubmitButton>
      <p className="text-center text-xs text-ink-subtle">
        Already have an account? <Link href="/login" className="text-blue hover:underline">Sign in</Link>
      </p>
    </form>
  );
}
