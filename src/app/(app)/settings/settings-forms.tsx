"use client";

import { useActionState } from "react";
import { Checkbox, Field, Input, Select } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { ROLES } from "@/lib/domain/constants";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function OrgSettingsForm({ action, initial, readOnly }: { action: Action; initial: { name: string; allowSelfApproval: boolean }; readOnly: boolean }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      <fieldset disabled={readOnly} className="space-y-4">
        <Field label="Organization name" htmlFor="org-name" error={fe(state, "name")} required><Input id="org-name" name="name" required defaultValue={v(state, "name", initial.name)} /></Field>
        <Checkbox name="allowSelfApproval" defaultChecked={initial.allowSelfApproval}
          label={<span>Allow admins to approve their own requests<span className="block text-xs text-ink-subtle">Useful for a solo founder. Disable once a second decision-maker joins, so every approval has two people.</span></span>} />
      </fieldset>
      {readOnly ? <p className="text-xs text-ink-subtle">Only admins can change organization settings.</p> : <div className="flex justify-end"><SubmitButton size="sm">Save settings</SubmitButton></div>}
    </form>
  );
}

export function ProfileForm({ action, fullName, email }: { action: Action; fullName: string | null; email: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      <Field label="Email" htmlFor="p-email"><Input id="p-email" value={email} disabled readOnly /></Field>
      <Field label="Full name" htmlFor="p-name" required><Input id="p-name" name="fullName" required defaultValue={v(state, "fullName", fullName)} /></Field>
      <div className="flex justify-end"><SubmitButton size="sm">Update profile</SubmitButton></div>
    </form>
  );
}

export function AddMemberForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Full name" htmlFor="m-name" error={fe(s, "fullName")} required><Input id="m-name" name="fullName" required defaultValue={v(s, "fullName")} /></Field>
      <Field label="Email" htmlFor="m-email" error={fe(s, "email")} required><Input id="m-email" name="email" type="email" required defaultValue={v(s, "email")} /></Field>
      <Field label="Role" htmlFor="m-role"><Select id="m-role" name="role" defaultValue={v(s, "role", "analyst")}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
      <Field label="Initial password" htmlFor="m-pass" error={fe(s, "password")} required hint="At least 10 characters. Share it out of band."><Input id="m-pass" name="password" type="password" autoComplete="new-password" required /></Field>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Add member</SubmitButton></div>
    </form>
  );
}

/** Supabase mode: grant a role to someone who already has an account. */
export function AddExistingMemberForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Email" htmlFor="x-email" error={fe(s, "email")} required hint="They must have signed up already."><Input id="x-email" name="email" type="email" required defaultValue={v(s, "email")} /></Field>
      <Field label="Role" htmlFor="x-role"><Select id="x-role" name="role" defaultValue={v(s, "role", "analyst")}>{ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Add member</SubmitButton></div>
    </form>
  );
}

export function RoleSelect({ action, current, disabled }: { action: Action; current: string; disabled?: boolean }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex items-center gap-2">
      <Select name="role" defaultValue={current} disabled={disabled} className="h-8 w-32 text-xs" aria-label="Role" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
      </Select>
      {state.error ? <span className="text-xs text-danger">{state.error}</span> : null}
    </form>
  );
}
