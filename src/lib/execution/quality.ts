/**
 * Quality evaluation framework (pure, deterministic).
 *
 * Every deliverable, blueprint and build run can be evaluated on eight
 * dimensions. The rule-based evaluator scores what it can observe and says
 * "not assessed" for the rest; it never upgrades a claim's basis and never
 * accepts its own output. Only a signed-in person can accept, reject or ask
 * for a revision (enforced by a database trigger).
 */
import { BLUEPRINT_SECTIONS, type Blueprint } from "@/lib/venture/blueprint";
import { scanForSecrets } from "@/lib/venture/artifacts";
import { checkOpenApi, checkSqlRls, checkSqlSafety } from "@/lib/venture/mvp";
import type { Requirement } from "@/lib/venture/product";
import type { TestSummary } from "./sandbox-policy";

export const QUALITY_DIMENSIONS = [
  { key: "completeness", label: "Completeness" },
  { key: "evidence_quality", label: "Evidence quality" },
  { key: "internal_consistency", label: "Internal consistency" },
  { key: "technical_validity", label: "Technical validity" },
  { key: "requirement_coverage", label: "Requirement coverage" },
  { key: "reproducibility", label: "Reproducibility" },
  { key: "security", label: "Security findings" },
  { key: "missing_information", label: "Missing information" },
] as const;
export type QualityDimension = (typeof QUALITY_DIMENSIONS)[number]["key"];
export type DimensionStatus = "pass" | "warn" | "fail" | "not_assessed";
export interface DimensionResult { key: QualityDimension; score: number | null; status: DimensionStatus; findings: string[] }
export interface QualityResult { dimensions: DimensionResult[]; overall: number | null; assessed: number; verdict: "acceptable" | "needs_revision" | "insufficient_evidence"; caveat: string }

export const QUALITY_SUBJECTS = ["deliverable", "blueprint", "build_run"] as const;
export type QualitySubject = (typeof QUALITY_SUBJECTS)[number];
export const QUALITY_EVALUATORS = ["rule_based", "human", "agent_live"] as const;
export const REVIEW_STATUSES = ["pending_review", "accepted", "needs_revision", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const QUALITY_CAVEAT = "Rule-based evaluation of what VentureOS can observe. It does not verify claims; only a person can accept a deliverable. A passing evaluation is not evidence of a business outcome.";

const status = (score: number | null, warnAt = 0.8, failAt = 0.5): DimensionStatus => (score == null ? "not_assessed" : score >= warnAt ? "pass" : score >= failAt ? "warn" : "fail");
const dim = (key: QualityDimension, score: number | null, findings: string[] = [], warnAt?: number, failAt?: number): DimensionResult =>
  ({ key, score: score == null ? null : Math.round(Math.max(0, Math.min(1, score)) * 100) / 100, status: status(score, warnAt, failAt), findings: findings.slice(0, 20) });
const na = (key: QualityDimension, why: string): DimensionResult => ({ key, score: null, status: "not_assessed", findings: [why] });

function finish(dims: DimensionResult[]): QualityResult {
  const scored = dims.filter((d) => d.score != null);
  const overall = scored.length ? Math.round((scored.reduce((n, d) => n + d.score!, 0) / scored.length) * 100) / 100 : null;
  const verdict = scored.length < 3 ? "insufficient_evidence" : dims.some((d) => d.status === "fail") ? "needs_revision" : "acceptable";
  return { dimensions: QUALITY_DIMENSIONS.map((q) => dims.find((d) => d.key === q.key) ?? na(q.key, "Not applicable to this subject")), overall, assessed: scored.length, verdict, caveat: QUALITY_CAVEAT };
}

/** Share of blueprint statements backed by a record or a sourced finding. Assumptions, hypotheses and templates stay unverified. */
export function evidenceScore(bp: Pick<Blueprint, "sections">): { score: number | null; findings: string[] } {
  const items = bp.sections.flatMap((s) => s.items);
  if (!items.length) return { score: null, findings: ["No statements to assess"] };
  const backed = items.filter((i) => i.basis === "record" || i.basis === "computed" || (i.basis === "research_backed" && !!i.source));
  const unverified = items.length - backed.length;
  return { score: backed.length / items.length, findings: unverified ? [`${unverified} of ${items.length} statement(s) are assumptions, hypotheses or templates (unverified)`] : [] };
}

export interface DeliverableInput {
  kind: string;
  category: "product" | "operations";
  content: { sections: { heading: string; body: string }[]; data?: unknown; missing: string[] };
  bodyMd: string;
  blueprintVersion: number | null;
}

/** Evaluates a deliverable against its source blueprint and the venture's requirement set. */
export function evaluateDeliverable(d: DeliverableInput, ctx: { blueprint: Pick<Blueprint, "sections"> | null; requirementIds: string[] }): QualityResult {
  const dims: DimensionResult[] = [];
  const sections = d.content.sections ?? [];
  const missingMarkers = sections.filter((s) => /\*\*MISSING\*\*|^MISSING/m.test(s.body) || !s.body.trim()).length;
  dims.push(dim("completeness", sections.length ? (sections.length - missingMarkers) / sections.length : 0, missingMarkers ? [`${missingMarkers} of ${sections.length} section(s) are empty or marked missing`] : []));
  const missing = d.content.missing ?? [];
  dims.push(dim("missing_information", 1 - Math.min(1, missing.length / 4), missing.map((m) => `Missing: ${m}`), 0.99, 0.5));
  if (ctx.blueprint) {
    const e = evidenceScore(ctx.blueprint);
    dims.push(dim("evidence_quality", e.score, e.findings, 0.6, 0.3));
  } else dims.push(na("evidence_quality", "No source blueprint"));

  // Internal consistency: every FR-n it cites must exist.
  const cited = [...new Set(d.bodyMd.match(/\bFR-\d+\b/g) ?? [])];
  const unknown = cited.filter((id) => !ctx.requirementIds.includes(id));
  dims.push(cited.length ? dim("internal_consistency", (cited.length - unknown.length) / cited.length, unknown.map((id) => `Cites unknown requirement ${id}`), 0.99, 0.8) : na("internal_consistency", "Cites no requirement ids"));

  // Technical validity for machine-checkable deliverables.
  const data = (d.content.data ?? {}) as Record<string, unknown>;
  if (d.kind === "database_schema" && typeof data.sql === "string") {
    const rls = checkSqlRls(data.sql);
    const safe = checkSqlSafety(data.sql);
    const fails = [rls, safe].filter((c) => c.status === "fail").length;
    dims.push(dim("technical_validity", 1 - fails / 2, [...rls.findings, ...safe.findings]));
  } else if (d.kind === "api_spec" && data.openapi) {
    const c = checkOpenApi(JSON.stringify(data.openapi));
    dims.push(dim("technical_validity", c.status === "fail" ? 0 : c.status === "warn" ? 0.7 : 1, c.findings));
  } else dims.push(na("technical_validity", "No machine-checkable content"));

  // Requirement coverage where the deliverable maps to requirements.
  const reqs = ctx.requirementIds;
  if (reqs.length && (d.kind === "user_stories" || d.kind === "acceptance_criteria" || d.kind === "task_breakdown" || d.kind === "testing_strategy")) {
    const covered = reqs.filter((id) => d.bodyMd.includes(id) || JSON.stringify(data).includes(`"${id}"`));
    dims.push(dim("requirement_coverage", covered.length / reqs.length, reqs.filter((id) => !covered.includes(id)).map((id) => `${id} not covered`)));
  } else dims.push(na("requirement_coverage", reqs.length ? "Not a requirement-mapping deliverable" : "No requirements recorded"));

  dims.push(d.blueprintVersion != null ? dim("reproducibility", 1, [`Deterministically generated from blueprint v${d.blueprintVersion}`]) : dim("reproducibility", 0.5, ["Source blueprint version not recorded"]));
  const secrets = scanForSecrets(d.bodyMd);
  dims.push(dim("security", secrets.length ? 0 : 1, secrets.map((s) => `Secret-shaped content (${s.rule}) on line ${s.line}`)));
  return finish(dims);
}

export function evaluateBlueprint(bp: Blueprint): QualityResult {
  const missingSections = bp.sections.filter((s) => s.status === "missing");
  const e = evidenceScore(bp);
  const capabilities = bp.product.capabilities.length;
  return finish([
    dim("completeness", bp.completeness, [`${bp.counts.complete} complete, ${bp.counts.draft} draft, ${bp.counts.missing} missing of ${BLUEPRINT_SECTIONS.length}`]),
    dim("evidence_quality", e.score, e.findings, 0.6, 0.3),
    dim("missing_information", 1 - missingSections.length / BLUEPRINT_SECTIONS.length, missingSections.map((s) => `${s.label} is missing`), 0.99, 0.5),
    dim("requirement_coverage", capabilities ? 1 : 0, capabilities ? [] : ["No product capabilities: no requirements can be derived"]),
    dim("reproducibility", 1, ["Assembled deterministically from recorded inputs"]),
    dim("security", scanForSecrets(JSON.stringify(bp)).length ? 0 : 1),
  ]);
}

export interface BuildRunInput {
  status: string; executed: boolean; tests: TestSummary | null; commands: number; redactions: number;
  workspaceSha256: string | null; requirementIds: string[]; testOutput: string;
}

export function evaluateBuildRun(b: BuildRunInput): QualityResult {
  if (!b.executed) {
    return finish([na("technical_validity", "Not executed: no sandbox ran this build"), dim("reproducibility", b.workspaceSha256 ? 1 : 0)]);
  }
  const t = b.tests;
  const dims: DimensionResult[] = [
    dim("completeness", t && t.tests > 0 ? 1 : 0, t && t.tests > 0 ? [`${t.tests} test(s) ran`] : ["No tests ran"]),
    dim("technical_validity", t && t.tests ? t.passed / t.tests : b.status === "passed" ? 1 : 0, t?.failures.map((f) => `Failed: ${f}`) ?? [`Run status ${b.status}`], 0.99, 0.8),
    dim("reproducibility", b.workspaceSha256 ? 1 : 0.5, [b.workspaceSha256 ? "Workspace content hash recorded; commands are deterministic" : "No workspace hash"]),
    dim("security", b.redactions ? 0.5 : 1, b.redactions ? [`${b.redactions} secret-shaped value(s) were redacted from the output`] : []),
  ];
  if (b.requirementIds.length) {
    const covered = b.requirementIds.filter((id) => b.testOutput.includes(id));
    dims.push(dim("requirement_coverage", covered.length / b.requirementIds.length, b.requirementIds.filter((id) => !covered.includes(id)).map((id) => `${id} has no executed test`), 0.8, 0.3));
  }
  return finish(dims);
}

/** Requirement ids from the functional-requirements deliverable data. */
export function requirementIdsOf(data: unknown): string[] {
  const reqs = (data as { requirements?: Requirement[] } | null)?.requirements;
  return Array.isArray(reqs) ? reqs.map((r) => r.id).filter((id) => /^FR-\d+$/.test(id)) : [];
}
