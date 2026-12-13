"use client";

import { useActionState } from "react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import {
  ELIGIBILITY_STATUSES, FUNDING_APPLICATION_STATUSES, FUNDING_PRIORITIES, FUNDING_PROGRAM_TYPES, LEGAL_ENTITY_STATUSES, LEGAL_ENTITY_TYPES,
} from "@/lib/domain/constants";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;
type Init = Record<string, unknown>;
const str = (x: unknown) => (x == null ? null : typeof x === "number" ? x : String(x));

export function EntityForm({ action, initial = {}, submitLabel }: { action: Action; initial?: Init; submitLabel: string }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const t = (k: string) => v(s, k, str(initial[k]) as string | number | null);
  const tri = initial.isForProfit === true ? "yes" : initial.isForProfit === false ? "no" : "unknown";
  return (
    <form action={formAction} key={initial.id ? undefined : state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Name" htmlFor="e-name" error={fe(s, "name")} required className="sm:col-span-2"><Input id="e-name" name="name" required defaultValue={t("name")} placeholder="e.g. Founder (unincorporated)" /></Field>
      <Field label="Type" htmlFor="e-type"><Select id="e-type" name="entityType" defaultValue={t("entityType") || "unincorporated_individual"}>{LEGAL_ENTITY_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Status" htmlFor="e-status"><Select id="e-status" name="status" defaultValue={t("status") || "unincorporated"}>{LEGAL_ENTITY_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Country" htmlFor="e-country" error={fe(s, "jurisdictionCountry")}><Input id="e-country" name="jurisdictionCountry" defaultValue={t("jurisdictionCountry")} /></Field>
      <Field label="State / region" htmlFor="e-region" error={fe(s, "jurisdictionRegion")}><Input id="e-region" name="jurisdictionRegion" defaultValue={t("jurisdictionRegion")} /></Field>
      <Field label="Principal location" htmlFor="e-loc" error={fe(s, "principalLocation")}><Input id="e-loc" name="principalLocation" defaultValue={t("principalLocation")} /></Field>
      <Field label="Formation date" htmlFor="e-formed" error={fe(s, "formationDate")}><Input id="e-formed" name="formationDate" type="date" defaultValue={t("formationDate")} /></Field>
      <Field label="For-profit?" htmlFor="e-fp"><Select id="e-fp" name="isForProfit" defaultValue={v(s, "isForProfit", tri) as string}><option value="unknown">Unknown</option><option value="yes">Yes</option><option value="no">No</option></Select></Field>
      <Field label="US ownership %" htmlFor="e-us" error={fe(s, "usOwnershipPct")} hint="Leave empty if unknown."><Input id="e-us" name="usOwnershipPct" type="number" min={0} max={100} step="0.01" defaultValue={t("usOwnershipPct")} /></Field>
      <Field label="Employees" htmlFor="e-emp" error={fe(s, "employeeCount")}><Input id="e-emp" name="employeeCount" type="number" min={0} step="1" defaultValue={t("employeeCount")} /></Field>
      <Field label="Ownership" htmlFor="e-own" className="sm:col-span-2" hint="Who owns it and in what shares."><Textarea id="e-own" name="ownershipNotes" rows={2} defaultValue={t("ownershipNotes")} /></Field>
      <Field label="Control" htmlFor="e-ctl" className="sm:col-span-2" hint="Who manages and controls decisions."><Textarea id="e-ctl" name="controlNotes" rows={2} defaultValue={t("controlNotes")} /></Field>
      <Field label="Notes" htmlFor="e-notes" className="sm:col-span-2"><Textarea id="e-notes" name="notes" rows={2} defaultValue={t("notes")} /></Field>
      <Checkbox name="markVerified" label="I have verified these details (records me as verifier, now)" className="sm:col-span-2" />
      <Field label="Verification basis" htmlFor="e-basis" error={fe(s, "verificationBasis")} className="sm:col-span-2" hint="e.g. state registry record, formation documents, professional confirmation.">
        <Input id="e-basis" name="verificationBasis" defaultValue={t("verificationBasis")} />
      </Field>
      <p className="text-[11px] text-ink-subtle sm:col-span-2">Do not enter tax IDs, SSNs/EINs or bank details. Recording an entity does not form or register anything.</p>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">{submitLabel}</SubmitButton></div>
    </form>
  );
}

export function ProgramForm({ action, initial = {}, submitLabel }: { action: Action; initial?: Init; submitLabel: string }) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const t = (k: string) => v(s, k, str(initial[k]) as string | number | null);
  const area = (k: string, label: string, rows = 2, hint?: string) => (
    <Field label={label} htmlFor={`p-${k}`} error={fe(s, k)} className="sm:col-span-2" hint={hint}><Textarea id={`p-${k}`} name={k} rows={rows} defaultValue={t(k)} /></Field>
  );
  return (
    <form action={formAction} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Program name" htmlFor="p-name" error={fe(s, "name")} required><Input id="p-name" name="name" required defaultValue={t("name")} /></Field>
      <Field label="Sponsor" htmlFor="p-sponsor" error={fe(s, "sponsor")}><Input id="p-sponsor" name="sponsor" defaultValue={t("sponsor")} /></Field>
      <Field label="Type" htmlFor="p-type" error={fe(s, "programType")}><Select id="p-type" name="programType" defaultValue={t("programType") || "federal_grant"}>{FUNDING_PROGRAM_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Official application URL" htmlFor="p-url" error={fe(s, "officialUrl")} hint="The sponsor's own page (https)."><Input id="p-url" name="officialUrl" type="url" placeholder="https://" defaultValue={t("officialUrl")} /></Field>
      <Field label="Amount from (USD)" htmlFor="p-min" error={fe(s, "amountMinUsd")}><Input id="p-min" name="amountMinUsd" type="number" min={0} step="0.01" defaultValue={t("amountMinUsd")} /></Field>
      <Field label="Amount up to (USD)" htmlFor="p-max" error={fe(s, "amountMaxUsd")}><Input id="p-max" name="amountMaxUsd" type="number" min={0} step="0.01" defaultValue={t("amountMaxUsd")} /></Field>
      <Field label="Deadline" htmlFor="p-deadline" error={fe(s, "deadline")}><Input id="p-deadline" name="deadline" type="date" defaultValue={t("deadline")} /></Field>
      <Field label="Deadline note" htmlFor="p-dnote" error={fe(s, "deadlineNote")} hint="e.g. rolling, quarterly cycles."><Input id="p-dnote" name="deadlineNote" defaultValue={t("deadlineNote")} /></Field>
      {area("benefitDescription", "Benefit (amount or in-kind)")}
      {area("eligibilityRules", "Eligibility rules (as stated by the sponsor)", 3)}
      {area("entityRequirements", "Company structure requirements")}
      {area("ownershipRequirements", "Ownership & control requirements")}
      {area("geographicRestrictions", "Geographic restrictions")}
      {area("permittedUseOfFunds", "Permitted use of funds")}
      {area("matchingRequirements", "Matching requirements")}
      {area("reportingRequirements", "Reporting requirements")}
      <Checkbox name="takesEquity" defaultChecked={!!initial.takesEquity} label="Takes equity (not non-dilutive)" className="sm:col-span-2" />
      <Field label="Source status" htmlFor="p-src" error={fe(s, "sourceStatus")} hint="Choose “verified” only after checking the official page just now.">
        <Select id="p-src" name="sourceStatus" defaultValue={t("sourceStatus") || "unverified"}>
          <option value="unverified">Not verified</option><option value="verified">I verified the official source now</option><option value="outdated">Needs re-check</option>
        </Select>
      </Field>
      <Field label="Verification note" htmlFor="p-snote" error={fe(s, "sourceNote")} hint="What you checked (page, solicitation number, date)."><Input id="p-snote" name="sourceNote" defaultValue={t("sourceNote")} /></Field>
      {area("notes", "Notes")}
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">{submitLabel}</SubmitButton></div>
    </form>
  );
}

export function AssessmentForm({ action, programId, initial = {}, ventures, entities, submitLabel }: {
  action: Action; programId: string; initial?: Init; ventures: { id: string; name: string }[]; entities: { id: string; name: string; verified: boolean }[]; submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, {});
  const s = state;
  const t = (k: string) => v(s, k, str(initial[k]) as string | number | null);
  const id = (k: string) => `${initial.id ?? "new"}-${k}`;
  return (
    <form action={formAction} key={initial.id ? undefined : state.ok ? state.nonce : undefined} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="programId" value={programId} />
      <div className="sm:col-span-2"><FormStatus state={state} /></div>
      <Field label="Venture" htmlFor={id("v")} error={fe(s, "ventureId")}><Select id={id("v")} name="ventureId" defaultValue={t("ventureId")}><option value="">None</option>{ventures.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select></Field>
      <Field label="Actual applicant entity" htmlFor={id("e")} error={fe(s, "legalEntityId")} hint="Assess the entity that would really apply — not a future structure.">
        <Select id={id("e")} name="legalEntityId" defaultValue={t("legalEntityId")}><option value="">Not decided</option>{entities.map((o) => <option key={o.id} value={o.id}>{o.name}{o.verified ? "" : " (unverified)"}</option>)}</Select>
      </Field>
      <Field label="Eligibility" htmlFor={id("el")} error={fe(s, "eligibilityStatus")}>
        <Select id={id("el")} name="eligibilityStatus" defaultValue={t("eligibilityStatus") || "not_assessed"}>{ELIGIBILITY_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
      </Field>
      <Field label="Application status" htmlFor={id("as")} error={fe(s, "applicationStatus")}>
        <Select id={id("as")} name="applicationStatus" defaultValue={t("applicationStatus") || "identified"}>{FUNDING_APPLICATION_STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
      </Field>
      <Field label="Eligibility rationale" htmlFor={id("r")} className="sm:col-span-2" hint="Map each stated requirement to the applicant's actual facts."><Textarea id={id("r")} name="eligibilityRationale" rows={3} defaultValue={t("eligibilityRationale")} /></Field>
      <Field label="Open questions" htmlFor={id("q")} className="sm:col-span-2" hint="Anything a lawyer, accountant or the sponsor must confirm."><Textarea id={id("q")} name="openQuestions" rows={2} defaultValue={t("openQuestions")} /></Field>
      <Field label="Verification basis" htmlFor={id("b")} error={fe(s, "eligibilityBasis")} className="sm:col-span-2" hint="Required for “Verified eligible”: e.g. program officer email of <date>, counsel's confirmation.">
        <Input id={id("b")} name="eligibilityBasis" defaultValue={t("eligibilityBasis")} />
      </Field>
      <Field label="Fit notes" htmlFor={id("f")} className="sm:col-span-2" hint="Is this a genuine fit for the venture's technology and plans?"><Textarea id={id("f")} name="fitNotes" rows={2} defaultValue={t("fitNotes")} /></Field>
      <Field label="Priority" htmlFor={id("p")}><Select id={id("p")} name="priority" defaultValue={t("priority") || "medium"}>{FUNDING_PRIORITIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
      <Field label="Next action due" htmlFor={id("d")} error={fe(s, "nextActionDue")}><Input id={id("d")} name="nextActionDue" type="date" defaultValue={t("nextActionDue")} /></Field>
      <Field label="Next action" htmlFor={id("n")} className="sm:col-span-2"><Input id={id("n")} name="nextAction" defaultValue={t("nextAction")} /></Field>
      <div className="flex justify-end sm:col-span-2"><SubmitButton size="sm">{submitLabel}</SubmitButton></div>
    </form>
  );
}

export function RequestApprovalForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <FormStatus state={state} />
      <Textarea name="rationale" rows={2} placeholder="Why apply? (optional)" aria-label="Rationale" />
      <SubmitButton size="sm" variant="gold" pendingLabel="Requesting…">Request approval to apply</SubmitButton>
      <p className="text-[11px] text-ink-subtle">Approval authorizes a person to apply outside VentureOS. Nothing is submitted, signed or represented by the system.</p>
    </form>
  );
}
