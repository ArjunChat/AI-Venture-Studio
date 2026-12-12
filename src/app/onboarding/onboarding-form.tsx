"use client";

import { useActionState } from "react";
import { createOrganizationAction } from "../(auth)/actions";
import { Field, Input } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

export function OnboardingForm() {
  const [state, action] = useActionState<ClientActionState, FormData>(createOrganizationAction, {});
  return (
    <form action={action} className="space-y-4" key={state.nonce}>
      <FormStatus state={state} />
      <Field label="Organization name" htmlFor="name" error={fe(state, "name")} required>
        <Input id="name" name="name" required defaultValue={v(state, "name")} />
      </Field>
      <SubmitButton className="w-full">Create organization</SubmitButton>
    </form>
  );
}
