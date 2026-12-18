"use client";

import { useActionState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
export interface ModelOption { id: string; label: string }

const CAPABILITIES = ["json_output", "tools", "streaming", "long_context", "reasoning"];

export function ModelForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="model-form">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Provider" htmlFor="am-provider" error={fe(state, "provider")}>
          <Select id="am-provider" name="provider" defaultValue={v(state, "provider", "openai_compatible")}>
            <option value="openai_compatible">OpenAI-compatible endpoint (e.g. local)</option>
            <option value="anthropic">Anthropic</option>
            <option value="openai">OpenAI</option>
          </Select>
        </Field>
        <Field label="Model name" htmlFor="am-name" required error={fe(state, "modelName")} hint="Exactly as the provider names it.">
          <Input id="am-name" name="modelName" defaultValue={v(state, "modelName")} />
        </Field>
        <Field label="Label" htmlFor="am-label" required error={fe(state, "label")}>
          <Input id="am-label" name="label" defaultValue={v(state, "label")} />
        </Field>
        <Field label="Tier" htmlFor="am-tier" error={fe(state, "tier")} hint="Small for simple tasks; large for synthesis and strategy.">
          <Select id="am-tier" name="tier" defaultValue={v(state, "tier", "standard")}>
            <option value="small">Small</option><option value="standard">Standard</option><option value="large">Large</option>
          </Select>
        </Field>
        <Field label="Context window (tokens)" htmlFor="am-ctx" error={fe(state, "contextWindow")}>
          <Input id="am-ctx" name="contextWindow" type="number" min={1024} defaultValue={v(state, "contextWindow", "128000")} />
        </Field>
        <Field label="Max output tokens" htmlFor="am-out" error={fe(state, "maxOutputTokens")}>
          <Input id="am-out" name="maxOutputTokens" type="number" min={64} defaultValue={v(state, "maxOutputTokens", "4096")} />
        </Field>
        <Field label="Latency" htmlFor="am-lat" error={fe(state, "latency")}>
          <Select id="am-lat" name="latency" defaultValue={v(state, "latency", "standard")}>
            <option value="fast">Fast</option><option value="standard">Standard</option><option value="slow">Slow</option>
          </Select>
        </Field>
      </div>
      <fieldset className="grid gap-2 sm:grid-cols-3">
        <legend className="mb-1 text-sm font-medium text-ink">Capabilities</legend>
        {CAPABILITIES.map((c) => <Checkbox key={c} name="capabilities" value={c} defaultChecked={c === "json_output"} label={c.replace(/_/g, " ")} />)}
      </fieldset>
      <div className="flex flex-wrap gap-4">
        <Checkbox name="isLocal" label="Runs locally" />
        <Checkbox name="enabled" label="Enabled for routing" />
      </div>
      <p className="text-xs text-ink-subtle">Adding a model spends nothing. The router refuses it until its price is recorded in Finance → model pricing, and every call still needs the paid budget (default $0) and the pre-flight checks.</p>
      <div className="flex justify-end"><SubmitButton pendingLabel="Saving…">Add model</SubmitButton></div>
    </form>
  );
}

export function RuleForm({ action, task, models, rule }: { action: Action; task: string; models: ModelOption[]; rule: { preferredModelId: string | null; fallbackModelIds: string[]; maxAttempts: number; timeoutMs: number; maxOutputTokens: number } }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <input type="hidden" name="taskType" value={task} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Preferred model" htmlFor={`r-${task}-p`} error={fe(state, "preferredModelId")}>
          <Select id={`r-${task}-p`} name="preferredModelId" defaultValue={rule.preferredModelId ?? ""}>
            <option value="">Router decides</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="Fallback model" htmlFor={`r-${task}-f`} error={fe(state, "fallbackModelIds")}>
          <Select id={`r-${task}-f`} name="fallbackModelIds" defaultValue={rule.fallbackModelIds[0] ?? ""}>
            <option value="">Router decides</option>
            {models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="Attempts (retries are separately checked)" htmlFor={`r-${task}-a`} error={fe(state, "maxAttempts")}>
          <Input id={`r-${task}-a`} name="maxAttempts" type="number" min={1} max={4} defaultValue={String(rule.maxAttempts)} />
        </Field>
        <Field label="Timeout (ms)" htmlFor={`r-${task}-t`} error={fe(state, "timeoutMs")}>
          <Input id={`r-${task}-t`} name="timeoutMs" type="number" min={1000} max={300000} defaultValue={String(rule.timeoutMs)} />
        </Field>
        <Field label="Max output tokens" htmlFor={`r-${task}-o`} error={fe(state, "maxOutputTokens")}>
          <Input id={`r-${task}-o`} name="maxOutputTokens" type="number" min={64} max={32000} defaultValue={String(rule.maxOutputTokens)} />
        </Field>
      </div>
      <div className="flex justify-end"><SubmitButton size="sm" pendingLabel="Saving…">Save rule</SubmitButton></div>
    </form>
  );
}

export function LimitForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="limit-form">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Scope" htmlFor="lim-scope" error={fe(state, "scope")}>
          <Select id="lim-scope" name="scope" defaultValue={v(state, "scope", "organization")}>
            <option value="organization">Organization</option><option value="venture">Venture</option><option value="agent">Agent</option><option value="mission">Mission</option>
          </Select>
        </Field>
        <Field label="Target id" htmlFor="lim-target" error={fe(state, "scopeId")} hint="Empty for the organization.">
          <Input id="lim-target" name="scopeId" defaultValue={v(state, "scopeId")} />
        </Field>
        <Field label="Period" htmlFor="lim-period" error={fe(state, "period")}>
          <Select id="lim-period" name="period" defaultValue={v(state, "period", "daily")}>
            <option value="daily">Daily</option><option value="monthly">Monthly</option><option value="total">Total</option>
          </Select>
        </Field>
        <Field label="Max calls" htmlFor="lim-calls" error={fe(state, "maxCalls")}>
          <Input id="lim-calls" name="maxCalls" type="number" min={0} defaultValue={v(state, "maxCalls")} />
        </Field>
        <Field label="Max tokens" htmlFor="lim-tokens" error={fe(state, "maxTokens")}>
          <Input id="lim-tokens" name="maxTokens" type="number" min={0} defaultValue={v(state, "maxTokens")} />
        </Field>
        <Field label="Max cost (USD)" htmlFor="lim-cost" error={fe(state, "maxCostUsd")}>
          <Input id="lim-cost" name="maxCostUsd" type="number" min={0} step="0.01" defaultValue={v(state, "maxCostUsd")} />
        </Field>
      </div>
      <div className="flex justify-end"><SubmitButton size="sm" pendingLabel="Saving…">Save limit</SubmitButton></div>
    </form>
  );
}

export function ReviewForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-3" data-testid="review-form">
      <FormStatus state={state} />
      <Field label="Decision" htmlFor="rv-decision" error={fe(state, "decision")}>
        <Select id="rv-decision" name="decision" defaultValue={v(state, "decision", "rejected")}>
          <option value="accepted">Accept: I checked the claims against the evidence</option>
          <option value="rejected">Reject</option>
        </Select>
      </Field>
      <Field label="Note" htmlFor="rv-note" error={fe(state, "note")} hint="Required when rejecting. Decisions are final and audited.">
        <Textarea id="rv-note" name="note" rows={2} defaultValue={v(state, "note")} />
      </Field>
      <div className="flex justify-end"><SubmitButton pendingLabel="Recording…">Record review</SubmitButton></div>
    </form>
  );
}
