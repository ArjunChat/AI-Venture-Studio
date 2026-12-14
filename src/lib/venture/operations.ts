/**
 * Business Operations Agent (pure, deterministic).
 *
 * Drafts operating documents from the blueprint and the business-model
 * playbook. They are templates filled with what VentureOS knows about the
 * venture; anything it does not know is marked MISSING. Drafts never contact
 * anyone, set prices or commit the venture to terms.
 */
import type { BusinessModel } from "@/lib/intelligence/business-models";
import { PLAYBOOKS } from "@/lib/gtm/strategy";
import { blueprintSection, type Blueprint } from "./blueprint";
import type { DocSection } from "./product";

export const OPERATIONS_KINDS = [
  { kind: "sop", label: "Standard operating procedures" },
  { kind: "onboarding_workflow", label: "Customer onboarding workflow" },
  { kind: "support_procedures", label: "Support procedures" },
  { kind: "operating_checklists", label: "Internal operating checklists" },
  { kind: "sales_process", label: "Sales process" },
  { kind: "partnership_process", label: "Partnership process" },
  { kind: "knowledge_base", label: "Knowledge base" },
] as const;
export type OperationsKind = (typeof OPERATIONS_KINDS)[number]["kind"];
export const OPERATIONS_KIND_KEYS = OPERATIONS_KINDS.map((k) => k.kind) as OperationsKind[];
export function operationsLabel(k: string) {
  return OPERATIONS_KINDS.find((x) => x.kind === k)?.label ?? k;
}

export interface OperationsDoc {
  kind: OperationsKind;
  title: string;
  sections: DocSection[];
  data: { steps?: { step: string; owner: string; detail: string }[]; checklist?: string[]; articles?: { title: string; summary: string }[] };
  missing: string[];
}

export const OPERATIONS_NOTE = "Draft operating document generated from the blueprint and playbook. Review and adapt before use. It does not send anything or commit to terms.";

const bullets = (xs: readonly string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "_None recorded._");
const numbered = (xs: readonly { step: string; owner: string; detail: string }[]) => xs.map((s, i) => `${i + 1}. **${s.step}** (${s.owner}) — ${s.detail}`).join("\n");

export function generateOperationsDocs(bp: Blueprint, opts: { partnersCount?: number } = {}): OperationsDoc[] {
  const model: BusinessModel = bp.businessModel ?? "other";
  const pb = PLAYBOOKS[model];
  const icp = blueprintSection(bp, "target_customer").items[0]?.text ?? null;
  const vp = blueprintSection(bp, "value_proposition").items[0]?.text ?? null;
  const caps = bp.product.capabilities;
  const entity = bp.product.entities[0] ?? null;
  const channels = blueprintSection(bp, "distribution_strategy").items.map((i) => i.text.split(" — ")[0]);
  const pricing = blueprintSection(bp, "pricing_hypotheses");
  const service = model === "service_business" || model === "ai_enabled_service";
  const marketplace = model === "marketplace";
  const salesLed = pb.funnel === "sales_led";
  const miss = (cond: unknown, m: string) => (cond ? [] : [m]);

  const sopSteps = [
    { step: "Daily review", owner: "Operations lead", detail: "Check new sign-ups, open support requests and failed jobs" },
    { step: "Weekly metrics", owner: "Founder", detail: "Review the GTM KPIs against targets and record actuals in VentureOS" },
    ...(service ? [{ step: "Delivery capacity", owner: "Delivery lead", detail: "Compare active clients with capacity before accepting new work" }] : []),
    ...(marketplace ? [{ step: "Liquidity check", owner: "Marketplace ops", detail: "Review supply/demand balance in the launch niche" }] : []),
    { step: "Change control", owner: "Founder", detail: "Any spending, contract, launch or external communication goes through a VentureOS approval" },
    { step: "Incident handling", owner: "Engineering", detail: "Log incidents, notify affected customers after approval of the message, record the post-mortem" },
  ];

  const onboarding = [
    { step: "Welcome", owner: "System", detail: "Account created; welcome message (text to be approved before it is sent)" },
    { step: "First setup", owner: "Customer", detail: entity ? `Create the first ${entity}` : "MISSING: no key entity defined" },
    { step: "First value", owner: "Customer", detail: caps[0] ? `Complete: ${caps[0]}` : "MISSING: no capability defined" },
    { step: "Check-in", owner: salesLed || service ? "Account owner" : "System", detail: salesLed || service ? "Call within the first week to confirm the outcome" : "Automated nudge if first value is not reached in 3 days" },
    { step: "Outcome review", owner: "Account owner", detail: vp ? `Confirm the customer gets: ${vp.slice(0, 120)}` : "MISSING: value proposition" },
  ];

  const support = [
    { step: "Intake", owner: "Support", detail: "One support channel (to be chosen); every request gets a ticket" },
    { step: "Triage", owner: "Support", detail: "Severity 1 (data loss/security), 2 (blocked), 3 (question). Response-time targets to be set by the team" },
    { step: "Resolve or escalate", owner: "Support → Engineering", detail: "Escalate severity 1–2 immediately; security issues follow the incident process" },
    { step: "Close and learn", owner: "Support", detail: "Confirm with the customer; add an article to the knowledge base when a question repeats" },
  ];

  const checklists = [
    "Weekly: KPIs recorded, support queue reviewed, open approvals reviewed",
    "Monthly: costs reviewed against budget, access list reviewed, backups restore-tested",
    "Before any release: static checks pass, external tests recorded, release approved",
    "Before any spend or contract: approval requested and approved in VentureOS",
    "Security: secrets only in the environment, least-privilege access, audit log reviewed",
  ];

  const salesSteps = salesLed || service
    ? [
        { step: "Qualify", owner: "Founder", detail: icp ? `Fit against the ICP: ${icp.slice(0, 120)}` : "MISSING: ICP" },
        { step: "Discovery", owner: "Founder", detail: "Confirm the pain, the decision-maker and the budget" },
        { step: "Proposal", owner: "Founder", detail: pricing.items.length ? "Use the pricing hypotheses; prices are not validated" : "MISSING: pricing hypotheses" },
        { step: "Commit", owner: "Founder", detail: "Any contract needs a contract_commitment approval in VentureOS" },
        { step: "Handover", owner: "Account owner", detail: "Start the onboarding workflow" },
      ]
    : [
        { step: "Attract", owner: "Marketing", detail: channels.length ? `Channels: ${channels.slice(0, 3).join(", ")}` : "MISSING: no assessed channel" },
        { step: "Convert", owner: "Product", detail: "Self-serve sign-up and trial" },
        { step: "Activate", owner: "Product", detail: caps[0] ? `First value: ${caps[0]}` : "MISSING: capability" },
        { step: "Upgrade", owner: "Product", detail: pricing.items.length ? "Paid plan per pricing hypotheses (not validated)" : "MISSING: pricing hypotheses" },
      ];

  const partnerSteps = [
    { step: "Identify", owner: "Founder", detail: "List partner candidates in VentureOS (GTM → Partners)" },
    { step: "Qualify", owner: "Founder", detail: "Audience overlap, reputation, terms they expect" },
    { step: "Propose", owner: "Founder", detail: "Draft terms in VentureOS; nothing is sent without approval" },
    { step: "Agree", owner: "Founder", detail: "Signed agreement only after a contract_commitment approval" },
    { step: "Operate", owner: "Partner manager", detail: "Track referrals and commissions; review quarterly" },
  ];

  const articles = [
    { title: "Getting started", summary: entity ? `Create your first ${entity} and invite your team.` : "MISSING: first steps depend on the key entity" },
    ...caps.slice(0, 6).map((c) => ({ title: `How to: ${c.slice(0, 60)}`, summary: c })),
    { title: "Account and data security", summary: "How data is isolated per account and how to request deletion." },
    { title: "Billing and plans", summary: pricing.items.length ? "Plans follow the current pricing hypotheses; prices may change after validation." : "MISSING: pricing" },
    { title: "Contact support", summary: "Where to ask for help and expected response times (to be set)." },
  ];

  const docs: OperationsDoc[] = [
    { kind: "sop", title: operationsLabel("sop"), sections: [{ heading: "Operating rhythm", body: numbered(sopSteps) }, { heading: "Business-model notes", body: `${pb.motion}: ${pb.summary}` }], data: { steps: sopSteps }, missing: [] },
    { kind: "onboarding_workflow", title: operationsLabel("onboarding_workflow"), sections: [{ heading: "Workflow", body: numbered(onboarding) }, { heading: "Retention levers (playbook)", body: bullets(pb.retention) }], data: { steps: onboarding }, missing: [...miss(entity, "Key entity for first setup"), ...miss(caps.length, "Capability for first value"), ...miss(vp, "Value proposition")] },
    { kind: "support_procedures", title: operationsLabel("support_procedures"), sections: [{ heading: "Procedure", body: numbered(support) }], data: { steps: support }, missing: ["Support channel and response-time targets are team decisions"] },
    { kind: "operating_checklists", title: operationsLabel("operating_checklists"), sections: [{ heading: "Checklists", body: bullets(checklists) }], data: { checklist: checklists }, missing: [] },
    { kind: "sales_process", title: operationsLabel("sales_process"), sections: [{ heading: salesLed || service ? "Sales-led process" : "Self-serve funnel", body: numbered(salesSteps) }], data: { steps: salesSteps }, missing: salesSteps.filter((s) => s.detail.startsWith("MISSING")).map((s) => `${s.step}: ${s.detail.replace("MISSING: ", "")}`) },
    { kind: "partnership_process", title: operationsLabel("partnership_process"), sections: [{ heading: "Process", body: numbered(partnerSteps) }], data: { steps: partnerSteps }, missing: opts.partnersCount ? [] : ["No partner candidates recorded yet"] },
    { kind: "knowledge_base", title: operationsLabel("knowledge_base"), sections: articles.map((a) => ({ heading: a.title, body: a.summary })), data: { articles }, missing: articles.filter((a) => a.summary.startsWith("MISSING")).map((a) => `${a.title}: ${a.summary.replace("MISSING: ", "")}`) },
  ];
  return docs;
}
