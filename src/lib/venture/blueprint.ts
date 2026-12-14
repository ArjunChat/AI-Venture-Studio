/**
 * Venture Blueprint Engine (pure, deterministic).
 *
 * A blueprint is ASSEMBLED from records that already exist (opportunity,
 * evidence, evaluation, validation experiments, GTM plan, channels, revenue
 * model) plus a small set of human inputs for sections that have no other
 * home (product capabilities, key entities, risks, launch dates). Nothing is
 * invented: a section with no source is "missing" and says where to add it;
 * a section built only from templates or assumptions is "draft".
 */
import { z } from "zod";
import type { BusinessModel } from "@/lib/intelligence/business-models";
import type { CustomerProfile } from "@/lib/gtm/customer";
import { PLAYBOOKS, PRICING_APPROACHES, type GtmStrategy } from "@/lib/gtm/strategy";
import { channelLabel } from "@/lib/gtm/channels";
import { INPUT_DEFS, REVENUE_MODEL_TYPES, type RevenueAnalysis } from "@/lib/gtm/revenue";
import type { Basis } from "@/lib/gtm/basis";

export const BLUEPRINT_SECTIONS = [
  { key: "problem_statement", label: "Problem statement", home: "Opportunity → problem statement" },
  { key: "target_customer", label: "Target customer & ICP", home: "Venture → GTM & revenue → Customers (ICP)" },
  { key: "pain_points", label: "Customer pain points", home: "GTM → Customers → pain points, or customer evidence" },
  { key: "proposed_solution", label: "Proposed solution", home: "Opportunity → proposed solution" },
  { key: "value_proposition", label: "Value proposition", home: "GTM → Positioning & pricing → value proposition" },
  { key: "business_model", label: "Business model", home: "GTM → Overview → business model, or the opportunity evaluation" },
  { key: "revenue_streams", label: "Revenue streams", home: "GTM → Revenue model" },
  { key: "pricing_hypotheses", label: "Pricing hypotheses", home: "GTM → Customers → willingness to pay, and pricing strategy" },
  { key: "competitive_positioning", label: "Competitive positioning", home: "Opportunity → competitors; GTM → positioning/differentiation" },
  { key: "product_requirements", label: "Product requirements", home: "Blueprint inputs → capabilities and key entities" },
  { key: "distribution_strategy", label: "Distribution strategy", home: "GTM → Channels and acquisition strategy" },
  { key: "financial_assumptions", label: "Financial assumptions", home: "GTM → Revenue model inputs" },
  { key: "capital_requirements", label: "Capital requirements", home: "Revenue model projection and the evaluation's cost estimate" },
  { key: "major_risks", label: "Major risks", home: "Evaluation red flags, open assumptions, blueprint risk inputs" },
  { key: "validation_milestones", label: "Validation milestones", home: "Opportunity → validation experiments; GTM → growth experiments" },
  { key: "launch_roadmap", label: "Launch roadmap", home: "Blueprint inputs → launch milestones (playbook steps are a template)" },
] as const;
export type BlueprintSectionKey = (typeof BLUEPRINT_SECTIONS)[number]["key"];

export type SectionStatus = "complete" | "draft" | "missing";
export type ItemBasis = Basis | "record" | "template" | "computed";

export interface BlueprintItem {
  text: string;
  /** Where the statement comes from: a record, a computation, a template, or the basis of a GTM finding. */
  basis: ItemBasis;
  source: string;
}
export interface BlueprintSection {
  key: BlueprintSectionKey;
  label: string;
  status: SectionStatus;
  items: BlueprintItem[];
  /** What is missing and where to add it. Never filled with a guess. */
  missing: string[];
}
export interface Blueprint {
  ventureName: string;
  businessModel: BusinessModel | null;
  sections: BlueprintSection[];
  completeness: number;
  counts: Record<SectionStatus, number>;
  /** Product inputs carried into product development. */
  product: { capabilities: string[]; entities: string[]; nonFunctional: string[]; platforms: string[] };
  caveat: string;
}

export const BLUEPRINT_CAVEAT =
  "Assembled from VentureOS records and your inputs. Items marked assumption, hypothesis or template are not validated. Missing sections are left missing on purpose.";

// ---------------------------------------------------------------------------
// Human inputs (only for sections without another home)
// ---------------------------------------------------------------------------
const list = (max: number) => z.array(z.string().trim().min(1).max(500)).max(max).default([]);
export const blueprintInputsSchema = z.object({
  capabilities: list(30),
  entities: z.array(z.string().trim().regex(/^[A-Za-z][A-Za-z0-9 _-]{0,59}$/, "Entity names: letters, digits, spaces, - or _")).max(20).default([]),
  nonFunctional: list(20),
  platforms: list(5),
  risks: list(20),
  launchMilestones: z.array(z.object({ title: z.string().trim().min(2).max(300), targetDate: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.literal(""), z.null()]).optional().transform((v) => v || null) })).max(20).default([]),
});
export type BlueprintInputs = z.infer<typeof blueprintInputsSchema>;
export const EMPTY_INPUTS: BlueprintInputs = { capabilities: [], entities: [], nonFunctional: [], platforms: [], risks: [], launchMilestones: [] };

// ---------------------------------------------------------------------------
// Assembly input (loaded by the service from existing records)
// ---------------------------------------------------------------------------
export interface BlueprintSourceData {
  venture: { name: string; description: string | null; targetCustomer: string | null; businessModelText: string | null };
  opportunity: { title: string; problemStatement: string | null; targetCustomer: string | null; proposedSolution: string | null; monetizationModel: string | null } | null;
  businessModel: BusinessModel | null;
  businessModelSource: "plan" | "evaluation" | null;
  customer: CustomerProfile | null;
  strategy: GtmStrategy | null;
  competitors: { name: string; type: string | null; weaknesses: string | null }[];
  customerEvidence: { id: string; title: string; status: string }[];
  evaluation: { version: number; redFlags: { label: string; score: number }[]; missingInformation: string[]; costEstimate: { buildUsdMin?: number | null; buildUsdMax?: number | null; monthlyUsd?: number | null } | null } | null;
  openAssumptions: string[];
  validationExperiments: { title: string; status: string; outcome: string | null }[];
  growthExperiments: { title: string; status: string; outcome: string | null }[];
  channels: { channel: string; status: string; score: number | null }[];
  revenue: { name: string; analysis: RevenueAnalysis } | null;
  inputs: BlueprintInputs;
}

const t = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function section(key: BlueprintSectionKey, items: BlueprintItem[], missing: string[]): BlueprintSection {
  const meta = BLUEPRINT_SECTIONS.find((s) => s.key === key)!;
  const solid = items.some((i) => i.basis === "record" || i.basis === "research_backed" || i.basis === "computed");
  const status: SectionStatus = items.length === 0 ? "missing" : solid && missing.length === 0 ? "complete" : "draft";
  return { key, label: meta.label, status, items, missing: items.length === 0 && missing.length === 0 ? [`Add it in: ${meta.home}`] : missing };
}

/** Peak cumulative cash need in the base projection (a projection from the inputs), or null when it cannot be computed. */
export function peakCashNeed(a: RevenueAnalysis): number | null {
  const rows = a.scenarios.find((s) => s.scenario === "base")?.projection ?? [];
  if (!rows.length) return null;
  return Math.max(0, -Math.min(0, ...rows.map((r) => r.cumulativeCash)));
}

export function assembleBlueprint(d: BlueprintSourceData): Blueprint {
  const S: BlueprintSection[] = [];
  const opp = d.opportunity;
  const cp = d.customer;
  const st = d.strategy;
  const sec = (k: string) => t(st?.sections[k as keyof GtmStrategy["sections"]]?.text);
  const secBasis = (k: string): ItemBasis => st?.sections[k as keyof GtmStrategy["sections"]]?.basis ?? "assumption";

  // 1. Problem statement
  S.push(section("problem_statement", opp && t(opp.problemStatement) ? [{ text: opp.problemStatement!.trim(), basis: "record", source: "opportunity" }] : [], []));

  // 2. Target customer & ICP
  {
    const items: BlueprintItem[] = [];
    if (cp?.icp?.description) items.push({ text: cp.icp.description, basis: cp.icp.basis, source: "gtm.customer.icp" });
    else if (t(d.venture.targetCustomer)) items.push({ text: d.venture.targetCustomer!.trim(), basis: "record", source: "venture.targetCustomer" });
    else if (opp && t(opp.targetCustomer)) items.push({ text: opp.targetCustomer!.trim(), basis: "record", source: "opportunity.targetCustomer" });
    for (const s of cp?.segments ?? []) items.push({ text: `Segment: ${s.name}${s.description ? ` — ${s.description}` : ""}`, basis: s.basis, source: "gtm.customer.segments" });
    S.push(section("target_customer", items, cp?.icp ? [] : ["Define the ICP in GTM → Customers"]));
  }

  // 3. Pain points
  {
    const items: BlueprintItem[] = (cp?.pains ?? []).map((p) => ({ text: p.text, basis: p.basis, source: "gtm.customer.pains" }));
    for (const e of d.customerEvidence.slice(0, 5)) items.push({ text: `Evidence: ${e.title} (${e.status.replace(/_/g, " ")})`, basis: "record", source: `evidence:${e.id}` });
    S.push(section("pain_points", items, items.some((i) => i.basis === "research_backed" || i.source.startsWith("evidence:")) ? [] : ["No sourced customer evidence for the pains yet"]));
  }

  // 4. Proposed solution
  S.push(section("proposed_solution", opp && t(opp.proposedSolution) ? [{ text: opp.proposedSolution!.trim(), basis: "record", source: "opportunity" }]
    : t(d.venture.description) ? [{ text: d.venture.description!.trim(), basis: "record", source: "venture.description" }] : [], []));

  // 5. Value proposition
  S.push(section("value_proposition", sec("value_proposition") ? [{ text: sec("value_proposition")!, basis: secBasis("value_proposition"), source: "gtm.strategy" }] : [], []));

  // 6. Business model
  {
    const items: BlueprintItem[] = [];
    if (d.businessModel) items.push({ text: `${d.businessModel.replace(/_/g, " ")} — ${PLAYBOOKS[d.businessModel].motion}`, basis: "record", source: d.businessModelSource === "plan" ? "gtm.plan" : "evaluation" });
    if (t(d.venture.businessModelText)) items.push({ text: d.venture.businessModelText!.trim(), basis: "record", source: "venture.businessModel" });
    S.push(section("business_model", items, d.businessModel ? [] : ["Choose a business model in GTM → Overview"]));
  }

  // 7. Revenue streams
  {
    const items: BlueprintItem[] = [];
    if (d.revenue) items.push({ text: `${REVENUE_MODEL_TYPES.find((m) => m.value === d.revenue!.analysis.modelType)?.label} (model "${d.revenue.name}")`, basis: "record", source: "revenue_model" });
    if (opp && t(opp.monetizationModel)) items.push({ text: opp.monetizationModel!.trim(), basis: "assumption", source: "opportunity.monetizationModel" });
    S.push(section("revenue_streams", items, d.revenue ? [] : ["Create a revenue model in GTM → Revenue model"]));
  }

  // 8. Pricing hypotheses (never invented)
  {
    const items: BlueprintItem[] = [];
    for (const w of cp?.wtp ?? []) {
      const range = w.priceLowUsd != null || w.priceHighUsd != null ? ` (${w.priceLowUsd != null ? usd(w.priceLowUsd) : "?"}–${w.priceHighUsd != null ? usd(w.priceHighUsd) : "?"}${w.unit ? ` ${w.unit}` : ""})` : "";
      items.push({ text: `${w.segment}: ${w.statement}${range}`, basis: w.basis, source: "gtm.customer.wtp" });
    }
    if (st?.pricingApproach) items.push({ text: `Pricing approach: ${PRICING_APPROACHES.find((p) => p.value === st.pricingApproach)?.label}`, basis: "assumption", source: "gtm.strategy.pricingApproach" });
    if (sec("pricing_strategy")) items.push({ text: sec("pricing_strategy")!, basis: secBasis("pricing_strategy"), source: "gtm.strategy" });
    const baseIn = d.revenue?.analysis.scenarios.find((x) => x.scenario === "base")?.inputs;
    const price = baseIn ? (baseIn.pricePerMonth ?? baseIn.monthlyFeePerClient ?? null) : null;
    if (price != null) items.push({ text: `Base-scenario price input: ${usd(price)} per month (an input, not a validated price)`, basis: "assumption", source: "revenue_model" });
    S.push(section("pricing_hypotheses", items, (cp?.wtp ?? []).some((w) => w.basis === "research_backed") ? [] : ["No research-backed willingness-to-pay finding"]));
  }

  // 9. Competitive positioning
  {
    const items: BlueprintItem[] = d.competitors.map((c) => ({ text: `${c.name}${c.type ? ` (${c.type})` : ""}${c.weaknesses ? ` — weakness: ${c.weaknesses}` : ""}`, basis: "record" as const, source: "opportunity.competitors" }));
    for (const k of ["positioning", "differentiation"]) if (sec(k)) items.push({ text: sec(k)!, basis: secBasis(k), source: "gtm.strategy" });
    S.push(section("competitive_positioning", items, d.competitors.length ? [] : ["No competitors or alternatives recorded on the opportunity"]));
  }

  // 10. Product requirements (human inputs)
  {
    const items: BlueprintItem[] = [
      ...d.inputs.capabilities.map((c) => ({ text: `Capability: ${c}`, basis: "record" as const, source: "blueprint.inputs" })),
      ...d.inputs.entities.map((e) => ({ text: `Entity: ${e}`, basis: "record" as const, source: "blueprint.inputs" })),
      ...d.inputs.nonFunctional.map((n) => ({ text: `Non-functional: ${n}`, basis: "record" as const, source: "blueprint.inputs" })),
    ];
    const missing: string[] = [];
    if (!d.inputs.capabilities.length) missing.push("List the core product capabilities (blueprint inputs)");
    if (!d.inputs.entities.length) missing.push("List the key data entities (blueprint inputs)");
    S.push(section("product_requirements", items, missing));
  }

  // 11. Distribution strategy
  {
    const items: BlueprintItem[] = d.channels.filter((c) => c.status !== "rejected").map((c) => ({
      text: `${channelLabel(c.channel)} — ${c.status}${c.score != null ? `, score ${c.score}` : ", not scored"}`, basis: c.score != null ? "record" as const : "assumption" as const, source: "gtm.channels",
    }));
    if (sec("acquisition_channels")) items.push({ text: sec("acquisition_channels")!, basis: secBasis("acquisition_channels"), source: "gtm.strategy" });
    S.push(section("distribution_strategy", items, d.channels.some((c) => c.score != null) ? [] : ["Assess at least one channel in GTM → Channels"]));
  }

  // 12. Financial assumptions
  {
    const items: BlueprintItem[] = [];
    const missing: string[] = [];
    if (d.revenue) {
      const base = d.revenue.analysis.scenarios.find((s) => s.scenario === "base")!;
      for (const [k, v] of Object.entries(base.inputs)) if (v != null) items.push({ text: `${INPUT_DEFS[k as keyof typeof INPUT_DEFS].label}: ${v}`, basis: "assumption", source: "revenue_model.inputs" });
      for (const k of d.revenue.analysis.missingInputs) missing.push(`Missing input: ${INPUT_DEFS[k].label}`);
    } else missing.push("Create a revenue model with your inputs");
    S.push(section("financial_assumptions", items, missing));
  }

  // 13. Capital requirements
  {
    const items: BlueprintItem[] = [];
    const ce = d.evaluation?.costEstimate;
    if (ce && (ce.buildUsdMin != null || ce.buildUsdMax != null)) items.push({ text: `Build cost estimate: ${ce.buildUsdMin != null ? usd(ce.buildUsdMin) : "?"}–${ce.buildUsdMax != null ? usd(ce.buildUsdMax) : "?"} (evaluation v${d.evaluation!.version}, a planning estimate)`, basis: "assumption", source: "evaluation.costEstimate" });
    if (ce?.monthlyUsd != null) items.push({ text: `Monthly running cost estimate: ${usd(ce.monthlyUsd)}`, basis: "assumption", source: "evaluation.costEstimate" });
    const cap = d.revenue ? peakCashNeed(d.revenue.analysis) : null;
    if (cap != null) items.push({ text: `Peak cumulative cash need in the base projection: ${usd(cap)} (computed from your inputs; a projection)`, basis: "computed", source: "revenue_model" });
    S.push(section("capital_requirements", items, cap == null ? ["Complete the revenue model inputs to compute the cash need"] : []));
  }

  // 14. Major risks
  {
    const items: BlueprintItem[] = [
      ...(d.evaluation?.redFlags ?? []).map((r) => ({ text: `Red flag: ${r.label} scored ${r.score}/10`, basis: "record" as const, source: "evaluation" })),
      ...d.openAssumptions.slice(0, 8).map((a) => ({ text: `Unvalidated assumption: ${a}`, basis: "assumption" as const, source: "opportunity.assumptions" })),
      ...d.inputs.risks.map((r) => ({ text: r, basis: "record" as const, source: "blueprint.inputs" })),
    ];
    if (d.revenue?.analysis.missingInputs.length) items.push({ text: `Unit economics unknown: ${d.revenue.analysis.missingInputs.length} revenue-model input(s) missing`, basis: "computed", source: "revenue_model" });
    S.push(section("major_risks", items, []));
  }

  // 15. Validation milestones
  {
    const fmt = (x: { title: string; status: string; outcome: string | null }) => `${x.title} — ${x.status}${x.outcome ? ` (${x.outcome})` : ""}`;
    const items: BlueprintItem[] = [
      ...d.validationExperiments.map((x) => ({ text: `Validation: ${fmt(x)}`, basis: "record" as const, source: "validation_experiments" })),
      ...d.growthExperiments.map((x) => ({ text: `Growth: ${fmt(x)}`, basis: "record" as const, source: "growth_experiments" })),
    ];
    const done = [...d.validationExperiments, ...d.growthExperiments].some((x) => x.status === "completed");
    S.push(section("validation_milestones", items, items.length && !done ? ["No experiment has completed yet"] : []));
  }

  // 16. Launch roadmap
  {
    const items: BlueprintItem[] = d.inputs.launchMilestones.map((m) => ({ text: `${m.title}${m.targetDate ? ` — target ${m.targetDate}` : " — no date"}`, basis: "record" as const, source: "blueprint.inputs" }));
    if (sec("launch_strategy")) items.push({ text: sec("launch_strategy")!, basis: secBasis("launch_strategy"), source: "gtm.strategy" });
    if (!items.length && d.businessModel) for (const step of PLAYBOOKS[d.businessModel].launch) items.push({ text: step, basis: "template", source: `playbook:${d.businessModel}` });
    S.push(section("launch_roadmap", items, d.inputs.launchMilestones.some((m) => m.targetDate) ? [] : ["Add launch milestones with target dates (blueprint inputs)"]));
  }

  const counts = { complete: 0, draft: 0, missing: 0 } as Record<SectionStatus, number>;
  for (const s of S) counts[s.status]++;
  return {
    ventureName: d.venture.name,
    businessModel: d.businessModel,
    sections: S,
    completeness: Math.round(((counts.complete + counts.draft * 0.5) / S.length) * 100) / 100,
    counts,
    product: { capabilities: d.inputs.capabilities, entities: d.inputs.entities, nonFunctional: d.inputs.nonFunctional, platforms: d.inputs.platforms },
    caveat: BLUEPRINT_CAVEAT,
  };
}

export function blueprintSection(b: Pick<Blueprint, "sections">, key: BlueprintSectionKey): BlueprintSection {
  return b.sections.find((s) => s.key === key)!;
}

/** Markdown rendering used for display and export. */
export function blueprintMarkdown(b: Blueprint, version?: number): string {
  const out = [`# ${b.ventureName} — Venture blueprint${version ? ` v${version}` : ""}`, "", `> ${b.caveat}`, "", `Completeness: ${Math.round(b.completeness * 100)}% (${b.counts.complete} complete, ${b.counts.draft} draft, ${b.counts.missing} missing)`, ""];
  for (const s of b.sections) {
    out.push(`## ${s.label} — ${s.status.toUpperCase()}`, "");
    for (const i of s.items) out.push(`- ${i.text} _[${i.basis}; ${i.source}]_`);
    for (const m of s.missing) out.push(`- **MISSING:** ${m}`);
    out.push("");
  }
  return out.join("\n");
}
