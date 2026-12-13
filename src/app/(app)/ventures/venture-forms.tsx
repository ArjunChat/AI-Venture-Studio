"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { DOCUMENT_TYPES, PRODUCT_STAGES, VENTURE_STATUSES } from "@/lib/domain/constants";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
type Init = Partial<Record<string, string | number | null>>;

export function VentureForm({ action, initial, opportunities, entities = [], cancelHref }: { action: Action; initial: Init; opportunities: { id: string; title: string }[]; entities?: { id: string; name: string }[]; cancelHref: string }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const t = (name: string) => v(s, name, initial[name] as string | number | null | undefined);
  return (
    <form action={formAction} key={state.nonce} className="space-y-5">
      <FormStatus state={state} />
      <Card>
        <CardHeader title="Venture" />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="name" error={fe(s, "name")} required><Input id="name" name="name" required defaultValue={t("name")} /></Field>
          <Field label="Source opportunity" htmlFor="opportunityId" error={fe(s, "opportunityId")} hint="Only approved opportunities can become ventures.">
            <Select id="opportunityId" name="opportunityId" defaultValue={t("opportunityId")}>
              <option value="">None</option>
              {opportunities.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
            </Select>
          </Field>
          <Field label="Status" htmlFor="status"><Select id="status" name="status" defaultValue={t("status") || "proposed"}>{VENTURE_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
          <Field label="Product stage" htmlFor="productStage"><Select id="productStage" name="productStage" defaultValue={t("productStage") || "idea"}>{PRODUCT_STAGES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
          <Field label="Industry" htmlFor="industry" error={fe(s, "industry")}><Input id="industry" name="industry" defaultValue={t("industry")} /></Field>
          <Field label="Website" htmlFor="website" error={fe(s, "website")}><Input id="website" name="website" type="url" placeholder="https://" defaultValue={t("website")} /></Field>
          <Field label="Description" htmlFor="description" className="sm:col-span-2"><Textarea id="description" name="description" rows={3} defaultValue={t("description")} /></Field>
          <Field label="Business model" htmlFor="businessModel"><Textarea id="businessModel" name="businessModel" rows={3} defaultValue={t("businessModel")} /></Field>
          <Field label="Target customer" htmlFor="targetCustomer"><Textarea id="targetCustomer" name="targetCustomer" rows={3} defaultValue={t("targetCustomer")} /></Field>
          <Field label="Applicant legal entity" htmlFor="legalEntityId" error={fe(s, "legalEntityId")} hint="Who would actually apply for funding or sign contracts. Leave empty if undecided; nothing is assumed.">
            <Select id="legalEntityId" name="legalEntityId" defaultValue={t("legalEntityId")}>
              <option value="">Not decided</option>
              {entities.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </Select>
          </Field>
          <Field label="Ownership & control notes" htmlFor="ownershipNotes" error={fe(s, "ownershipNotes")} hint="Self-reported unless verified."><Textarea id="ownershipNotes" name="ownershipNotes" rows={2} defaultValue={t("ownershipNotes")} /></Field>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Reported metrics" description="Enter only real, reported numbers. Leave blank when unknown — blanks are shown as “Not reported”, never as zero." />
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <Field label="Monthly revenue (USD)" htmlFor="monthlyRevenueUsd" error={fe(s, "monthlyRevenueUsd")}><Input id="monthlyRevenueUsd" name="monthlyRevenueUsd" type="number" min={0} step="0.01" defaultValue={t("monthlyRevenueUsd")} /></Field>
          <Field label="Monthly operating cost (USD)" htmlFor="monthlyOperatingCostUsd" error={fe(s, "monthlyOperatingCostUsd")}><Input id="monthlyOperatingCostUsd" name="monthlyOperatingCostUsd" type="number" min={0} step="0.01" defaultValue={t("monthlyOperatingCostUsd")} /></Field>
          <Field label="Customers" htmlFor="customerCount" error={fe(s, "customerCount")}><Input id="customerCount" name="customerCount" type="number" min={0} step="1" defaultValue={t("customerCount")} /></Field>
          <Field label="Metrics as of" htmlFor="metricsAsOf" error={fe(s, "metricsAsOf")}><Input id="metricsAsOf" name="metricsAsOf" type="date" defaultValue={t("metricsAsOf")} /></Field>
          <Field label="Launch date" htmlFor="launchedAt" error={fe(s, "launchedAt")}><Input id="launchedAt" name="launchedAt" type="date" defaultValue={t("launchedAt")} /></Field>
          <Field label="Notes" htmlFor="notes" className="sm:col-span-3"><Textarea id="notes" name="notes" rows={4} defaultValue={t("notes")} /></Field>
        </CardBody>
      </Card>
      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={cancelHref}>Cancel</Link></Button>
        <SubmitButton>Save venture</SubmitButton>
      </div>
    </form>
  );
}

export function DocumentForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.ok ? state.nonce : undefined} className="space-y-3">
      <FormStatus state={state.ok ? undefined : state} />
      <Field label="Title" htmlFor="doc-title" error={fe(s, "title")} required><Input id="doc-title" name="title" required defaultValue={v(s, "title")} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Type" htmlFor="doc-type"><Select id="doc-type" name="docType" defaultValue={v(s, "docType", "other")}>{DOCUMENT_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
        <Field label="Link" htmlFor="doc-url" error={fe(s, "url")}><Input id="doc-url" name="url" type="url" placeholder="https://" defaultValue={v(s, "url")} /></Field>
      </div>
      <Field label="Description" htmlFor="doc-desc"><Textarea id="doc-desc" name="description" rows={2} defaultValue={v(s, "description")} /></Field>
      <p className="text-[11px] text-ink-subtle">Documents are stored as links. File upload to storage is planned for a later phase.</p>
      <div className="flex justify-end"><SubmitButton size="sm">Add document</SubmitButton></div>
    </form>
  );
}
