"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Check, MessageSquareWarning, X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { EvidenceStatusBadge } from "@/components/status";
import { APPROVAL_TYPES, RISK_LEVELS } from "@/lib/domain/constants";
import { cn } from "@/lib/utils/cn";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

export function ApprovalRequestForm({ action, initial, opportunities, ventures, evidence, cancelHref }: {
  action: Action;
  initial: { approvalType: string; title?: string; opportunityId?: string; ventureId?: string; proposedAction?: string };
  opportunities: { id: string; title: string }[];
  ventures: { id: string; name: string }[];
  evidence: { id: string; title: string; evidenceStatus: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="space-y-5">
      <FormStatus state={state} />
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Approval type" htmlFor="approvalType" required>
            <Select id="approvalType" name="approvalType" defaultValue={v(s, "approvalType", initial.approvalType)}>
              {APPROVAL_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Risk level" htmlFor="riskLevel">
            <Select id="riskLevel" name="riskLevel" defaultValue={v(s, "riskLevel", "medium")}>
              {RISK_LEVELS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Title" htmlFor="title" error={fe(s, "title")} required className="sm:col-span-2">
            <Input id="title" name="title" required maxLength={200} defaultValue={v(s, "title", initial.title)} />
          </Field>
          <Field label="Opportunity" htmlFor="opportunityId" error={fe(s, "opportunityId")}>
            <Select id="opportunityId" name="opportunityId" defaultValue={v(s, "opportunityId", initial.opportunityId)}>
              <option value="">None</option>
              {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </Select>
          </Field>
          <Field label="Venture" htmlFor="ventureId" error={fe(s, "ventureId")}>
            <Select id="ventureId" name="ventureId" defaultValue={v(s, "ventureId", initial.ventureId)}>
              <option value="">None</option>
              {ventures.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </Select>
          </Field>
          <Field label="Proposed action" htmlFor="proposedAction" error={fe(s, "proposedAction")} required className="sm:col-span-2"
            hint="Exactly what is being approved. Approval records a decision only — VentureOS never executes payments, contracts or filings.">
            <Textarea id="proposedAction" name="proposedAction" rows={3} required defaultValue={v(s, "proposedAction", initial.proposedAction)} />
          </Field>
          <Field label="Rationale" htmlFor="rationale" error={fe(s, "rationale")} className="sm:col-span-2">
            <Textarea id="rationale" name="rationale" rows={4} defaultValue={v(s, "rationale")} placeholder="Why now? What evidence supports it? What remains unvalidated?" />
          </Field>
          <Field label="Estimated financial impact (USD)" htmlFor="estimatedFinancialImpactUsd" error={fe(s, "estimatedFinancialImpactUsd")} hint="Leave blank if unknown. An estimate, not a commitment.">
            <Input id="estimatedFinancialImpactUsd" name="estimatedFinancialImpactUsd" type="number" step="0.01" defaultValue={v(s, "estimatedFinancialImpactUsd")} />
          </Field>
          <Field label="Decision needed by" htmlFor="dueAt" error={fe(s, "dueAt")}>
            <Input id="dueAt" name="dueAt" type="date" defaultValue={v(s, "dueAt")} />
          </Field>
        </CardBody>
      </Card>
      {evidence.length ? (
        <Card>
          <CardHeader title="Supporting evidence" description="Attach the evidence the decision-maker should review." />
          <CardBody className="space-y-1">
            {evidence.map((e) => (
              <label key={e.id} className="flex items-center gap-2 rounded px-2 py-1.5 text-sm text-ink-muted hover:bg-surface-2/50">
                <input type="checkbox" name="evidenceIds" value={e.id} defaultChecked className="accent-[var(--color-blue)]" />
                <span className="truncate">{e.title}</span>
                <EvidenceStatusBadge value={e.evidenceStatus} className="ml-auto" />
              </label>
            ))}
          </CardBody>
        </Card>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={cancelHref}>Cancel</Link></Button>
        <SubmitButton>Submit for approval</SubmitButton>
      </div>
    </form>
  );
}

const DECISIONS = [
  { value: "approved", label: "Approve", icon: Check, cls: "border-positive/50 bg-positive/10 text-positive" },
  { value: "changes_requested", label: "Request changes", icon: MessageSquareWarning, cls: "border-warning/50 bg-warning/10 text-warning" },
  { value: "rejected", label: "Reject", icon: X, cls: "border-danger/50 bg-danger/10 text-danger" },
] as const;

export function DecisionForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const [decision, setDecision] = useState<string>("");
  return (
    <form action={formAction} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Decision">
        {DECISIONS.map((d) => (
          <label key={d.value} className={cn("flex cursor-pointer flex-col items-center gap-1 rounded-lg border px-2 py-3 text-xs transition-colors", decision === d.value ? d.cls : "border-line text-ink-muted hover:border-line-strong")}>
            <input type="radio" name="decision" value={d.value} checked={decision === d.value} onChange={() => setDecision(d.value)} className="sr-only" required />
            <d.icon className="size-4" />{d.label}
          </label>
        ))}
      </div>
      <Field label={decision && decision !== "approved" ? "Comment (required)" : "Comment"} htmlFor="comment" error={fe(state, "comment")}>
        <Textarea id="comment" name="comment" rows={3} required={!!decision && decision !== "approved"} placeholder="Reasoning, conditions or what needs to change" />
      </Field>
      <SubmitButton className="w-full" disabled={!decision}>Record decision</SubmitButton>
    </form>
  );
}

export function CommentForm({ action, label, cta }: { action: Action; label: string; cta: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-2">
      <FormStatus state={state.ok ? undefined : state} />
      <Textarea name="comment" rows={2} required placeholder={label} aria-label={label} />
      <div className="flex justify-end"><SubmitButton size="sm" variant="secondary">{cta}</SubmitButton></div>
    </form>
  );
}
