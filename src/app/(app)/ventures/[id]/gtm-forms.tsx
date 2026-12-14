"use client";

/**
 * Client editors for the venture GTM & Revenue workspace. Structured editors
 * keep their state locally and submit one JSON "payload" field; the server
 * validates it with the same zod schemas the API uses.
 */
import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FormStatus, SubmitButton, fe, v, type ClientActionState } from "@/components/forms/form-kit";
import { BUSINESS_MODELS, type BusinessModel } from "@/lib/intelligence/business-models";
import { BASES, type Basis } from "@/lib/gtm/basis";
import { ALTERNATIVE_KINDS, STAKEHOLDER_KINDS, type CustomerProfile } from "@/lib/gtm/customer";
import { CHANNEL_CRITERIA, CHANNELS, type Channel } from "@/lib/gtm/channels";
import { COMPENSATION_TYPES, type Compensation } from "@/lib/gtm/commissions";
import { PRICING_APPROACHES, requiredSections, sectionLabel, sectionPrompt, type Funnel, type GtmStrategy, type Kpi, type SectionKey } from "@/lib/gtm/strategy";
import { INPUT_DEFS, MODEL_INPUTS, REVENUE_MODEL_TYPES, SCENARIOS, type InputKey, type InputValues, type RevenueModelType } from "@/lib/gtm/revenue";
import { PARTNER_TYPES } from "@/lib/gtm/schemas";

type Action = (p: ClientActionState, fd: FormData) => Promise<ClientActionState>;

const splitSources = (s: string) => s.split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
const numOrNull = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------
export function MessageActionButton({ action, label, pendingLabel, variant = "secondary" }: { action: Action; label: React.ReactNode; pendingLabel: string; variant?: "primary" | "secondary" }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-2">
      <SubmitButton size="sm" variant={variant} pendingLabel={pendingLabel}>{label}</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}

function JsonForm({ action, payload, children, submitLabel }: { action: Action; payload: unknown; children: React.ReactNode; submitLabel: string }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="space-y-4">
      <FormStatus state={state} />
      {state.fieldErrors ? (
        <ul className="list-disc pl-5 text-xs text-danger">
          {Object.entries(state.fieldErrors).slice(0, 8).map(([k, msgs]) => <li key={k}><span className="font-mono">{k}</span>: {msgs[0]}</li>)}
        </ul>
      ) : null}
      {children}
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <div className="flex justify-end"><SubmitButton>{submitLabel}</SubmitButton></div>
    </form>
  );
}

function BasisFields({ id, basis, sources, onChange }: { id: string; basis: Basis; sources: string[]; onChange: (b: Basis, s: string[]) => void }) {
  const [raw, setRaw] = useState(sources.join("\n"));
  return (
    <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
      <Select aria-label="Basis" id={`${id}-basis`} value={basis} onChange={(e) => onChange(e.target.value as Basis, splitSources(raw))}>
        {BASES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
      </Select>
      <Input
        aria-label="Sources"
        placeholder={basis === "research_backed" ? "Source URL(s) or evidence id(s) — required" : "Sources (optional)"}
        value={raw}
        onChange={(e) => { setRaw(e.target.value); onChange(basis, splitSources(e.target.value)); }}
      />
    </div>
  );
}

export function BusinessModelForm({ action, value, source }: { action: Action; value: BusinessModel | null; source: "plan" | "evaluation" | null }) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <Field label="Business model" htmlFor="gtm-bm" className="min-w-56 flex-1" hint={source === "evaluation" ? "Taken from the opportunity's latest evaluation until you save one here." : "Shapes the customer profile, GTM playbook, channel weights and funnel."}>
        <Select id="gtm-bm" name="businessModel" defaultValue={value ?? ""}>
          <option value="">Not set</option>
          {BUSINESS_MODELS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </Field>
      <SubmitButton size="sm">Save</SubmitButton>
      <div className="basis-full"><FormStatus state={state} /></div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Customer profile
// ---------------------------------------------------------------------------
type FieldDef = { key: string; label: string; kind: "text" | "textarea" | "rating" | "number" | "select" | "side"; options?: readonly { value: string; label: string }[]; required?: boolean };
type ListKey = Exclude<keyof CustomerProfile, "icp">;

const LIST_SECTIONS: { key: ListKey; label: string; fields: FieldDef[]; hint?: string }[] = [
  { key: "segments", label: "Customer segments", hint: "Rate 1–5. At least two ratings are needed to rank a segment.", fields: [
    { key: "name", label: "Segment", kind: "text", required: true }, { key: "description", label: "Description", kind: "textarea" }, { key: "side", label: "Side", kind: "side" },
    { key: "painSeverity", label: "Pain severity", kind: "rating" }, { key: "reachability", label: "Reachability", kind: "rating" }, { key: "willingnessToPay", label: "Willingness to pay", kind: "rating" },
  ] },
  { key: "personas", label: "Buyer personas", fields: [
    { key: "name", label: "Persona", kind: "text", required: true }, { key: "role", label: "Role", kind: "text", required: true }, { key: "side", label: "Side", kind: "side" },
    { key: "goals", label: "Goals", kind: "textarea" }, { key: "pains", label: "Pains", kind: "textarea" },
  ] },
  { key: "stakeholders", label: "Decision-makers & purchasing stakeholders", fields: [
    { key: "role", label: "Role", kind: "text", required: true }, { key: "kind", label: "Kind", kind: "select", options: STAKEHOLDER_KINDS }, { key: "concerns", label: "Concerns", kind: "textarea" },
  ] },
  { key: "pains", label: "Pain points", fields: [{ key: "text", label: "Pain", kind: "text", required: true }, { key: "detail", label: "Detail", kind: "textarea" }] },
  { key: "triggers", label: "Purchasing triggers", fields: [{ key: "text", label: "Trigger", kind: "text", required: true }, { key: "detail", label: "Detail", kind: "textarea" }] },
  { key: "wtp", label: "Willingness-to-pay hypotheses", hint: "Enter prices only if you have them. Nothing is filled in for you.", fields: [
    { key: "segment", label: "Segment", kind: "text", required: true }, { key: "statement", label: "Hypothesis", kind: "textarea", required: true },
    { key: "priceLowUsd", label: "Low (USD)", kind: "number" }, { key: "priceHighUsd", label: "High (USD)", kind: "number" }, { key: "unit", label: "Unit (e.g. per month)", kind: "text" },
  ] },
  { key: "objections", label: "Objections", fields: [{ key: "objection", label: "Objection", kind: "text", required: true }, { key: "response", label: "Response", kind: "textarea" }] },
  { key: "alternatives", label: "Alternatives & substitutes", fields: [
    { key: "name", label: "Alternative", kind: "text", required: true }, { key: "kind", label: "Kind", kind: "select", options: ALTERNATIVE_KINDS }, { key: "weakness", label: "Weakness", kind: "textarea" },
  ] },
];

const SIDES = [{ value: "customer", label: "Customer" }, { value: "demand", label: "Demand side (buyers)" }, { value: "supply", label: "Supply side (sellers)" }];

type Row = Record<string, unknown> & { basis: Basis; sources?: string[] };

function RowFields({ fields, row, onChange, idPrefix }: { fields: FieldDef[]; row: Row; onChange: (r: Row) => void; idPrefix: string }) {
  const set = (k: string, val: unknown) => onChange({ ...row, [k]: val });
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {fields.map((f) => {
        const id = `${idPrefix}-${f.key}`;
        const cur = row[f.key];
        let input: React.ReactNode;
        if (f.kind === "textarea") input = <Textarea id={id} rows={2} value={String(cur ?? "")} onChange={(e) => set(f.key, e.target.value || null)} />;
        else if (f.kind === "rating") input = (
          <Select id={id} value={cur == null ? "" : String(cur)} onChange={(e) => set(f.key, e.target.value ? Number(e.target.value) : null)}>
            <option value="">Not assessed</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
        );
        else if (f.kind === "number") input = <Input id={id} type="number" min={0} step="any" inputMode="decimal" value={cur == null ? "" : String(cur)} onChange={(e) => set(f.key, numOrNull(e.target.value))} />;
        else if (f.kind === "select" || f.kind === "side") {
          const opts = f.kind === "side" ? SIDES : f.options!;
          input = <Select id={id} value={String(cur ?? opts[0].value)} onChange={(e) => set(f.key, e.target.value)}>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
        } else input = <Input id={id} value={String(cur ?? "")} onChange={(e) => set(f.key, e.target.value)} />;
        return <Field key={f.key} label={f.label} htmlFor={id} required={f.required} className={f.kind === "textarea" ? "sm:col-span-2" : undefined}>{input}</Field>;
      })}
    </div>
  );
}

function blankRow(fields: FieldDef[]): Row {
  const r: Row = { basis: "assumption", sources: [] };
  for (const f of fields) r[f.key] = f.kind === "select" ? f.options![0].value : f.kind === "side" ? "customer" : f.kind === "text" && f.required ? "" : null;
  return r;
}

export function CustomerProfileEditor({ action, initial }: { action: Action; initial: CustomerProfile }) {
  const [p, setP] = useState<CustomerProfile>(initial);
  const icp = p.icp ?? { description: "", mustHave: [], disqualifiers: [], basis: "assumption" as Basis, sources: [] };
  return (
    <JsonForm action={action} payload={p} submitLabel="Save customer profile">
      <fieldset className="space-y-2 rounded-lg border border-line p-3">
        <legend className="px-1 text-xs font-medium text-ink-muted">Ideal customer profile</legend>
        <Textarea aria-label="ICP description" rows={2} value={icp.description} placeholder="Who is the ideal first customer?" onChange={(e) => setP({ ...p, icp: e.target.value.trim() ? { ...icp, description: e.target.value } : null })} />
        <div className="grid gap-2 sm:grid-cols-2">
          <Textarea aria-label="Must-have traits" rows={2} placeholder="Must-have traits (one per line)" value={icp.mustHave.join("\n")} onChange={(e) => setP({ ...p, icp: { ...icp, mustHave: e.target.value.split("\n") } })} />
          <Textarea aria-label="Disqualifiers" rows={2} placeholder="Disqualifiers (one per line)" value={icp.disqualifiers.join("\n")} onChange={(e) => setP({ ...p, icp: { ...icp, disqualifiers: e.target.value.split("\n") } })} />
        </div>
        <BasisFields id="icp" basis={icp.basis} sources={icp.sources ?? []} onChange={(basis, sources) => setP({ ...p, icp: { ...icp, basis, sources } })} />
      </fieldset>
      {LIST_SECTIONS.map((sec) => {
        const rows = p[sec.key] as unknown as Row[];
        const setRows = (next: Row[]) => setP({ ...p, [sec.key]: next });
        return (
          <details key={sec.key} className="rounded-lg border border-line" open={rows.length > 0 && rows.length < 4}>
            <summary className="cursor-pointer px-3 py-2 text-sm text-ink">{sec.label} <span className="text-xs text-ink-subtle">({rows.length})</span></summary>
            <div className="space-y-3 border-t border-line p-3">
              {sec.hint ? <p className="text-xs text-ink-subtle">{sec.hint}</p> : null}
              {rows.map((row, i) => (
                <div key={i} className="space-y-2 rounded-md border border-line p-3">
                  <RowFields fields={sec.fields} row={row} idPrefix={`${sec.key}-${i}`} onChange={(r) => setRows(rows.map((x, j) => (j === i ? r : x)))} />
                  <div className="flex items-start gap-2">
                    <div className="flex-1"><BasisFields id={`${sec.key}-${i}`} basis={row.basis} sources={row.sources ?? []} onChange={(basis, sources) => setRows(rows.map((x, j) => (j === i ? { ...x, basis, sources } : x)))} /></div>
                    <Button type="button" size="icon" variant="ghost" aria-label={`Remove ${sec.label} item`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 /></Button>
                  </div>
                </div>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={() => setRows([...rows, blankRow(sec.fields)])}><Plus />Add</Button>
            </div>
          </details>
        );
      })}
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// GTM strategy
// ---------------------------------------------------------------------------
export function StrategyEditor({ action, initial, model, recommendedPricing }: { action: Action; initial: GtmStrategy; model: BusinessModel | null; recommendedPricing: string[] }) {
  const [s, setS] = useState<GtmStrategy>(initial);
  const keys = requiredSections(model);
  const setSection = (k: SectionKey, patch: Partial<{ text: string; basis: Basis; sources: string[] }>) => {
    const cur = s.sections[k] ?? { text: "", basis: "assumption" as Basis, sources: [] };
    setS({ ...s, sections: { ...s.sections, [k]: { ...cur, ...patch } } });
  };
  return (
    <JsonForm action={action} payload={s} submitLabel="Save GTM strategy">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pricing approach" htmlFor="gtm-pricing" hint={recommendedPricing.length ? `Typical for this model: ${recommendedPricing.join(", ")}` : undefined}>
          <Select id="gtm-pricing" value={s.pricingApproach ?? ""} onChange={(e) => setS({ ...s, pricingApproach: (e.target.value || null) as GtmStrategy["pricingApproach"] })}>
            <option value="">Not chosen</option>
            {PRICING_APPROACHES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </Field>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-xs font-medium text-ink-muted">Primary acquisition channels (1–3 recommended)</legend>
          <div className="grid max-h-40 grid-cols-1 gap-1 overflow-y-auto rounded-md border border-line p-2">
            {CHANNELS.map((c) => (
              <Checkbox key={c.value} label={c.label} checked={s.primaryChannels.includes(c.value)}
                onChange={(e) => setS({ ...s, primaryChannels: e.target.checked ? [...s.primaryChannels, c.value] : s.primaryChannels.filter((x) => x !== c.value) })} />
            ))}
          </div>
        </fieldset>
      </div>
      {keys.map((k) => {
        const cur = s.sections[k];
        return (
          <div key={k} className="space-y-2 rounded-lg border border-line p-3">
            <label htmlFor={`sec-${k}`} className="text-sm font-medium text-ink">{sectionLabel(k)}</label>
            <p className="text-xs text-ink-subtle">{sectionPrompt(k)}</p>
            <Textarea id={`sec-${k}`} rows={3} value={cur?.text ?? ""} onChange={(e) => setSection(k, { text: e.target.value })} />
            <BasisFields id={`sec-${k}`} basis={cur?.basis ?? "assumption"} sources={cur?.sources ?? []} onChange={(basis, sources) => setSection(k, { basis, sources })} />
          </div>
        );
      })}
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// Funnel & KPIs
// ---------------------------------------------------------------------------
export function FunnelEditor({ action, initial }: { action: Action; initial: Funnel }) {
  const [f, setF] = useState<Funnel>(initial);
  return (
    <JsonForm action={action} payload={f} submitLabel="Save funnel">
      <Field label="Target new customers per month" htmlFor="funnel-target" hint="A goal you set, not a forecast.">
        <Input id="funnel-target" type="number" min={0} inputMode="numeric" value={f.targetPerMonth ?? ""} onChange={(e) => setF({ ...f, targetPerMonth: numOrNull(e.target.value) })} />
      </Field>
      <ol className="space-y-2">
        {f.stages.map((st, i) => (
          <li key={st.key} className="grid items-end gap-2 rounded-md border border-line p-2 sm:grid-cols-[1fr_140px_170px]">
            <span className="text-sm text-ink">{st.label}</span>
            {i < f.stages.length - 1 ? (
              <>
                <Input aria-label={`${st.label} conversion %`} type="number" min={0} max={100} step="any" placeholder="→ next, %" value={st.conversionPct ?? ""}
                  onChange={(e) => setF({ ...f, stages: f.stages.map((x, j) => (j === i ? { ...x, conversionPct: numOrNull(e.target.value) } : x)) })} />
                <Select aria-label={`${st.label} basis`} value={st.basis} onChange={(e) => setF({ ...f, stages: f.stages.map((x, j) => (j === i ? { ...x, basis: e.target.value as Basis } : x)) })}>
                  {BASES.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}
                </Select>
              </>
            ) : <span className="text-xs text-ink-subtle sm:col-span-2">Final stage</span>}
          </li>
        ))}
      </ol>
    </JsonForm>
  );
}

export function KpiEditor({ action, initial }: { action: Action; initial: Kpi[] }) {
  const [k, setK] = useState<Kpi[]>(initial);
  const set = (i: number, patch: Partial<Kpi>) => setK(k.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <JsonForm action={action} payload={k} submitLabel="Save KPIs">
      <p className="text-xs text-ink-subtle">Actual values are reported by a person with the date they refer to. VentureOS never fills them in.</p>
      <ul className="space-y-2">
        {k.map((x, i) => (
          <li key={x.key} className="grid items-center gap-2 rounded-md border border-line p-2 sm:grid-cols-[1fr_110px_110px_150px]">
            <span className="text-sm text-ink">{x.label} <span className="text-[11px] text-ink-subtle">({x.unit})</span></span>
            <Input aria-label={`${x.label} target`} type="number" step="any" placeholder="Target" value={x.target ?? ""} onChange={(e) => set(i, { target: numOrNull(e.target.value) })} />
            <Input aria-label={`${x.label} actual`} type="number" step="any" placeholder="Actual" value={x.actual ?? ""} onChange={(e) => set(i, { actual: numOrNull(e.target.value) })} />
            <Input aria-label={`${x.label} as of`} type="date" value={x.asOf ?? ""} onChange={(e) => set(i, { asOf: e.target.value || null })} />
          </li>
        ))}
      </ul>
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// Compensation (channels and partners)
// ---------------------------------------------------------------------------
function CompensationFields({ value, onChange, idPrefix }: { value: Compensation | null; onChange: (c: Compensation | null) => void; idPrefix: string }) {
  const type = value?.type ?? "";
  const n = (s: string) => numOrNull(s) ?? 0;
  const setType = (t: string) => {
    if (!t) return onChange(null);
    const defaults: Record<string, Compensation> = {
      percentage: { type: "percentage", ratePct: 0, durationMonths: 12 },
      flat_bounty: { type: "flat_bounty", bountyUsd: 0 },
      tiered: { type: "tiered", durationMonths: 12, tiers: [{ fromCustomers: 0, ratePct: 0 }] },
      revenue_share: { type: "revenue_share", sharePct: 0, durationMonths: 12, capPerCustomerUsd: null },
      hybrid: { type: "hybrid", bountyUsd: 0, ratePct: 0, durationMonths: 12 },
    };
    onChange(defaults[t]);
  };
  const num = (label: string, key: string, val: number | null | undefined) => (
    <Field label={label} htmlFor={`${idPrefix}-${key}`}>
      <Input id={`${idPrefix}-${key}`} type="number" min={0} step="any" value={val ?? ""} onChange={(e) => onChange({ ...(value as Compensation), [key]: key === "capPerCustomerUsd" ? numOrNull(e.target.value) : n(e.target.value) } as Compensation)} />
    </Field>
  );
  return (
    <fieldset className="space-y-2 rounded-lg border border-line p-3">
      <legend className="px-1 text-xs font-medium text-ink-muted">Performance-based compensation (draft for human review — not an offer)</legend>
      <Select aria-label="Compensation type" value={type} onChange={(e) => setType(e.target.value)}>
        <option value="">None</option>
        {COMPENSATION_TYPES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </Select>
      {value ? (
        <div className="grid gap-2 sm:grid-cols-3">
          {"ratePct" in value ? num("Rate %", "ratePct", value.ratePct) : null}
          {"sharePct" in value ? num("Share %", "sharePct", value.sharePct) : null}
          {"bountyUsd" in value ? num("Bounty (USD)", "bountyUsd", value.bountyUsd) : null}
          {"durationMonths" in value ? num("Duration (months)", "durationMonths", value.durationMonths) : null}
          {value.type === "revenue_share" ? num("Cap per customer (USD)", "capPerCustomerUsd", value.capPerCustomerUsd ?? null) : null}
          {value.type === "tiered" ? (
            <div className="space-y-1 sm:col-span-3">
              {value.tiers.map((t, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                  <Input aria-label={`Tier ${i + 1} from customers`} type="number" min={0} value={t.fromCustomers} onChange={(e) => onChange({ ...value, tiers: value.tiers.map((x, j) => (j === i ? { ...x, fromCustomers: n(e.target.value) } : x)) })} />
                  <Input aria-label={`Tier ${i + 1} rate %`} type="number" min={0} max={100} step="any" value={t.ratePct} onChange={(e) => onChange({ ...value, tiers: value.tiers.map((x, j) => (j === i ? { ...x, ratePct: n(e.target.value) } : x)) })} />
                  <Button type="button" size="icon" variant="ghost" aria-label="Remove tier" disabled={value.tiers.length === 1} onClick={() => onChange({ ...value, tiers: value.tiers.filter((_, j) => j !== i) })}><Trash2 /></Button>
                </div>
              ))}
              <Button type="button" size="sm" variant="secondary" onClick={() => onChange({ ...value, tiers: [...value.tiers, { fromCustomers: 0, ratePct: 0 }] })}><Plus />Tier (from N customers, rate %)</Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Channel assessment
// ---------------------------------------------------------------------------
type ChannelPayload = { channel: Channel; scores: Record<string, number | null>; rationale: string | null; estimatedCacUsd: number | null; compensation: Compensation | null; status: string };

export function ChannelForm({ action, initial, weights }: { action: Action; initial?: Partial<ChannelPayload>; weights: Record<string, number> }) {
  const [c, setC] = useState<ChannelPayload>({ channel: "direct_sales", scores: {}, rationale: null, estimatedCacUsd: null, compensation: null, status: "assessing", ...initial });
  return (
    <JsonForm action={action} payload={c} submitLabel="Save assessment">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Channel" htmlFor="ch-channel">
          <Select id="ch-channel" value={c.channel} disabled={!!initial?.channel} onChange={(e) => setC({ ...c, channel: e.target.value as Channel })}>
            {CHANNELS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
          </Select>
        </Field>
        <Field label="Status" htmlFor="ch-status" hint="Approved and active need an approval.">
          <Select id="ch-status" value={c.status} onChange={(e) => setC({ ...c, status: e.target.value })}>
            {["idea", "assessing", "shortlisted", "paused", "rejected"].map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </Field>
        <Field label="Estimated CAC (USD)" htmlFor="ch-cac" hint="Leave blank if unknown.">
          <Input id="ch-cac" type="number" min={0} step="any" value={c.estimatedCacUsd ?? ""} onChange={(e) => setC({ ...c, estimatedCacUsd: numOrNull(e.target.value) })} />
        </Field>
      </div>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {CHANNEL_CRITERIA.map((k) => (
          <li key={k.key} className="grid items-center gap-2 p-2 sm:grid-cols-[1fr_140px]">
            <div><p className="text-sm text-ink">{k.label} <span className="text-[11px] tabular text-ink-subtle">weight ×{weights[k.key]}</span></p><p className="text-xs text-ink-subtle">{k.hint}</p></div>
            <Select aria-label={`${k.label} score`} value={c.scores[k.key] ?? ""} onChange={(e) => setC({ ...c, scores: { ...c.scores, [k.key]: e.target.value ? Number(e.target.value) : null } })}>
              <option value="">Not assessed</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          </li>
        ))}
      </ul>
      <Field label="Rationale" htmlFor="ch-rationale"><Textarea id="ch-rationale" rows={2} value={c.rationale ?? ""} onChange={(e) => setC({ ...c, rationale: e.target.value || null })} /></Field>
      <CompensationFields idPrefix="ch-comp" value={c.compensation} onChange={(compensation) => setC({ ...c, compensation })} />
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// Partners
// ---------------------------------------------------------------------------
export function PartnerForm({ action }: { action: Action }) {
  const [p, setP] = useState({ name: "", partnerType: "affiliate", channel: "" as string, website: "", audienceNotes: "", notes: "", compensation: null as Compensation | null });
  return (
    <JsonForm action={action} payload={p} submitLabel="Add partner">
      <p className="text-xs text-ink-subtle">Recording a partner contacts nobody. Contacting them and agreeing terms each need an approved approval.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="pt-name" required><Input id="pt-name" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Type" htmlFor="pt-type"><Select id="pt-type" value={p.partnerType} onChange={(e) => setP({ ...p, partnerType: e.target.value })}>{PARTNER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</Select></Field>
        <Field label="Channel" htmlFor="pt-channel"><Select id="pt-channel" value={p.channel} onChange={(e) => setP({ ...p, channel: e.target.value })}><option value="">—</option>{CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
        <Field label="Website" htmlFor="pt-web"><Input id="pt-web" type="url" placeholder="https://" value={p.website} onChange={(e) => setP({ ...p, website: e.target.value })} /></Field>
        <Field label="Audience notes" htmlFor="pt-aud" className="sm:col-span-2"><Textarea id="pt-aud" rows={2} value={p.audienceNotes} onChange={(e) => setP({ ...p, audienceNotes: e.target.value })} /></Field>
      </div>
      <CompensationFields idPrefix="pt-comp" value={p.compensation} onChange={(compensation) => setP({ ...p, compensation })} />
      <Field label="Notes" htmlFor="pt-notes"><Textarea id="pt-notes" rows={2} value={p.notes} onChange={(e) => setP({ ...p, notes: e.target.value })} /></Field>
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// Revenue model
// ---------------------------------------------------------------------------
type ScenarioInputs = { base: InputValues; conservative: InputValues; optimistic: InputValues };

export function RevenueModelEditor({ action, initial }: {
  action: Action;
  initial?: { name: string; modelType: RevenueModelType; horizonMonths: number; notes: string | null; isPrimary: boolean; inputs: { base: InputValues; conservative?: InputValues; optimistic?: InputValues } };
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [modelType, setModelType] = useState<RevenueModelType>(initial?.modelType ?? "subscription");
  const [horizon, setHorizon] = useState(initial?.horizonMonths ?? 24);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [isPrimary, setIsPrimary] = useState(initial?.isPrimary ?? false);
  const [inputs, setInputs] = useState<ScenarioInputs>({ base: initial?.inputs.base ?? {}, conservative: initial?.inputs.conservative ?? {}, optimistic: initial?.inputs.optimistic ?? {} });
  const keys = useMemo(() => [...MODEL_INPUTS[modelType].required, ...MODEL_INPUTS[modelType].optional], [modelType]);
  const payload = {
    name, modelType, horizonMonths: horizon, notes: notes || null, isPrimary,
    scenarios: Object.fromEntries((["base", "conservative", "optimistic"] as const).map((s) => [s, Object.fromEntries(keys.filter((k) => inputs[s][k] != null).map((k) => [k, inputs[s][k]]))])),
  };
  const set = (s: keyof ScenarioInputs, k: InputKey, raw: string) => setInputs({ ...inputs, [s]: { ...inputs[s], [k]: numOrNull(raw) } });
  return (
    <JsonForm action={action} payload={payload} submitLabel={initial ? "Save model" : "Create model"}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Name" htmlFor="rm-name" required><Input id="rm-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Revenue model" htmlFor="rm-type"><Select id="rm-type" value={modelType} onChange={(e) => setModelType(e.target.value as RevenueModelType)}>{REVENUE_MODEL_TYPES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</Select></Field>
        <Field label="Horizon (months, 6–60)" htmlFor="rm-h"><Input id="rm-h" type="number" min={6} max={60} value={horizon} onChange={(e) => setHorizon(Number(e.target.value) || 24)} /></Field>
      </div>
      <p className="text-xs text-ink-subtle">Enter only numbers you are prepared to defend. Blank inputs stay missing and the metrics that need them are not computed. Conservative and optimistic inherit any blank input from base.</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead><tr className="text-left text-xs text-ink-subtle"><th className="py-1 pr-2 font-medium">Input</th>{SCENARIOS.map((s) => <th key={s.value} className="px-1 py-1 font-medium">{s.label}</th>)}</tr></thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k} className="border-t border-line">
                <td className="py-1.5 pr-2 text-ink">{INPUT_DEFS[k].label}{MODEL_INPUTS[modelType].optional.includes(k) ? <span className="text-[11px] text-ink-subtle"> (optional)</span> : null} <span className="text-[11px] text-ink-subtle">{INPUT_DEFS[k].unit === "usd" ? "$" : INPUT_DEFS[k].unit === "pct" ? "%" : ""}</span></td>
                {SCENARIOS.map((s) => (
                  <td key={s.value} className="px-1 py-1">
                    <Input aria-label={`${INPUT_DEFS[k].label} — ${s.label}`} type="number" min={0} step="any" inputMode="decimal" placeholder={s.value === "base" ? "" : "= base"}
                      value={inputs[s.value][k] ?? ""} onChange={(e) => set(s.value, k, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Field label="Notes (where the numbers come from)" htmlFor="rm-notes"><Textarea id="rm-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Checkbox label="Primary model for this venture (used in the portfolio view)" checked={isPrimary} onChange={(e) => setIsPrimary(e.target.checked)} />
    </JsonForm>
  );
}

// ---------------------------------------------------------------------------
// Growth experiments
// ---------------------------------------------------------------------------
export function GrowthExperimentForm({ action, defaults }: { action: Action; defaults?: Record<string, string | number | boolean | null> }) {
  const [state, formAction] = useActionState(action, {});
  const d = (k: string) => (defaults?.[k] == null ? undefined : String(defaults[k]));
  return (
    <form action={formAction} key={state.nonce} className="space-y-3">
      <FormStatus state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Title" htmlFor="gx-title" required error={fe(state, "title")}><Input id="gx-title" name="title" defaultValue={v(state, "title", d("title"))} /></Field>
        <Field label="Channel" htmlFor="gx-channel"><Select id="gx-channel" name="channel" defaultValue={v(state, "channel", d("channel"))}><option value="">—</option>{CHANNELS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
        <Field label="Hypothesis" htmlFor="gx-hyp" required error={fe(state, "hypothesis")} className="sm:col-span-2"><Textarea id="gx-hyp" name="hypothesis" rows={2} defaultValue={v(state, "hypothesis", d("hypothesis"))} /></Field>
        <Field label="Target segment" htmlFor="gx-seg" required error={fe(state, "targetSegment")}><Input id="gx-seg" name="targetSegment" defaultValue={v(state, "targetSegment", d("targetSegment"))} /></Field>
        <Field label="Expected impact if it works (1–5, a judgement)" htmlFor="gx-impact"><Select id="gx-impact" name="impact" defaultValue={v(state, "impact", d("impact"))}><option value="">Not judged</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
        <Field label="Experiment design" htmlFor="gx-design" required error={fe(state, "design")} className="sm:col-span-2"><Textarea id="gx-design" name="design" rows={3} defaultValue={v(state, "design", d("design"))} /></Field>
        <Field label="Budget min (USD)" htmlFor="gx-bmin" error={fe(state, "budgetUsdMin")}><Input id="gx-bmin" name="budgetUsdMin" type="number" min={0} step="any" defaultValue={v(state, "budgetUsdMin", d("budgetUsdMin") ?? "0")} /></Field>
        <Field label="Budget max (USD)" htmlFor="gx-bmax" error={fe(state, "budgetUsdMax")}><Input id="gx-bmax" name="budgetUsdMax" type="number" min={0} step="any" defaultValue={v(state, "budgetUsdMax", d("budgetUsdMax") ?? "0")} /></Field>
        <Field label="Expected outcome" htmlFor="gx-exp" required error={fe(state, "expectedOutcome")} className="sm:col-span-2"><Textarea id="gx-exp" name="expectedOutcome" rows={2} defaultValue={v(state, "expectedOutcome", d("expectedOutcome"))} /></Field>
        <Field label="Success metrics (one per line, include a number)" htmlFor="gx-sm" required error={fe(state, "successMetrics")}><Textarea id="gx-sm" name="successMetrics" rows={2} defaultValue={v(state, "successMetrics", d("successMetrics"))} /></Field>
        <Field label="Failure criteria" htmlFor="gx-fail" required error={fe(state, "failureCriteria")}><Textarea id="gx-fail" name="failureCriteria" rows={2} defaultValue={v(state, "failureCriteria", d("failureCriteria"))} /></Field>
        <Field label="Measurement period (days)" htmlFor="gx-days" required error={fe(state, "measurementDays")}><Input id="gx-days" name="measurementDays" type="number" min={1} max={365} defaultValue={v(state, "measurementDays", d("measurementDays") ?? "14")} /></Field>
        <Field label="Next decision" htmlFor="gx-next" required error={fe(state, "nextDecision")}><Input id="gx-next" name="nextDecision" defaultValue={v(state, "nextDecision", d("nextDecision"))} /></Field>
      </div>
      <div className="flex flex-wrap gap-4">
        <Checkbox name="needsExternalExecution" label="Executed outside VentureOS (publishing, ads or contacting people)" defaultChecked={defaults?.needsExternalExecution !== false} />
        <Checkbox name="needsSpending" label="Spends money" defaultChecked={!!defaults?.needsSpending} />
      </div>
      {fe(state, "needsSpending") ? <p className="text-xs text-danger">{fe(state, "needsSpending")![0]}</p> : null}
      <div className="flex justify-end"><SubmitButton>Plan experiment</SubmitButton></div>
    </form>
  );
}

/** Status change for channels, partners and growth experiments. */
export function StatusForm({ action, statuses, current, withResults }: { action: Action; statuses: { value: string; label: string }[]; current: string; withResults?: boolean }) {
  const [state, formAction] = useActionState(action, {});
  const [status, setStatus] = useState(statuses[0]?.value ?? current);
  if (!statuses.length) return null;
  return (
    <form action={formAction} className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select name="status" aria-label="New status" value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 w-auto text-xs">
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <SubmitButton size="sm" variant="secondary" pendingLabel="Updating…">Update</SubmitButton>
      </div>
      {withResults && status === "completed" ? (
        <div className="grid gap-2 sm:grid-cols-[160px_1fr]">
          <Select name="outcome" aria-label="Outcome" defaultValue=""><option value="">Outcome…</option><option value="supported">Supported</option><option value="refuted">Refuted</option><option value="inconclusive">Inconclusive</option></Select>
          <Textarea name="results" aria-label="Results" rows={2} placeholder="Observed results (what actually happened, with numbers)" />
        </div>
      ) : null}
      <FormStatus state={state} />
    </form>
  );
}
