"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/misc";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { CONFIDENCE_LEVELS, EVIDENCE_CATEGORIES, EVIDENCE_STATUSES } from "@/lib/domain/constants";
import { cn } from "@/lib/utils/cn";

export interface EvidenceInitial {
  opportunityId?: string; title?: string; description?: string | null; sourceUrl?: string | null; sourceName?: string | null;
  category?: string; evidenceStatus?: string; collectedAt?: string | null; customerSegment?: string | null; painPoint?: string | null;
  observation?: string | null; confidence?: string; notes?: string | null; verifiedByName?: string | null;
}

export function EvidenceForm({ action, initial = {}, opportunities, cancelHref }: {
  action: (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
  initial?: EvidenceInitial;
  opportunities: { id: string; title: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const [status, setStatus] = useState(v(s, "evidenceStatus", initial.evidenceStatus ?? "unverified_claim"));
  const alreadyVerified = initial.evidenceStatus === "verified_fact";

  return (
    <form action={formAction} key={state.nonce} className="space-y-5">
      <FormStatus state={state} />
      <Card>
        <CardHeader title="Classification" description="Be explicit about how much this evidence can be trusted." />
        <CardBody className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Evidence status">
            {EVIDENCE_STATUSES.map((o) => (
              <label key={o.value} className={cn("cursor-pointer rounded-lg border p-3 text-sm transition-colors", status === o.value ? "border-blue/60 bg-blue/10" : "border-line hover:border-line-strong")}>
                <input type="radio" name="evidenceStatus" value={o.value} checked={status === o.value} onChange={() => setStatus(o.value)} className="sr-only" />
                <span className="font-medium text-ink">{o.label}</span>
                <span className="mt-1 block text-xs text-ink-subtle">{o.description}</span>
              </label>
            ))}
          </div>
          {status === "verified_fact" ? (
            <Callout tone="info" title={alreadyVerified ? `Verified by ${initial.verifiedByName ?? "a team member"}` : "You will be recorded as the verifier"}>
              A verified fact must cite a source URL that you have personally checked. Verification is attributed and audit-logged.
            </Callout>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Opportunity" htmlFor="opportunityId" error={fe(s, "opportunityId")} required>
              <Select id="opportunityId" name="opportunityId" required defaultValue={v(s, "opportunityId", initial.opportunityId)}>
                <option value="">Select…</option>
                {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
              </Select>
            </Field>
            <Field label="Category" htmlFor="category" error={fe(s, "category")} required>
              <Select id="category" name="category" defaultValue={v(s, "category", initial.category ?? "customer_complaint")}>
                {EVIDENCE_CATEGORIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
            <Field label="Confidence" htmlFor="confidence">
              <Select id="confidence" name="confidence" defaultValue={v(s, "confidence", initial.confidence ?? "medium")}>
                {CONFIDENCE_LEVELS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </Select>
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Source" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Title" htmlFor="title" error={fe(s, "title")} required className="sm:col-span-2">
            <Input id="title" name="title" required maxLength={200} defaultValue={v(s, "title", initial.title)} placeholder="e.g. Reddit thread: practice managers on insurance reconciliation" />
          </Field>
          <Field label="Source URL" htmlFor="sourceUrl" error={fe(s, "sourceUrl")} required={status === "verified_fact"}>
            <Input id="sourceUrl" name="sourceUrl" type="url" placeholder="https://" defaultValue={v(s, "sourceUrl", initial.sourceUrl)} />
          </Field>
          <Field label="Source name" htmlFor="sourceName" error={fe(s, "sourceName")}>
            <Input id="sourceName" name="sourceName" maxLength={200} defaultValue={v(s, "sourceName", initial.sourceName)} placeholder="e.g. r/dentistry, Gartner, G2" />
          </Field>
          <Field label="Date collected" htmlFor="collectedAt" error={fe(s, "collectedAt")}>
            <Input id="collectedAt" name="collectedAt" type="date" defaultValue={v(s, "collectedAt", initial.collectedAt)} />
          </Field>
          <Field label="Customer segment" htmlFor="customerSegment" error={fe(s, "customerSegment")}>
            <Input id="customerSegment" name="customerSegment" defaultValue={v(s, "customerSegment", initial.customerSegment)} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Content" />
        <CardBody className="grid gap-4">
          <Field label="Pain point identified" htmlFor="painPoint" error={fe(s, "painPoint")}>
            <Textarea id="painPoint" name="painPoint" rows={2} defaultValue={v(s, "painPoint", initial.painPoint)} />
          </Field>
          <Field label="Description / excerpt" htmlFor="description" error={fe(s, "description")} hint="Quote the source accurately. Do not paraphrase claims into facts.">
            <Textarea id="description" name="description" rows={4} defaultValue={v(s, "description", initial.description)} />
          </Field>
          <Field label="Observation" htmlFor="observation" error={fe(s, "observation")} hint="Your interpretation — kept separate from the source content.">
            <Textarea id="observation" name="observation" rows={3} defaultValue={v(s, "observation", initial.observation)} />
          </Field>
          <Field label="Notes" htmlFor="notes" error={fe(s, "notes")}>
            <Textarea id="notes" name="notes" rows={2} defaultValue={v(s, "notes", initial.notes)} />
          </Field>
        </CardBody>
      </Card>
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={cancelHref}>Cancel</Link></Button>
        <SubmitButton>Save evidence</SubmitButton>
      </div>
    </form>
  );
}
