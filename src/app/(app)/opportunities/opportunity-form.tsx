"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { OPPORTUNITY_SOURCES, OPPORTUNITY_STAGES, RESEARCH_STAGES } from "@/lib/domain/constants";

export interface OpportunityFormInitial {
  title?: string; summary?: string | null; problemStatement?: string | null; targetCustomer?: string | null;
  customerSegments?: string | null; painPoints?: string | null; proposedSolution?: string | null; monetizationModel?: string | null;
  marketSizeAssumptions?: string | null; estimatedTamUsd?: number | null; researchNotes?: string | null; categoryName?: string | null;
  tags?: string[]; stage?: string; source?: string; discoveredAt?: string;
}

export function OpportunityForm({
  action, initial = {}, categories, cancelHref, stageLocked,
}: {
  action: (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
  initial?: OpportunityFormInitial;
  categories: string[];
  cancelHref: string;
  stageLocked?: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  return (
    <form action={formAction} key={state.nonce} className="space-y-6">
      <FormStatus state={state} />
      <Card>
        <CardHeader title="Opportunity" description="What problem, for whom, and how you discovered it." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <Field label="Title" htmlFor="title" error={fe(s, "title")} className="md:col-span-2" required>
            <Input id="title" name="title" required maxLength={160} defaultValue={v(s, "title", initial.title)} placeholder="e.g. Remittance reconciliation for dental clinics" />
          </Field>
          <Field label="One-line summary" htmlFor="summary" error={fe(s, "summary")} className="md:col-span-2">
            <Input id="summary" name="summary" maxLength={2000} defaultValue={v(s, "summary", initial.summary)} />
          </Field>
          <Field label="Category / market" htmlFor="categoryName" error={fe(s, "categoryName")} hint="Pick an existing category or type a new one.">
            <Input id="categoryName" name="categoryName" list="category-options" maxLength={80} defaultValue={v(s, "categoryName", initial.categoryName)} />
            <datalist id="category-options">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Tags" htmlFor="tags" error={fe(s, "tags")} hint="Comma-separated, e.g. b2b, fintech">
            <Input id="tags" name="tags" defaultValue={v(s, "tags", initial.tags?.join(", "))} />
          </Field>
          <Field label="Stage" htmlFor="stage" error={fe(s, "stage")} hint={stageLocked ? "Controlled by the approval workflow." : "Approval stages are set by human decisions."}>
            {stageLocked ? (
              <Input id="stage" disabled value={OPPORTUNITY_STAGES.find((x) => x.value === stageLocked)?.label ?? stageLocked} />
            ) : (
              <Select id="stage" name="stage" defaultValue={v(s, "stage", initial.stage ?? "inbox")}>
                {OPPORTUNITY_STAGES.filter((x) => RESEARCH_STAGES.includes(x.value)).map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Source" htmlFor="source" error={fe(s, "source")}>
              <Select id="source" name="source" defaultValue={v(s, "source", initial.source ?? "manual")}>
                {OPPORTUNITY_SOURCES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </Select>
            </Field>
            <Field label="Discovered" htmlFor="discoveredAt" error={fe(s, "discoveredAt")}>
              <Input id="discoveredAt" name="discoveredAt" type="date" defaultValue={v(s, "discoveredAt", initial.discoveredAt)} />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Problem & customer" description="Describe the problem as observed. Record evidence separately in the Evidence tab." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <Field label="Problem statement" htmlFor="problemStatement" error={fe(s, "problemStatement")} className="md:col-span-2">
            <Textarea id="problemStatement" name="problemStatement" rows={4} defaultValue={v(s, "problemStatement", initial.problemStatement)} />
          </Field>
          <Field label="Target customer" htmlFor="targetCustomer" error={fe(s, "targetCustomer")}>
            <Textarea id="targetCustomer" name="targetCustomer" rows={3} defaultValue={v(s, "targetCustomer", initial.targetCustomer)} />
          </Field>
          <Field label="Customer segments" htmlFor="customerSegments" error={fe(s, "customerSegments")}>
            <Textarea id="customerSegments" name="customerSegments" rows={3} defaultValue={v(s, "customerSegments", initial.customerSegments)} />
          </Field>
          <Field label="Customer pain points" htmlFor="painPoints" error={fe(s, "painPoints")} className="md:col-span-2">
            <Textarea id="painPoints" name="painPoints" rows={4} defaultValue={v(s, "painPoints", initial.painPoints)} placeholder="One per line" />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Solution, market & business model" description="Market figures here are assumptions until supported by evidence." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          <Field label="Potential solution" htmlFor="proposedSolution" error={fe(s, "proposedSolution")}>
            <Textarea id="proposedSolution" name="proposedSolution" rows={4} defaultValue={v(s, "proposedSolution", initial.proposedSolution)} />
          </Field>
          <Field label="Monetization model" htmlFor="monetizationModel" error={fe(s, "monetizationModel")}>
            <Textarea id="monetizationModel" name="monetizationModel" rows={4} defaultValue={v(s, "monetizationModel", initial.monetizationModel)} placeholder="e.g. per-seat SaaS, usage-based, marketplace take rate" />
          </Field>
          <Field label="Market size assumptions" htmlFor="marketSizeAssumptions" error={fe(s, "marketSizeAssumptions")} className="md:col-span-2" hint="State the reasoning and inputs (e.g. # of businesses × price). Unverified by default.">
            <Textarea id="marketSizeAssumptions" name="marketSizeAssumptions" rows={3} defaultValue={v(s, "marketSizeAssumptions", initial.marketSizeAssumptions)} />
          </Field>
          <Field label="Estimated TAM (USD, assumption)" htmlFor="estimatedTamUsd" error={fe(s, "estimatedTamUsd")}>
            <Input id="estimatedTamUsd" name="estimatedTamUsd" type="number" min={0} step="1" defaultValue={v(s, "estimatedTamUsd", initial.estimatedTamUsd)} />
          </Field>
          <Field label="Research notes" htmlFor="researchNotes" error={fe(s, "researchNotes")} className="md:col-span-2">
            <Textarea id="researchNotes" name="researchNotes" rows={5} defaultValue={v(s, "researchNotes", initial.researchNotes)} />
          </Field>
        </CardBody>
      </Card>

      <div className="flex justify-end gap-2">
        <Button asChild variant="ghost"><Link href={cancelHref}>Cancel</Link></Button>
        <SubmitButton>Save opportunity</SubmitButton>
      </div>
    </form>
  );
}
