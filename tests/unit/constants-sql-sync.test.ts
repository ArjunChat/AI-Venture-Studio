/**
 * Guards against drift between the TypeScript vocabularies and the database
 * CHECK constraints: a value accepted by the UI but rejected by Postgres (or
 * vice versa) would otherwise only surface at runtime.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as C from "@/lib/domain/constants";
import { BUSINESS_MODELS } from "@/lib/intelligence/business-models";
import { EXPERIMENT_OUTCOMES, EXPERIMENT_STATUSES, EXPERIMENT_TYPES } from "@/lib/intelligence/validation";

const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
const sql = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");

/** Values listed in `check (<column> in (...))` inside `create table public.<table>`. */
function checkValues(table: string, column: string): string[] {
  const start = sql.indexOf(`create table public.${table} (`);
  if (start < 0) throw new Error(`table ${table} not found`);
  const end = sql.indexOf("\n);", start);
  const body = sql.slice(start, end);
  const m = body.match(new RegExp(`check \\(${column} in \\(([^)]*)\\)`, "s"));
  if (!m) throw new Error(`check constraint for ${table}.${column} not found`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
}
const vals = (opts: readonly { value: string }[]) => opts.map((o) => o.value).sort();

const cases: [string, string, readonly { value: string }[]][] = [
  ["user_roles", "role", C.ROLES],
  ["opportunities", "stage", C.OPPORTUNITY_STAGES],
  ["opportunities", "source", C.OPPORTUNITY_SOURCES],
  ["opportunity_assumptions", "kind", C.ASSUMPTION_KINDS],
  ["opportunity_assumptions", "topic", C.ASSUMPTION_TOPICS],
  ["opportunity_assumptions", "status", C.ASSUMPTION_STATUSES],
  ["competitors", "competitor_type", C.COMPETITOR_TYPES],
  ["opportunity_evidence", "category", C.EVIDENCE_CATEGORIES],
  ["opportunity_evidence", "evidence_status", C.EVIDENCE_STATUSES],
  ["opportunity_evidence", "confidence", C.CONFIDENCE_LEVELS],
  ["opportunity_scores", "confidence", C.CONFIDENCE_LEVELS],
  ["research_documents", "doc_type", C.RESEARCH_DOC_TYPES],
  ["research_documents", "status", C.RESEARCH_DOC_STATUSES],
  ["ventures", "status", C.VENTURE_STATUSES],
  ["ventures", "product_stage", C.PRODUCT_STAGES],
  ["documents", "doc_type", C.DOCUMENT_TYPES],
  ["agents", "category", C.AGENT_CATEGORIES],
  ["agents", "implementation_status", C.AGENT_IMPLEMENTATION_STATUSES],
  ["agents", "provider", C.MODEL_PROVIDERS],
  ["agent_runs", "status", C.AGENT_RUN_STATUSES],
  ["approvals", "approval_type", C.APPROVAL_TYPES],
  ["approvals", "status", C.APPROVAL_STATUSES],
  ["approvals", "risk_level", C.RISK_LEVELS],
  ["cost_events", "cost_category", C.COST_CATEGORIES],
  ["cost_events", "usage_type", C.USAGE_TYPES],
  ["legal_entities", "entity_type", C.LEGAL_ENTITY_TYPES],
  ["legal_entities", "status", C.LEGAL_ENTITY_STATUSES],
  ["funding_programs", "program_type", C.FUNDING_PROGRAM_TYPES],
  ["funding_programs", "source_status", C.FUNDING_SOURCE_STATUSES],
  ["funding_assessments", "eligibility_status", C.ELIGIBILITY_STATUSES],
  ["funding_assessments", "application_status", C.FUNDING_APPLICATION_STATUSES],
  ["funding_assessments", "priority", C.FUNDING_PRIORITIES],
  ["opportunity_evaluations", "business_model", BUSINESS_MODELS],
  ["validation_experiments", "experiment_type", EXPERIMENT_TYPES],
  ["validation_experiments", "status", EXPERIMENT_STATUSES],
  ["validation_experiments", "outcome", EXPERIMENT_OUTCOMES],
];

describe("constants ↔ SQL CHECK constraints", () => {
  it.each(cases)("%s.%s", (table, column, opts) => {
    expect(vals(opts)).toEqual(checkValues(table, column));
  });
});
