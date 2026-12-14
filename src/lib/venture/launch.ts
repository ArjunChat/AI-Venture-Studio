/**
 * Launch Readiness Engine (pure, deterministic).
 *
 * Each item is completed, incomplete, blocked or unverified. A document's
 * existence never completes an item that needs proof: documentation alone
 * yields at most "unverified". Items about things VentureOS cannot observe
 * (payments, legal, analytics in production) can only be completed by a
 * signed-in person's attestation, which is recorded with a note. A venture
 * is launch-ready only when every item is completed or not applicable AND a
 * product_launch approval has been approved.
 */
import type { CheckKey, CheckStatus } from "./mvp";

export const LAUNCH_AREAS = [
  { key: "product", label: "Product functionality" },
  { key: "testing", label: "Testing" },
  { key: "security", label: "Security" },
  { key: "onboarding", label: "Onboarding" },
  { key: "pricing", label: "Pricing configuration" },
  { key: "payments", label: "Payment infrastructure" },
  { key: "analytics", label: "Analytics" },
  { key: "support", label: "Support" },
  { key: "legal", label: "Legal & regulatory" },
  { key: "marketing", label: "Marketing" },
  { key: "operations", label: "Operational readiness" },
] as const;
export type LaunchArea = (typeof LAUNCH_AREAS)[number]["key"];

export type ItemStatus = "completed" | "incomplete" | "blocked" | "unverified";
export type AttestationStatus = "completed" | "not_applicable";

export interface LaunchItemDef {
  key: string;
  area: LaunchArea;
  label: string;
  /** Whether a person may complete it by attestation (things VentureOS cannot observe). */
  attestable: boolean;
  /** Whether a person may mark it not applicable. */
  canBeNotApplicable: boolean;
}

export const LAUNCH_ITEMS: LaunchItemDef[] = [
  { key: "core_tasks_done", area: "product", label: "All implementation tasks are done", attestable: false, canBeNotApplicable: false },
  { key: "product_verified", area: "product", label: "Core functionality verified in a working build", attestable: true, canBeNotApplicable: false },
  { key: "static_checks", area: "testing", label: "Static checks on the implementation package pass", attestable: false, canBeNotApplicable: false },
  { key: "automated_tests", area: "testing", label: "Automated tests ran and passed (external CI)", attestable: false, canBeNotApplicable: false },
  { key: "no_secrets", area: "security", label: "No secrets in artifacts", attestable: false, canBeNotApplicable: false },
  { key: "data_isolation", area: "security", label: "Row-level security on every table", attestable: false, canBeNotApplicable: false },
  { key: "security_review", area: "security", label: "Security review completed", attestable: true, canBeNotApplicable: false },
  { key: "onboarding_flow", area: "onboarding", label: "Onboarding workflow documented", attestable: false, canBeNotApplicable: false },
  { key: "onboarding_tested", area: "onboarding", label: "Onboarding tested with a real user", attestable: true, canBeNotApplicable: false },
  { key: "pricing_model", area: "pricing", label: "Revenue model has every required input", attestable: false, canBeNotApplicable: true },
  { key: "pricing_validated", area: "pricing", label: "Willingness to pay backed by research", attestable: false, canBeNotApplicable: true },
  { key: "payments_live", area: "payments", label: "Payment provider configured and tested", attestable: true, canBeNotApplicable: true },
  { key: "kpis_defined", area: "analytics", label: "KPIs with targets defined", attestable: false, canBeNotApplicable: false },
  { key: "analytics_instrumented", area: "analytics", label: "Analytics events instrumented and verified", attestable: true, canBeNotApplicable: false },
  { key: "support_procedures", area: "support", label: "Support procedures documented", attestable: false, canBeNotApplicable: false },
  { key: "support_channel", area: "support", label: "Support channel staffed", attestable: true, canBeNotApplicable: false },
  { key: "terms_privacy", area: "legal", label: "Terms of service and privacy policy reviewed", attestable: true, canBeNotApplicable: false },
  { key: "regulatory_review", area: "legal", label: "Regulatory requirements reviewed", attestable: true, canBeNotApplicable: true },
  { key: "gtm_strategy", area: "marketing", label: "GTM strategy complete", attestable: false, canBeNotApplicable: false },
  { key: "channel_approved", area: "marketing", label: "At least one acquisition channel approved", attestable: false, canBeNotApplicable: false },
  { key: "operations_docs", area: "operations", label: "Operating documents drafted", attestable: false, canBeNotApplicable: false },
  { key: "launch_approval", area: "operations", label: "Launch approved by a person (product_launch)", attestable: false, canBeNotApplicable: false },
];

export interface LaunchFacts {
  tasks: { total: number; done: number; blocked: number };
  checks: Partial<Record<CheckKey, CheckStatus>> | null;
  externalTests: "passed" | "failed" | null;
  opsKinds: string[];
  revenue: { exists: boolean; missingInputs: number };
  researchBackedWtp: boolean;
  kpisWithTargets: number;
  gtmStrategyReady: boolean;
  channelsApproved: number;
  launchApproval: "approved" | "pending" | "rejected" | null;
}

export interface Attestation {
  itemKey: string;
  status: AttestationStatus;
  note: string;
  evidenceUrl?: string | null;
  attestedBy?: string | null;
  attestedAt?: string | null;
}

export interface LaunchItem extends LaunchItemDef {
  status: ItemStatus | "not_applicable";
  reason: string;
  auto: ItemStatus;
  attestation: Attestation | null;
}

export interface LaunchAssessment {
  items: LaunchItem[];
  byArea: { area: LaunchArea; label: string; completed: number; total: number; status: ItemStatus | "not_applicable" }[];
  counts: Record<ItemStatus | "not_applicable", number>;
  score: number;
  launchReady: boolean;
  blockers: string[];
  caveat: string;
}

export const LAUNCH_CAVEAT = "Documents alone never make an item complete. Items VentureOS cannot observe need a person's attestation. Launch-ready also needs an approved product_launch approval. VentureOS does not launch or deploy anything.";

function auto(key: string, f: LaunchFacts): { status: ItemStatus; reason: string } {
  const c = (k: CheckKey) => f.checks?.[k];
  switch (key) {
    case "core_tasks_done":
      if (!f.tasks.total) return { status: "incomplete", reason: "No implementation tasks yet" };
      if (f.tasks.blocked) return { status: "blocked", reason: `${f.tasks.blocked} task(s) blocked` };
      return f.tasks.done === f.tasks.total ? { status: "completed", reason: `${f.tasks.done}/${f.tasks.total} done` } : { status: "incomplete", reason: `${f.tasks.done}/${f.tasks.total} done` };
    case "product_verified":
      return f.tasks.total && f.tasks.done === f.tasks.total ? { status: "unverified", reason: "Tasks are done; a person must confirm the build works" } : { status: "incomplete", reason: "Implementation not finished" };
    case "static_checks":
      if (!f.checks) return { status: "incomplete", reason: "No check run yet" };
      return Object.values(f.checks).includes("fail") ? { status: "blocked", reason: "At least one static check failed" } : { status: "completed", reason: "All static checks passed or were skipped with a warning" };
    case "automated_tests":
      return f.externalTests === "passed" ? { status: "completed", reason: "External test run recorded as passed" } : f.externalTests === "failed" ? { status: "blocked", reason: "External test run recorded as failed" } : { status: "unverified", reason: "VentureOS does not run product tests; record an external CI result" };
    case "no_secrets":
      return !c("secrets_scan") ? { status: "incomplete", reason: "No check run yet" } : c("secrets_scan") === "pass" ? { status: "completed", reason: "Secret scan passed" } : { status: "blocked", reason: "Secret scan found secret-shaped content" };
    case "data_isolation":
      return !c("sql_rls") ? { status: "incomplete", reason: "No check run yet" } : c("sql_rls") === "pass" ? { status: "completed", reason: "Every table has RLS and a policy" } : c("sql_rls") === "fail" ? { status: "blocked", reason: "A table lacks RLS or a policy" } : { status: "unverified", reason: "No schema to check" };
    case "security_review":
      return { status: "unverified", reason: "Needs a person's review" };
    case "onboarding_flow":
    case "support_procedures":
      return f.opsKinds.includes(key === "onboarding_flow" ? "onboarding_workflow" : "support_procedures") ? { status: "unverified", reason: "Drafted; a document is not proof it works" } : { status: "incomplete", reason: "Not drafted yet" };
    case "onboarding_tested":
      return { status: "unverified", reason: "Needs a person to test it with a user" };
    case "pricing_model":
      return !f.revenue.exists ? { status: "incomplete", reason: "No revenue model" } : f.revenue.missingInputs ? { status: "incomplete", reason: `${f.revenue.missingInputs} input(s) missing` } : { status: "completed", reason: "Every required input entered (values are your assumptions)" };
    case "pricing_validated":
      return f.researchBackedWtp ? { status: "completed", reason: "A research-backed willingness-to-pay finding exists" } : { status: "unverified", reason: "Willingness to pay is an assumption or hypothesis" };
    case "payments_live":
      return { status: "incomplete", reason: "Needs a person to confirm a configured, tested provider (opening an account needs approval)" };
    case "kpis_defined":
      return f.kpisWithTargets ? { status: "completed", reason: `${f.kpisWithTargets} KPI(s) with targets` } : { status: "incomplete", reason: "No KPI has a target" };
    case "analytics_instrumented":
      return { status: "unverified", reason: "Needs a person to confirm events arrive" };
    case "support_channel":
      return { status: "incomplete", reason: "Needs a person to confirm the channel is staffed" };
    case "terms_privacy":
    case "regulatory_review":
      return { status: "incomplete", reason: "Needs a person's review (VentureOS gives no legal advice)" };
    case "gtm_strategy":
      return f.gtmStrategyReady ? { status: "completed", reason: "Every required GTM section is filled" } : { status: "incomplete", reason: "GTM strategy has missing sections" };
    case "channel_approved":
      return f.channelsApproved ? { status: "completed", reason: `${f.channelsApproved} channel(s) approved` } : { status: "incomplete", reason: "No channel approved" };
    case "operations_docs": {
      const n = new Set(f.opsKinds).size;
      return n >= 7 ? { status: "unverified", reason: "All 7 drafted; drafts are not proof of operation" } : { status: "incomplete", reason: `${n}/7 drafted` };
    }
    case "launch_approval":
      return f.launchApproval === "approved" ? { status: "completed", reason: "product_launch approval approved" } : f.launchApproval === "rejected" ? { status: "blocked", reason: "product_launch approval rejected" } : f.launchApproval === "pending" ? { status: "incomplete", reason: "Approval pending" } : { status: "incomplete", reason: "No product_launch approval requested" };
  }
  return { status: "unverified", reason: "Unknown item" };
}

export function canAttest(itemKey: string, status: AttestationStatus): string | null {
  const def = LAUNCH_ITEMS.find((i) => i.key === itemKey);
  if (!def) return "Unknown launch item";
  if (status === "completed" && !def.attestable) return "This item is verified from VentureOS records and cannot be completed by attestation";
  if (status === "not_applicable" && !def.canBeNotApplicable) return "This item cannot be marked not applicable";
  return null;
}

export function assessLaunch(f: LaunchFacts, attestations: readonly Attestation[] = []): LaunchAssessment {
  const items: LaunchItem[] = LAUNCH_ITEMS.map((def) => {
    const a = auto(def.key, f);
    const att = [...attestations].reverse().find((x) => x.itemKey === def.key && !canAttest(def.key, x.status)) ?? null;
    // A blocked automatic status (failed checks/tests, rejected approval) is never overridden.
    if (att && a.status !== "blocked") {
      return { ...def, status: att.status, auto: a.status, attestation: att, reason: `${att.status === "completed" ? "Attested complete" : "Marked not applicable"}: ${att.note}` };
    }
    return { ...def, status: a.status, auto: a.status, attestation: null, reason: a.reason };
  });
  const counts = { completed: 0, incomplete: 0, blocked: 0, unverified: 0, not_applicable: 0 } as LaunchAssessment["counts"];
  for (const i of items) counts[i.status]++;
  const byArea = LAUNCH_AREAS.map((a) => {
    const xs = items.filter((i) => i.area === a.key);
    const done = xs.filter((i) => i.status === "completed" || i.status === "not_applicable").length;
    const status: ItemStatus | "not_applicable" = xs.some((i) => i.status === "blocked") ? "blocked" : xs.every((i) => i.status === "not_applicable") ? "not_applicable" : done === xs.length ? "completed" : xs.some((i) => i.status === "incomplete") ? "incomplete" : "unverified";
    return { area: a.key, label: a.label, completed: done, total: xs.length, status };
  });
  const applicable = items.filter((i) => i.status !== "not_applicable");
  const score = applicable.length ? Math.round((counts.completed / applicable.length) * 100) / 100 : 0;
  const launchReady = items.every((i) => i.status === "completed" || i.status === "not_applicable");
  const blockers = items.filter((i) => i.status === "blocked").map((i) => `${i.label}: ${i.reason}`);
  return { items, byArea, counts, score, launchReady, blockers, caveat: LAUNCH_CAVEAT };
}
