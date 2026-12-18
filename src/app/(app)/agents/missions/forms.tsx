"use client";

import { useActionState, useState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
export interface AgentChoice { key: string; title: string; description: string; grantable: string[]; maxToolCalls: number }
export interface SubjectOption { value: string; label: string }

export function NewMissionForm({ action, agents, subjects }: { action: Action; agents: AgentChoice[]; subjects: SubjectOption[] }) {
  const [state, formAction] = useActionState(action, {});
  const [agentKey, setAgentKey] = useState(v(state, "agentKey", agents[0]?.key ?? ""));
  const agent = agents.find((a) => a.key === agentKey);
  return (
    <form action={formAction} className="space-y-4" data-testid="new-mission-form">
      <FormStatus state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Agent" htmlFor="ms-agent" error={fe(state, "agentKey")} hint={agent?.description}>
          <Select id="ms-agent" name="agentKey" value={agentKey} onChange={(e) => setAgentKey(e.target.value)}>
            {agents.map((a) => <option key={a.key} value={a.key}>{a.title}</option>)}
          </Select>
        </Field>
        <Field label="Works on" htmlFor="ms-subject" required error={fe(state, "subject")}>
          <Select id="ms-subject" name="subject" defaultValue={v(state, "subject")}>
            <option value="">Choose an opportunity or venture</option>
            {subjects.map((s) => <option key={s.value} value={s.value}>{s.value.startsWith("venture:") ? "Venture · " : ""}{s.label}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="Objective" htmlFor="ms-objective" required error={fe(state, "objective")} hint="What should the agent find out? It reads records and drafts; it never acts outside VentureOS.">
        <Textarea id="ms-objective" name="objective" rows={2} defaultValue={v(state, "objective")} placeholder="e.g. Assess whether the evidence supports building an MVP" />
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink">Tools granted to this mission</legend>
        {fe(state, "tools") ? <p className="mb-2 text-xs text-danger">{fe(state, "tools")}</p> : null}
        <div className="grid gap-2 sm:grid-cols-2" key={agentKey}>
          {(agent?.grantable ?? []).map((t) => <Checkbox key={t} name="tools" value={t} defaultChecked label={t} />)}
        </div>
        <p className="mt-2 text-xs text-ink-subtle">Delegated missions can only receive a subset of these. Tools that send, pay, deploy or advertise are never granted.</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tool-call budget" htmlFor="ms-budget" error={fe(state, "maxToolCalls")}>
          <Input id="ms-budget" name="maxToolCalls" type="number" min={1} max={50} defaultValue={v(state, "maxToolCalls", String(agent?.maxToolCalls ?? 6))} key={`b-${agentKey}`} />
        </Field>
        <Field label="Reasoning" htmlFor="ms-reasoning" error={fe(state, "reasoningMode")}
          hint="Model reasoning goes through the AI gateway: every call passes the budget and permission checks ($0 by default) and falls back to rule-based when refused. Model results wait for human review.">
          <Select id="ms-reasoning" name="reasoningMode" defaultValue={v(state, "reasoningMode", "deterministic")}>
            <option value="deterministic">Rule-based (no model call)</option>
            <option value="model">Model reasoning, if allowed</option>
          </Select>
        </Field>
      </div>
      <div className="flex justify-end"><SubmitButton pendingLabel="Queuing…">Queue mission</SubmitButton></div>
    </form>
  );
}
