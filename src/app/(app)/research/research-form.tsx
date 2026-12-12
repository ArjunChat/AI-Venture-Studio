"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Card, CardBody } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { RESEARCH_DOC_STATUSES, RESEARCH_DOC_TYPES } from "@/lib/domain/constants";

export function ResearchForm({ action, initial = {}, opportunities, cancelHref }: {
  action: (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
  initial?: { title?: string; opportunityId?: string | null; docType?: string; status?: string; content?: string };
  opportunities: { id: string; title: string }[];
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="space-y-5">
      <FormStatus state={state} />
      <Card>
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <Field label="Title" htmlFor="title" error={fe(s, "title")} required className="sm:col-span-3">
            <Input id="title" name="title" required maxLength={200} defaultValue={v(s, "title", initial.title)} />
          </Field>
          <Field label="Opportunity" htmlFor="opportunityId" error={fe(s, "opportunityId")}>
            <Select id="opportunityId" name="opportunityId" defaultValue={v(s, "opportunityId", initial.opportunityId)}>
              <option value="">Not linked</option>
              {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </Select>
          </Field>
          <Field label="Type" htmlFor="docType">
            <Select id="docType" name="docType" defaultValue={v(s, "docType", initial.docType ?? "memo")}>
              {RESEARCH_DOC_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Status" htmlFor="status">
            <Select id="status" name="status" defaultValue={v(s, "status", initial.status ?? "draft")}>
              {RESEARCH_DOC_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          </Field>
          <Field label="Content" htmlFor="content" error={fe(s, "content")} className="sm:col-span-3"
            hint="Plain text. Separate what you observed from what you infer, and cite sources by recording them as evidence.">
            <Textarea id="content" name="content" rows={22} className="font-mono text-[13px] leading-relaxed" defaultValue={v(s, "content", initial.content)} />
          </Field>
        </CardBody>
      </Card>
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={cancelHref}>Cancel</Link></Button>
        <SubmitButton>Save document</SubmitButton>
      </div>
    </form>
  );
}
