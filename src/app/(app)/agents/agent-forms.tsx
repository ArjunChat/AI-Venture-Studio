"use client";

import { useActionState, useState } from "react";
import { Field, Input, Select, Textarea, Checkbox } from "@/components/ui/form";
import { Callout } from "@/components/ui/misc";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { AGENT_CATEGORIES, MODEL_PROVIDERS } from "@/lib/domain/constants";
import { cn } from "@/lib/utils/cn";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export interface AgentInit {
  name: string; description: string | null; category: string; responsibilities: string | null; enabled: boolean;
  provider: string | null; model: string | null; temperature: number | null; maxOutputTokens: number | null;
  systemPrompt: string | null; monthlyBudgetUsd: number | null; requiresApproval: boolean;
  maxRunsPerDay: number | null; maxTokensPerRun: number | null;
}

export function AgentConfigForm({ action, initial, providerStatus, readOnly }: {
  action: Action; initial: AgentInit; providerStatus: { id: string; label: string; configured: boolean }[]; readOnly: boolean;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const [provider, setProvider] = useState(v(s, "provider", initial.provider));
  const p = providerStatus.find((x) => x.id === provider);
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" error={fe(s, "name")} required><Input id="name" name="name" required defaultValue={v(s, "name", initial.name)} /></Field>
        <Field label="Category" htmlFor="category"><Select id="category" name="category" defaultValue={v(s, "category", initial.category)}>{AGENT_CATEGORIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        <Field label="Description" htmlFor="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={2} defaultValue={v(s, "description", initial.description)} /></Field>
        <Field label="Responsibilities" htmlFor="responsibilities" className="sm:col-span-2"><Textarea id="responsibilities" name="responsibilities" rows={3} defaultValue={v(s, "responsibilities", initial.responsibilities)} /></Field>
        <Field label="Model provider" htmlFor="provider" error={fe(s, "provider")}>
          <Select id="provider" name="provider" value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">Not configured</option>
            {MODEL_PROVIDERS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        <Field label="Model" htmlFor="model" error={fe(s, "model")} hint="Model identifier as the provider names it.">
          <Input id="model" name="model" defaultValue={v(s, "model", initial.model)} placeholder="e.g. a model id from your provider" />
        </Field>
        {p ? (
          <p className={cn("text-xs sm:col-span-2", p.configured ? "text-positive" : "text-warning")}>
            {p.configured ? `${p.label} credentials are present on the server.` : `${p.label} credentials are not configured — this agent cannot run live.`}
          </p>
        ) : null}
        <Field label="Temperature" htmlFor="temperature" error={fe(s, "temperature")}><Input id="temperature" name="temperature" type="number" min={0} max={2} step="0.1" defaultValue={v(s, "temperature", initial.temperature)} /></Field>
        <Field label="Max output tokens" htmlFor="maxOutputTokens" error={fe(s, "maxOutputTokens")}><Input id="maxOutputTokens" name="maxOutputTokens" type="number" min={1} step="1" defaultValue={v(s, "maxOutputTokens", initial.maxOutputTokens)} /></Field>
        <Field label="Monthly budget (USD)" htmlFor="monthlyBudgetUsd" error={fe(s, "monthlyBudgetUsd")} hint="Optional per-agent cap; the organization budget always applies."><Input id="monthlyBudgetUsd" name="monthlyBudgetUsd" type="number" min={0} step="0.01" defaultValue={v(s, "monthlyBudgetUsd", initial.monthlyBudgetUsd)} /></Field>
        <Field label="Max live runs per day" htmlFor="maxRunsPerDay" error={fe(s, "maxRunsPerDay")} hint="Optional; the organization daily limit always applies."><Input id="maxRunsPerDay" name="maxRunsPerDay" type="number" min={0} step="1" defaultValue={v(s, "maxRunsPerDay", initial.maxRunsPerDay)} /></Field>
        <Field label="Max tokens per run" htmlFor="maxTokensPerRun" error={fe(s, "maxTokensPerRun")} hint="Optional; the lower of this and the organization cap applies."><Input id="maxTokensPerRun" name="maxTokensPerRun" type="number" min={1} step="1" defaultValue={v(s, "maxTokensPerRun", initial.maxTokensPerRun)} /></Field>
        <div className="flex flex-col justify-end gap-2 pb-1">
          <Checkbox name="enabled" defaultChecked={initial.enabled} label="Enabled" />
          <Checkbox name="requiresApproval" defaultChecked={initial.requiresApproval} label="Outputs require human approval" />
        </div>
        <Field label="System prompt" htmlFor="systemPrompt" className="sm:col-span-2" hint="Stored for the future runtime. Never include secrets.">
          <Textarea id="systemPrompt" name="systemPrompt" rows={6} className="font-mono text-xs" defaultValue={v(s, "systemPrompt", initial.systemPrompt)} />
        </Field>
      </fieldset>
      {readOnly ? <p className="text-xs text-ink-subtle">Only admins can change agent configuration.</p> : <div className="flex justify-end"><SubmitButton>Save configuration</SubmitButton></div>}
    </form>
  );
}

export function RunForm({ action, opportunities, blockers }: { action: Action; opportunities: { id: string; title: string }[]; blockers: string[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <Field label="Mode" htmlFor="mode">
        <Select id="mode" name="mode" defaultValue="dry_run">
          <option value="dry_run">Dry run — validate config & context, no model call, $0</option>
          <option value="live" disabled={blockers.length > 0}>Live{blockers.length ? " (unavailable)" : ""}</option>
        </Select>
      </Field>
      <Field label="Opportunity context" htmlFor="opportunityId">
        <Select id="opportunityId" name="opportunityId" defaultValue="">
          <option value="">None</option>
          {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
        </Select>
      </Field>
      <Field label="Instructions" htmlFor="instructions"><Textarea id="instructions" name="instructions" rows={2} /></Field>
      {blockers.length ? (
        <Callout tone="warning" title="Live execution unavailable" className="text-xs">
          <ul className="list-disc space-y-0.5 pl-4">{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
        </Callout>
      ) : null}
      <SubmitButton className="w-full" pendingLabel="Running…">Start run</SubmitButton>
    </form>
  );
}

export function TaskForm({ action, opportunities }: { action: Action; opportunities: { id: string; title: string }[] }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-2">
      <FormStatus state={state.ok ? undefined : state} />
      <Input name="title" required minLength={3} placeholder="Task title" aria-label="Task title" />
      <div className="grid grid-cols-2 gap-2">
        <Select name="priority" defaultValue="normal" aria-label="Priority"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></Select>
        <Select name="opportunityId" defaultValue="" aria-label="Opportunity"><option value="">No opportunity</option>{opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</Select>
      </div>
      <Textarea name="description" rows={2} placeholder="Description (optional)" aria-label="Description" />
      <div className="flex justify-end"><SubmitButton size="sm" variant="secondary">Queue task</SubmitButton></div>
    </form>
  );
}

export function TaskStatusSelect({ action, current }: { action: Action; current: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex items-center gap-1">
      <Select name="status" defaultValue={current} className="h-7 w-28 text-[11px]" aria-label="Task status" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {["pending", "in_progress", "done", "failed", "cancelled"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
      </Select>
      {state.error ? <span className="text-[11px] text-danger">{state.error}</span> : null}
    </form>
  );
}
