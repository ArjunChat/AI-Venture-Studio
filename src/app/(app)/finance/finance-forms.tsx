"use client";

import { useActionState, useState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { COST_CATEGORIES, USAGE_TYPES } from "@/lib/domain/constants";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function CostEventForm({ action, agents, ventures }: { action: Action; agents: { id: string; name: string }[]; ventures: { id: string; name: string }[] }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Amount (USD)" htmlFor="costUsd" error={fe(s, "costUsd")} required><Input id="costUsd" name="costUsd" type="number" min={0} step="0.000001" required defaultValue={v(s, "costUsd")} /></Field>
      <Field label="Date" htmlFor="occurredAt" error={fe(s, "occurredAt")}><Input id="occurredAt" name="occurredAt" type="date" defaultValue={v(s, "occurredAt")} /></Field>
      <Field label="Category" htmlFor="costCategory"><Select id="costCategory" name="costCategory" defaultValue={v(s, "costCategory", "ai_model")}>{COST_CATEGORIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Usage type" htmlFor="usageType"><Select id="usageType" name="usageType" defaultValue={v(s, "usageType", "completion")}>{USAGE_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Provider / vendor" htmlFor="provider" error={fe(s, "provider")} required><Input id="provider" name="provider" required defaultValue={v(s, "provider")} placeholder="e.g. openai, vercel" /></Field>
      <Field label="Model" htmlFor="cmodel"><Input id="cmodel" name="model" defaultValue={v(s, "model")} /></Field>
      <Field label="Input tokens" htmlFor="inputTokens" error={fe(s, "inputTokens")}><Input id="inputTokens" name="inputTokens" type="number" min={0} step="1" defaultValue={v(s, "inputTokens")} /></Field>
      <Field label="Output tokens" htmlFor="outputTokens" error={fe(s, "outputTokens")}><Input id="outputTokens" name="outputTokens" type="number" min={0} step="1" defaultValue={v(s, "outputTokens")} /></Field>
      <Field label="Agent" htmlFor="agentId"><Select id="agentId" name="agentId" defaultValue={v(s, "agentId")}><option value="">None</option>{agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
      <Field label="Venture" htmlFor="ventureId"><Select id="ventureId" name="ventureId" defaultValue={v(s, "ventureId")}><option value="">None</option>{ventures.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
      <Field label="Description" htmlFor="cdesc" className="sm:col-span-2"><Textarea id="cdesc" name="description" rows={2} defaultValue={v(s, "description")} placeholder="Invoice reference, purpose…" /></Field>
      <Checkbox name="isEstimate" label="This is an estimate (not an invoiced amount)" className="sm:col-span-2" />
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Record cost</SubmitButton></div>
    </form>
  );
}

export function LimitForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const [scope, setScope] = useState("organization");
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Scope" htmlFor="scope">
        <Select id="scope" name="scope" value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="organization">Whole organization</option><option value="provider">Provider</option><option value="cost_category">Cost category</option>
        </Select>
      </Field>
      {scope === "cost_category" ? (
        <Field label="Category" htmlFor="scopeValue" error={fe(s, "scopeValue")}><Select id="scopeValue" name="scopeValue" defaultValue={v(s, "scopeValue")}>{COST_CATEGORIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      ) : scope === "provider" ? (
        <Field label="Provider" htmlFor="scopeValue" error={fe(s, "scopeValue")}><Input id="scopeValue" name="scopeValue" defaultValue={v(s, "scopeValue")} placeholder="e.g. openai" /></Field>
      ) : <div />}
      <Field label="Monthly limit (USD)" htmlFor="limitUsd" error={fe(s, "limitUsd")} required><Input id="limitUsd" name="limitUsd" type="number" min={0} step="0.01" required defaultValue={v(s, "limitUsd")} /></Field>
      <Field label="Alert at (% of limit)" htmlFor="alertThresholdPct" error={fe(s, "alertThresholdPct")}><Input id="alertThresholdPct" name="alertThresholdPct" type="number" min={1} max={100} step="1" defaultValue={v(s, "alertThresholdPct", 80)} /></Field>
      <Checkbox name="isHardLimit" label="Hard limit — block live agent execution once exceeded" className="sm:col-span-2" />
      <p className="text-[11px] text-ink-subtle sm:col-span-2">Saving a limit for an existing scope updates it.</p>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Save limit</SubmitButton></div>
    </form>
  );
}

export function PricingForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Provider" htmlFor="p-provider" error={fe(s, "provider")} required><Input id="p-provider" name="provider" required defaultValue={v(s, "provider")} /></Field>
      <Field label="Model" htmlFor="p-model" error={fe(s, "model")} required><Input id="p-model" name="model" required defaultValue={v(s, "model")} /></Field>
      <Field label="Input $ / 1M tokens" htmlFor="p-in" error={fe(s, "inputUsdPerMillion")} required><Input id="p-in" name="inputUsdPerMillion" type="number" min={0} step="0.0001" required defaultValue={v(s, "inputUsdPerMillion")} /></Field>
      <Field label="Output $ / 1M tokens" htmlFor="p-out" error={fe(s, "outputUsdPerMillion")} required><Input id="p-out" name="outputUsdPerMillion" type="number" min={0} step="0.0001" required defaultValue={v(s, "outputUsdPerMillion")} /></Field>
      <Field label="Effective from" htmlFor="p-eff"><Input id="p-eff" name="effectiveFrom" type="date" defaultValue={v(s, "effectiveFrom")} /></Field>
      <Field label="Source" htmlFor="p-src" hint="Where these prices came from (e.g. provider pricing page, date checked)."><Input id="p-src" name="sourceNote" defaultValue={v(s, "sourceNote")} /></Field>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">Save pricing</SubmitButton></div>
    </form>
  );
}
