/**
 * Venture Creation & Execution — services (Phase 3).
 *
 * Converts an approved opportunity's venture into a blueprint, versioned
 * product and operations deliverables, an MVP workspace with tasks and an
 * implementation package, static check reports, and launch-readiness
 * assessments. Agent work is orchestrated as agent_jobs with dependencies,
 * retries and approval gates.
 *
 * Everything runs in deterministic rule-based mode: no model call, no web
 * research, $0. Nothing is deployed, published, purchased or sent. Launch
 * readiness needs human attestations and an approved product_launch
 * approval (database-enforced).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { AppError, notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";
import { getVentureGtm } from "./gtm";
import { EMPTY_STRATEGY, validateGtmStrategy, type GtmStrategy } from "@/lib/gtm/strategy";
import { isBusinessModel } from "@/lib/intelligence/business-models";
import { getOpportunityIntelligence } from "./intelligence";
import { assembleBlueprint, blueprintInputsSchema, blueprintMarkdown, EMPTY_INPUTS, type Blueprint, type BlueprintInputs, type BlueprintSourceData } from "@/lib/venture/blueprint";
import { deliverableMarkdown, generateProductDevelopment } from "@/lib/venture/product";
import { buildMvpPackage, deploymentReadiness, implementationPlan, runStaticChecks, type BuildReport, type CheckKey, type CheckStatus } from "@/lib/venture/mvp";
import { checkArtifact, type ArtifactKind } from "@/lib/venture/artifacts";
import { generateOperationsDocs, OPERATIONS_KIND_KEYS, type OperationsKind } from "@/lib/venture/operations";
import { assessLaunch, canAttest, LAUNCH_ITEMS, type Attestation, type LaunchAssessment, type LaunchFacts } from "@/lib/venture/launch";
import {
  canTransition, cascadeCancel, DEFAULT_RETRY, isPipelineStep, onJobFailure, pipelineProgress, PIPELINE_STEPS, preflight, resolveJobs,
  type ExecutorKind, type JobState, type JobView, type PipelineStepKey,
} from "@/lib/venture/orchestration";
import { executionPortfolio, type ExecutionInput } from "@/lib/venture/dashboard";
import { ventureAgent, VENTURE_RUN_DISCLAIMER, type VentureAgentKey } from "@/lib/venture/agents";
import { jobTimeoutSeconds } from "@/lib/execution/worker-policy";
import { decideExecution } from "./execution-enforcement";

// ---------------------------------------------------------------------------
// Eligibility: ventures from an approved opportunity, or with an approved venture_creation approval
// ---------------------------------------------------------------------------
interface VentureCore { id: string; name: string; status: string; opportunityId: string | null; description: string | null; targetCustomer: string | null; businessModelText: string | null }

async function loadVenture(tx: Queryable, ctx: AuthContext, ventureId: string): Promise<VentureCore> {
  const v = await one<VentureCore>(tx,
    `select id, name, status, opportunity_id as "opportunityId", description, target_customer as "targetCustomer", business_model as "businessModelText"
       from public.ventures where id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
  if (!v) throw notFound("Venture");
  return v;
}

export interface Eligibility { eligible: boolean; reason: string; approvalId: string | null }

async function eligibility(tx: Queryable, ctx: AuthContext, v: VentureCore): Promise<Eligibility> {
  const a = await one<{ id: string; type: string }>(tx,
    `select id, approval_type as type from public.approvals
      where organization_id = $1 and status = 'approved'
        and ((opportunity_id = $2 and approval_type in ('opportunity_approval', 'venture_creation'))
          or (venture_id = $3 and approval_type = 'venture_creation'))
      order by decided_at desc nulls last limit 1`, [ctx.orgId, v.opportunityId, v.id]);
  if (a) return { eligible: true, reason: `Approved ${a.type.replace(/_/g, " ")}`, approvalId: a.id };
  return {
    eligible: false, approvalId: null,
    reason: v.opportunityId
      ? "The linked opportunity has no approved opportunity_approval or venture_creation approval."
      : "This venture has no approved venture_creation approval. Request one before building a blueprint.",
  };
}

async function assertEligible(tx: Queryable, ctx: AuthContext, v: VentureCore) {
  const e = await eligibility(tx, ctx, v);
  if (!e.eligible) throw validationError(`Blueprint not allowed: ${e.reason}`);
  return e;
}

// ---------------------------------------------------------------------------
// Rule-based agent runs
// ---------------------------------------------------------------------------
async function startRun(tx: Queryable, ctx: AuthContext, key: VentureAgentKey, ventureId: string, input: Record<string, unknown>): Promise<string> {
  const agent = await one<{ id: string }>(tx, `select id from public.agents where organization_id = $1 and key = $2`, [ctx.orgId, key]);
  const spec = ventureAgent(key);
  if (!agent) throw notFound(`${spec.name} (agent registry row)`);
  const run = await one<{ id: string }>(tx,
    `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, venture_id, input, started_at, metadata, created_by)
     values ($1,$2,'running','dry_run','manual',$3,$4::jsonb, clock_timestamp(), $5::jsonb, $6) returning id`,
    [ctx.orgId, agent.id, ventureId, JSON.stringify({ reasoner: "rule_based", ...input }),
      JSON.stringify({ agentVersion: spec.version, execution: "rule_based", modelCalled: false, webResearch: false, externalActions: false }), ctx.userId]);
  await runEvent(tx, ctx, run!.id, "info", `Rule-based ${spec.name} run started. ${VENTURE_RUN_DISCLAIMER}`);
  return run!.id;
}

async function runEvent(tx: Queryable, ctx: AuthContext, runId: string, level: "info" | "warn", message: string, data: Record<string, unknown> = {}) {
  await tx.query(`insert into public.agent_run_events (organization_id, run_id, level, message, data, created_at) values ($1,$2,$3,$4,$5::jsonb, clock_timestamp())`,
    [ctx.orgId, runId, level, message.slice(0, 4000), JSON.stringify(data)]);
}

async function finishRun(tx: Queryable, runId: string, output: Record<string, unknown>) {
  await tx.query(
    `update public.agent_runs set status = 'succeeded', output = $2::jsonb, input_tokens = 0, output_tokens = 0, estimated_cost_usd = 0, completed_at = clock_timestamp() where id = $1`,
    [runId, JSON.stringify({ kind: "rule_based_venture", disclaimer: VENTURE_RUN_DISCLAIMER, ...output })]);
}

// ---------------------------------------------------------------------------
// Blueprint
// ---------------------------------------------------------------------------
const CUSTOMER_EVIDENCE = ["customer_interview", "customer_complaint", "customer_review", "community_discussion"];

async function blueprintSource(ctx: AuthContext, v: VentureCore, inputs: BlueprintInputs): Promise<BlueprintSourceData> {
  const gtm = await getVentureGtm(ctx, v.id);
  const intel = v.opportunityId ? await getOpportunityIntelligence(ctx, v.opportunityId) : null;
  return asUser(ctx, async (tx) => {
    const opp = v.opportunityId ? await one<{ title: string; problemStatement: string | null; targetCustomer: string | null; proposedSolution: string | null; monetizationModel: string | null }>(tx,
      `select title, problem_statement as "problemStatement", target_customer as "targetCustomer", proposed_solution as "proposedSolution", monetization_model as "monetizationModel"
         from public.opportunities where id = $1 and organization_id = $2`, [v.opportunityId, ctx.orgId]) : null;
    const competitors = v.opportunityId ? await tx.query<{ name: string; type: string | null; weaknesses: string | null }>(
      `select name, competitor_type as type, weaknesses from public.competitors where opportunity_id = $1 and organization_id = $2 order by created_at`, [v.opportunityId, ctx.orgId]) : [];
    const evidence = v.opportunityId ? await tx.query<{ id: string; title: string; status: string }>(
      `select id, title, evidence_status as status from public.opportunity_evidence
        where opportunity_id = $1 and organization_id = $2 and category = any ($3::text[]) order by created_at`, [v.opportunityId, ctx.orgId, CUSTOMER_EVIDENCE]) : [];
    const assumptions = v.opportunityId ? await tx.query<{ statement: string }>(
      `select statement from public.opportunity_assumptions where opportunity_id = $1 and organization_id = $2 and status in ('untested', 'testing') order by created_at`, [v.opportunityId, ctx.orgId]) : [];
    const latest = intel?.latest ?? null;
    return {
      venture: { name: v.name, description: v.description, targetCustomer: v.targetCustomer, businessModelText: v.businessModelText },
      opportunity: opp,
      businessModel: gtm.businessModel,
      businessModelSource: gtm.businessModelSource,
      customer: gtm.planId ? gtm.customer : null,
      strategy: gtm.planId ? gtm.strategy : null,
      competitors,
      customerEvidence: evidence,
      evaluation: latest && intel ? {
        version: latest.version,
        redFlags: intel.evaluation.redFlags.map((f) => ({ label: f.label, score: f.score })),
        missingInformation: intel.evaluation.missingInformation,
        costEstimate: (latest.costEstimate as NonNullable<BlueprintSourceData["evaluation"]>["costEstimate"]) ?? null,
      } : null,
      openAssumptions: assumptions.map((a) => a.statement),
      validationExperiments: (intel?.experiments ?? []).map((x) => ({ title: x.title, status: x.status, outcome: x.outcome })),
      growthExperiments: gtm.growth.map((g) => ({ title: g.title, status: g.status, outcome: g.outcome ?? null })),
      channels: gtm.channels.map((c) => ({ channel: c.channel, status: c.status, score: c.result.score })),
      revenue: gtm.primary ? { name: gtm.primary.name, analysis: gtm.primary.analysis } : null,
      inputs,
    };
  });
}

async function latestBlueprintRow(tx: Queryable, ctx: AuthContext, ventureId: string) {
  return one<{ id: string; version: number; inputs: BlueprintInputs; content: Blueprint; completeness: number; createdAt: Date; agentRunId: string | null }>(tx,
    `select id, version, inputs, content, completeness::float8 as completeness, created_at as "createdAt", agent_run_id as "agentRunId"
       from public.venture_blueprints where venture_id = $1 and organization_id = $2 order by version desc limit 1`, [ventureId, ctx.orgId]);
}

export async function generateBlueprint(ctx: AuthContext, ventureId: string, rawInputs?: unknown): Promise<{ id: string; version: number; runId: string; completeness: number }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const v = await asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    await assertEligible(tx, ctx, v);
    return v;
  });
  const previous = await asUser(ctx, (tx) => latestBlueprintRow(tx, ctx, ventureId));
  const inputs: BlueprintInputs = rawInputs === undefined ? { ...EMPTY_INPUTS, ...(previous?.inputs ?? {}) } : parse(blueprintInputsSchema, rawInputs);
  const source = await blueprintSource(ctx, v, inputs);
  const bp = assembleBlueprint(source);
  return asUser(ctx, async (tx) => {
    const runId = await startRun(tx, ctx, "venture_blueprint", ventureId, { inputsProvided: rawInputs !== undefined });
    const next = await one<{ n: number }>(tx, `select coalesce(max(version), 0) + 1 as n from public.venture_blueprints where venture_id = $1`, [ventureId]);
    const row = await one<{ id: string }>(tx,
      `insert into public.venture_blueprints (organization_id, venture_id, version, inputs, content, completeness, source, agent_run_id, created_by)
       values ($1,$2,$3,$4::jsonb,$5::jsonb,$6,'rule_based',$7,$8) returning id`,
      [ctx.orgId, ventureId, next!.n, JSON.stringify(inputs), JSON.stringify(bp), bp.completeness, runId, ctx.userId]);
    for (const s of bp.sections.filter((x) => x.status === "missing")) await runEvent(tx, ctx, runId, "warn", `Missing: ${s.label} — ${s.missing.join("; ")}`);
    await finishRun(tx, runId, { blueprintId: row!.id, version: next!.n, completeness: bp.completeness, counts: bp.counts });
    await audit(tx, ctx, { action: "blueprint.generated", entityType: "venture", entityId: ventureId, summary: `Generated blueprint v${next!.n} for "${v.name}" (${Math.round(bp.completeness * 100)}% complete)`, metadata: { blueprintId: row!.id, runId } });
    return { id: row!.id, version: next!.n, runId, completeness: bp.completeness };
  });
}

// ---------------------------------------------------------------------------
// Deliverables (product + operations)
// ---------------------------------------------------------------------------
async function insertDeliverable(tx: Queryable, ctx: AuthContext, ventureId: string, blueprintId: string, category: "product" | "operations", kind: string, title: string, content: unknown, md: string, missing: number, runId: string) {
  const next = await one<{ n: number }>(tx, `select coalesce(max(version), 0) + 1 as n from public.venture_deliverables where venture_id = $1 and kind = $2`, [ventureId, kind]);
  await tx.query(`update public.venture_deliverables set status = 'superseded' where venture_id = $1 and kind = $2 and status <> 'superseded'`, [ventureId, kind]);
  const row = await one<{ id: string }>(tx,
    `insert into public.venture_deliverables (organization_id, venture_id, blueprint_id, category, kind, version, title, content, body_md, missing_count, source, agent_run_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,'rule_based',$11,$12) returning id`,
    [ctx.orgId, ventureId, blueprintId, category, kind, next!.n, title, JSON.stringify(content), md, missing, runId, ctx.userId]);
  return { id: row!.id, version: next!.n };
}

async function requireBlueprint(tx: Queryable, ctx: AuthContext, v: VentureCore) {
  await assertEligible(tx, ctx, v);
  const bp = await latestBlueprintRow(tx, ctx, v.id);
  if (!bp) throw validationError("Generate a blueprint first.");
  return bp;
}

export async function generateProductDeliverables(ctx: AuthContext, ventureId: string): Promise<{ runId: string; blueprintVersion: number; deliverables: { kind: string; id: string; version: number; missing: number }[] }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const bp = await requireBlueprint(tx, ctx, v);
    const runId = await startRun(tx, ctx, "product_development", ventureId, { blueprintVersion: bp.version });
    const pd = generateProductDevelopment(bp.content);
    const out = [];
    for (const d of pd.deliverables) {
      const md = deliverableMarkdown(d, { ventureName: v.name, blueprintVersion: bp.version });
      const r = await insertDeliverable(tx, ctx, ventureId, bp.id, "product", d.kind, d.title, { sections: d.sections, data: d.data, missing: d.missing }, md, d.missing.length, runId);
      out.push({ kind: d.kind, ...r, missing: d.missing.length });
    }
    for (const m of pd.missing) await runEvent(tx, ctx, runId, "warn", `Missing: ${m}`);
    await finishRun(tx, runId, { blueprintVersion: bp.version, deliverables: out.length, requirements: pd.requirements.length, tasks: pd.tasks.length, missing: pd.missing });
    await audit(tx, ctx, { action: "deliverables.generated", entityType: "venture", entityId: ventureId, summary: `Generated ${out.length} product deliverables for "${v.name}" from blueprint v${bp.version}`, metadata: { runId } });
    return { runId, blueprintVersion: bp.version, deliverables: out };
  });
}

export async function generateOperations(ctx: AuthContext, ventureId: string): Promise<{ runId: string; documents: { kind: string; id: string; version: number; missing: number }[] }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const bp = await requireBlueprint(tx, ctx, v);
    const partners = await one<{ n: number }>(tx, `select count(*)::int as n from public.distribution_partners where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    const runId = await startRun(tx, ctx, "business_operations", ventureId, { blueprintVersion: bp.version });
    const docs = generateOperationsDocs(bp.content, { partnersCount: partners?.n ?? 0 });
    const out = [];
    for (const d of docs) {
      const md = deliverableMarkdown(d as never, { ventureName: v.name, blueprintVersion: bp.version });
      const r = await insertDeliverable(tx, ctx, ventureId, bp.id, "operations", d.kind, d.title, { sections: d.sections, data: d.data, missing: d.missing }, md, d.missing.length, runId);
      out.push({ kind: d.kind, ...r, missing: d.missing.length });
    }
    await finishRun(tx, runId, { blueprintVersion: bp.version, documents: out.length });
    await audit(tx, ctx, { action: "operations.generated", entityType: "venture", entityId: ventureId, summary: `Drafted ${out.length} operating documents for "${v.name}"`, metadata: { runId } });
    return { runId, documents: out };
  });
}

export async function acceptDeliverable(ctx: AuthContext, deliverableId: string): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, deliverableId);
  await asUser(ctx, async (tx) => {
    const d = await one<{ ventureId: string; kind: string; version: number; status: string }>(tx,
      `select venture_id as "ventureId", kind, version, status from public.venture_deliverables where id = $1 and organization_id = $2`, [deliverableId, ctx.orgId]);
    if (!d) throw notFound("Deliverable");
    if (d.status !== "draft") throw validationError(d.status === "accepted" ? "Already accepted." : "A superseded version cannot be accepted.");
    await tx.query(`update public.venture_deliverables set status = 'accepted', accepted_by = $3, accepted_at = now() where id = $1 and organization_id = $2`, [deliverableId, ctx.orgId, ctx.userId]);
    await audit(tx, ctx, { action: "deliverable.accepted", entityType: "venture_deliverable", entityId: deliverableId, summary: `Accepted ${d.kind.replace(/_/g, " ")} v${d.version}`, metadata: { ventureId: d.ventureId } });
  });
}

export async function getDeliverable(ctx: AuthContext, deliverableId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, deliverableId);
  return asUser(ctx, async (tx) => {
    const d = await one<{ id: string; ventureId: string; ventureName: string; category: string; kind: string; version: number; title: string; content: { sections: { heading: string; body: string }[]; data: unknown; missing: string[] }; bodyMd: string; status: string; acceptedByName: string | null; acceptedAt: Date | null; createdAt: Date; agentRunId: string | null; blueprintVersion: number | null }>(tx,
      `select d.id, d.venture_id as "ventureId", v.name as "ventureName", d.category, d.kind, d.version, d.title, d.content, d.body_md as "bodyMd", d.status,
              coalesce(u.full_name, u.email) as "acceptedByName", d.accepted_at as "acceptedAt", d.created_at as "createdAt", d.agent_run_id as "agentRunId", b.version as "blueprintVersion"
         from public.venture_deliverables d join public.ventures v on v.id = d.venture_id
         left join public.users u on u.id = d.accepted_by left join public.venture_blueprints b on b.id = d.blueprint_id
        where d.id = $1 and d.organization_id = $2`, [deliverableId, ctx.orgId]);
    if (!d) throw notFound("Deliverable");
    return d;
  });
}

// ---------------------------------------------------------------------------
// MVP factory
// ---------------------------------------------------------------------------
export async function buildMvp(ctx: AuthContext, ventureId: string): Promise<{ runId: string; projectId: string; buildNumber: number; report: BuildReport; refused: { path: string; reason: string }[] }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    await assertEligible(tx, ctx, v);
    const tb = await one<{ blueprintId: string | null }>(tx,
      `select blueprint_id as "blueprintId" from public.venture_deliverables where venture_id = $1 and organization_id = $2 and kind = 'task_breakdown' order by version desc limit 1`, [ventureId, ctx.orgId]);
    if (!tb?.blueprintId) throw validationError("Generate the product deliverables first.");
    const bp = await one<{ version: number; content: Blueprint }>(tx, `select version, content from public.venture_blueprints where id = $1`, [tb.blueprintId]);
    if (!bp) throw validationError("The blueprint behind the deliverables no longer exists; regenerate them.");
    const pd = generateProductDevelopment(bp.content);
    const runId = await startRun(tx, ctx, "mvp_factory", ventureId, { blueprintVersion: bp.version });
    await runEvent(tx, ctx, runId, "warn", "No sandboxed code-generation environment is configured: producing structured implementation artifacts instead of application code.");

    const plan = implementationPlan(pd.tasks);
    let project = await one<{ id: string; buildNumber: number }>(tx, `select id, build_number as "buildNumber" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!project) {
      project = await one<{ id: string; buildNumber: number }>(tx,
        `insert into public.venture_projects (organization_id, venture_id, name, status, created_by) values ($1,$2,$3,'planning',$4) returning id, build_number as "buildNumber"`,
        [ctx.orgId, ventureId, `${v.name} MVP`.slice(0, 200), ctx.userId]);
    }
    const buildNumber = project!.buildNumber + 1;
    await tx.query(`update public.venture_projects set plan = $3::jsonb, deliverable_set = $4::jsonb, build_number = $5, status = case when status = 'planning' then 'building' else status end where id = $1 and organization_id = $2`,
      [project!.id, ctx.orgId, JSON.stringify(plan), JSON.stringify({ blueprintVersion: bp.version }), buildNumber]);

    // Tasks: add new ones; keep progress on existing ones; cancel ones no longer in the plan.
    const existing = await tx.query<{ key: string; status: string; dependsOn: string[] }>(`select key, status, depends_on as "dependsOn" from public.project_tasks where project_id = $1`, [project!.id]);
    for (const t of pd.tasks) {
      const e = existing.find((x) => x.key === t.key);
      if (!e) {
        await tx.query(`insert into public.project_tasks (organization_id, project_id, venture_id, key, title, kind, description, depends_on, requirement_ids) values ($1,$2,$3,$4,$5,$6,$7,$8::text[],$9::text[])`,
          [ctx.orgId, project!.id, ventureId, t.key, t.title.slice(0, 200), t.kind, t.description.slice(0, 4000), t.dependsOn, t.requirementIds]);
      } else {
        if (JSON.stringify([...e.dependsOn].sort()) !== JSON.stringify([...t.dependsOn].sort())) await runEvent(tx, ctx, runId, "warn", `Task ${t.key} keeps its original dependencies (${e.dependsOn.join(", ") || "none"}); the new plan lists ${t.dependsOn.join(", ") || "none"}.`);
        await tx.query(`update public.project_tasks set title = $3, description = $4, requirement_ids = $5::text[], status = case when status = 'cancelled' then 'todo' else status end where project_id = $1 and key = $2`,
          [project!.id, t.key, t.title.slice(0, 200), t.description.slice(0, 4000), t.requirementIds]);
      }
    }
    const keys = new Set(pd.tasks.map((t) => t.key));
    for (const e of existing.filter((x) => !keys.has(x.key) && x.status !== "done" && x.status !== "cancelled")) {
      await tx.query(`update public.project_tasks set status = 'cancelled', blocked_reason = null where project_id = $1 and key = $2`, [project!.id, e.key]);
    }

    const pkg = buildMvpPackage({ ventureName: v.name, requirements: pd.requirements, stories: pd.stories, entities: pd.entities, tasks: pd.tasks });
    const refused: { path: string; reason: string }[] = [];
    for (const a of pkg.artifacts) {
      if (a.pathError || a.scan.status !== "clean") {
        refused.push({ path: a.path, reason: a.pathError ?? `Secret scan: ${a.scan.findings.map((f) => f.rule).join(", ")}` });
        continue;
      }
      await tx.query(`insert into public.project_artifacts (organization_id, project_id, venture_id, build_number, path, kind, content, sha256, bytes, scan_status, traces, created_by)
                      values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'clean',$10::text[],$11)`,
        [ctx.orgId, project!.id, ventureId, buildNumber, a.path, a.kind, a.content, a.sha256, a.bytes, a.traces ?? [], ctx.userId]);
    }
    for (const r of refused) await runEvent(tx, ctx, runId, "warn", `Artifact refused: ${r.path} (${r.reason})`);
    const report = pkg.report;
    await tx.query(`insert into public.project_check_runs (organization_id, project_id, venture_id, build_number, run_type, status, report, agent_run_id) values ($1,$2,$3,$4,'static',$5,$6::jsonb,$7)`,
      [ctx.orgId, project!.id, ventureId, buildNumber, report.status, JSON.stringify(report), runId]);
    for (const c of report.checks.filter((x) => x.status === "fail")) await runEvent(tx, ctx, runId, "warn", `Check failed: ${c.label}`, { findings: c.findings.slice(0, 20) });
    await finishRun(tx, runId, { projectId: project!.id, buildNumber, artifacts: pkg.artifacts.length - refused.length, refused: refused.length, checks: report.summary, status: report.status, codeCompiled: false, deployed: false });
    await audit(tx, ctx, { action: "mvp.built", entityType: "venture", entityId: ventureId, summary: `Generated implementation package build ${buildNumber} for "${v.name}" (checks ${report.status})`, metadata: { runId, projectId: project!.id } });
    return { runId, projectId: project!.id, buildNumber, report, refused };
  });
}

/** Re-runs the static checks over the stored artifacts of the latest build (reads them back from the database). */
export async function runChecks(ctx: AuthContext, ventureId: string): Promise<{ runId: string; buildNumber: number; report: BuildReport }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const project = await one<{ id: string; buildNumber: number; blueprintVersion: number | null }>(tx,
      `select id, build_number as "buildNumber", (deliverable_set->>'blueprintVersion')::int as "blueprintVersion" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!project || !project.buildNumber) throw validationError("Build the implementation package first.");
    const bp = await one<{ content: Blueprint }>(tx, `select content from public.venture_blueprints where venture_id = $1 and version = $2`, [ventureId, project.blueprintVersion]);
    if (!bp) throw validationError("The blueprint behind this build no longer exists.");
    const pd = generateProductDevelopment(bp.content);
    const tasks = await tx.query<{ key: string; title: string; kind: string; description: string; dependsOn: string[]; requirementIds: string[] }>(
      `select key, title, kind, description, depends_on as "dependsOn", requirement_ids as "requirementIds" from public.project_tasks where project_id = $1 and status <> 'cancelled'`, [project.id]);
    const rows = await tx.query<{ path: string; kind: ArtifactKind; content: string; traces: string[] }>(
      `select path, kind, content, traces from public.project_artifacts where project_id = $1 and build_number = $2 order by path`, [project.id, project.buildNumber]);
    const runId = await startRun(tx, ctx, "mvp_factory", ventureId, { buildNumber: project.buildNumber, recheck: true });
    const report = runStaticChecks({ requirements: pd.requirements, stories: pd.stories, tasks: tasks as never }, rows.map(checkArtifact));
    await tx.query(`insert into public.project_check_runs (organization_id, project_id, venture_id, build_number, run_type, status, report, agent_run_id) values ($1,$2,$3,$4,'static',$5,$6::jsonb,$7)`,
      [ctx.orgId, project.id, ventureId, project.buildNumber, report.status, JSON.stringify(report), runId]);
    for (const c of report.checks.filter((x) => x.status === "fail")) await runEvent(tx, ctx, runId, "warn", `Check failed: ${c.label}`, { findings: c.findings.slice(0, 20) });
    await finishRun(tx, runId, { buildNumber: project.buildNumber, checks: report.summary, status: report.status });
    await audit(tx, ctx, { action: "mvp.checked", entityType: "venture", entityId: ventureId, summary: `Static checks on build ${project.buildNumber} of "${v.name}": ${report.status}`, metadata: { runId } });
    return { runId, buildNumber: project.buildNumber, report };
  });
}

const externalRunSchema = z.object({
  status: z.enum(["passed", "failed"]),
  externalRef: z.union([z.string().trim().url().max(500).refine((s) => s.startsWith("https://"), "Use an https link"), z.literal("")]).optional().transform((s) => s || null),
  notes: z.string().trim().max(4000).optional().transform((s) => s || null),
});

export async function recordExternalTestRun(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(externalRunSchema, input);
  return asUser(ctx, async (tx) => {
    const p = await one<{ id: string; buildNumber: number }>(tx, `select id, build_number as "buildNumber" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    if (!p || !p.buildNumber) throw validationError("Build the implementation package first.");
    const row = await one<{ id: string }>(tx,
      `insert into public.project_check_runs (organization_id, project_id, venture_id, build_number, run_type, status, report, external_ref, notes, recorded_by)
       values ($1,$2,$3,$4,'external',$5,$6::jsonb,$7,$8,$9) returning id`,
      [ctx.orgId, p.id, ventureId, p.buildNumber, d.status, JSON.stringify({ recordedByPerson: true }), d.externalRef, d.notes, ctx.userId]);
    await audit(tx, ctx, { action: "tests.recorded", entityType: "venture", entityId: ventureId, summary: `Recorded an external test run as ${d.status} for build ${p.buildNumber}`, metadata: { checkRunId: row!.id } });
    return { id: row!.id };
  });
}

const taskUpdateSchema = z.object({
  status: z.enum(["todo", "in_progress", "blocked", "done", "cancelled"]),
  blockedReason: z.string().trim().max(2000).optional().transform((s) => s || null),
});

export async function updateTaskStatus(ctx: AuthContext, taskId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, taskId);
  const d = parse(taskUpdateSchema, input);
  if (d.status === "blocked" && !d.blockedReason) throw validationError("Say why the task is blocked.", { blockedReason: ["Required when blocked"] });
  await asUser(ctx, async (tx) => {
    const t = await one<{ key: string; status: string; ventureId: string; projectId: string; dependsOn: string[] }>(tx,
      `select key, status, venture_id as "ventureId", project_id as "projectId", depends_on as "dependsOn" from public.project_tasks where id = $1 and organization_id = $2`, [taskId, ctx.orgId]);
    if (!t) throw notFound("Task");
    if (t.status === d.status) return;
    if (d.status === "done") {
      const open = await tx.query<{ key: string }>(`select key from public.project_tasks where project_id = $1 and key = any ($2::text[]) and status not in ('done', 'cancelled')`, [t.projectId, t.dependsOn]);
      if (open.length) throw validationError(`Finish ${open.map((o) => o.key).join(", ")} first.`);
    }
    await tx.query(
      `update public.project_tasks set status = $3, blocked_reason = $4,
              completed_by = case when $3 = 'done' then $5::uuid else null end, completed_at = case when $3 = 'done' then now() else null end
        where id = $1 and organization_id = $2`,
      [taskId, ctx.orgId, d.status, d.status === "blocked" ? d.blockedReason : null, ctx.userId]);
    await audit(tx, ctx, { action: "task.updated", entityType: "project_task", entityId: taskId, summary: `Task ${t.key}: ${t.status} → ${d.status}`, metadata: { ventureId: t.ventureId } });
  });
}

export async function getArtifact(ctx: AuthContext, artifactId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, artifactId);
  return asUser(ctx, async (tx) => {
    const a = await one<{ id: string; ventureId: string; path: string; kind: string; content: string; sha256: string; bytes: number; buildNumber: number }>(tx,
      `select id, venture_id as "ventureId", path, kind, content, sha256, bytes, build_number as "buildNumber" from public.project_artifacts where id = $1 and organization_id = $2`, [artifactId, ctx.orgId]);
    if (!a) throw notFound("Artifact");
    return a;
  });
}

// ---------------------------------------------------------------------------
// Launch readiness
// ---------------------------------------------------------------------------
const attestSchema = z.object({
  itemKey: z.string().regex(/^[a-z_]{2,60}$/),
  status: z.enum(["completed", "not_applicable"]),
  note: z.string().trim().min(3, "Explain what was checked").max(2000),
  evidenceUrl: z.union([z.string().trim().url().max(500).refine((s) => s.startsWith("https://"), "Use an https link"), z.literal("")]).optional().transform((s) => s || null),
});

export async function attestLaunchItem(ctx: AuthContext, ventureId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "venture.write");
  parse(uuid, ventureId);
  const d = parse(attestSchema, input);
  const problem = canAttest(d.itemKey, d.status);
  if (problem) throw validationError(problem);
  return asUser(ctx, async (tx) => {
    await loadVenture(tx, ctx, ventureId);
    const row = await one<{ id: string }>(tx,
      `insert into public.launch_attestations (organization_id, venture_id, item_key, status, note, evidence_url, attested_by) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [ctx.orgId, ventureId, d.itemKey, d.status, d.note, d.evidenceUrl, ctx.userId]);
    const label = LAUNCH_ITEMS.find((i) => i.key === d.itemKey)!.label;
    await audit(tx, ctx, { action: "launch.attested", entityType: "venture", entityId: ventureId, summary: `Attested "${label}" as ${d.status.replace("_", " ")}`, metadata: { attestationId: row!.id, itemKey: d.itemKey } });
    return { id: row!.id };
  });
}

async function launchApproval(tx: Queryable, ctx: AuthContext, ventureId: string) {
  return one<{ id: string; status: string }>(tx,
    `select id, status from public.approvals where organization_id = $1 and venture_id = $2 and approval_type = 'product_launch'
      order by case status when 'approved' then 0 when 'pending' then 1 when 'changes_requested' then 2 else 3 end, created_at desc limit 1`, [ctx.orgId, ventureId]);
}

type Gtm = Awaited<ReturnType<typeof getVentureGtm>>;

/** gtm must be loaded BEFORE the caller opens its transaction (getVentureGtm opens its own). */
async function launchFacts(tx: Queryable, ctx: AuthContext, ventureId: string, gtm: Gtm): Promise<{ facts: LaunchFacts; attestations: Attestation[]; approvalId: string | null }> {
  const project = await one<{ id: string; buildNumber: number }>(tx, `select id, build_number as "buildNumber" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
  const tasks = project ? await one<{ total: number; done: number; blocked: number }>(tx,
    `select count(*) filter (where status <> 'cancelled')::int as total, count(*) filter (where status = 'done')::int as done, count(*) filter (where status = 'blocked')::int as blocked
       from public.project_tasks where project_id = $1`, [project.id]) : null;
  const lastStatic = project ? await one<{ report: BuildReport }>(tx,
    `select report from public.project_check_runs where project_id = $1 and run_type = 'static' and build_number = $2 order by created_at desc limit 1`, [project.id, project.buildNumber]) : null;
  const lastExternal = project ? await one<{ status: "passed" | "failed" }>(tx,
    `select status from public.project_check_runs where project_id = $1 and run_type = 'external' and build_number = $2 order by created_at desc limit 1`, [project.id, project.buildNumber]) : null;
  const ops = await tx.query<{ kind: string }>(`select distinct kind from public.venture_deliverables where venture_id = $1 and organization_id = $2 and category = 'operations' and status <> 'superseded'`, [ventureId, ctx.orgId]);
  const approval = await launchApproval(tx, ctx, ventureId);
  const atts = await tx.query<Attestation & { attestedByName: string | null }>(
    `select a.item_key as "itemKey", a.status, a.note, a.evidence_url as "evidenceUrl", coalesce(u.full_name, u.email) as "attestedBy", a.created_at as "attestedAt"
       from public.launch_attestations a left join public.users u on u.id = a.attested_by
      where a.venture_id = $1 and a.organization_id = $2 order by a.created_at`, [ventureId, ctx.orgId]);
  const checks: Partial<Record<CheckKey, CheckStatus>> | null = lastStatic ? Object.fromEntries(lastStatic.report.checks.map((c) => [c.key, c.status])) : null;
  const facts: LaunchFacts = {
    tasks: tasks ?? { total: 0, done: 0, blocked: 0 },
    checks,
    externalTests: lastExternal?.status ?? null,
    opsKinds: ops.map((o) => o.kind),
    revenue: { exists: !!gtm.primary, missingInputs: gtm.primary?.analysis.missingInputs.length ?? 0 },
    researchBackedWtp: gtm.customer.wtp.some((w) => w.basis === "research_backed" && (w.sources ?? []).length > 0),
    kpisWithTargets: gtm.kpis.filter((k) => k.target != null).length,
    gtmStrategyReady: gtm.planId != null && gtm.strategyReview.errors.length === 0,
    channelsApproved: gtm.channels.filter((c) => c.status === "approved" || c.status === "active").length,
    launchApproval: approval ? (approval.status === "approved" ? "approved" : approval.status === "rejected" ? "rejected" : approval.status === "withdrawn" ? null : "pending") : null,
  };
  return { facts, attestations: atts, approvalId: approval?.status === "approved" ? approval.id : null };
}

export async function assessLaunchReadiness(ctx: AuthContext, ventureId: string): Promise<{ id: string; version: number; runId: string; assessment: LaunchAssessment }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const gtm = await getVentureGtm(ctx, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const { facts, attestations, approvalId } = await launchFacts(tx, ctx, ventureId, gtm);
    const assessment = assessLaunch(facts, attestations);
    const runId = await startRun(tx, ctx, "launch_readiness", ventureId, {});
    const next = await one<{ n: number }>(tx, `select coalesce(max(version), 0) + 1 as n from public.launch_assessments where venture_id = $1`, [ventureId]);
    const row = await one<{ id: string }>(tx,
      `insert into public.launch_assessments (organization_id, venture_id, version, content, score, launch_ready, approval_id, agent_run_id, created_by)
       values ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9) returning id`,
      [ctx.orgId, ventureId, next!.n, JSON.stringify({ ...assessment, facts }), assessment.score, assessment.launchReady, approvalId, runId, ctx.userId]);
    for (const b of assessment.blockers) await runEvent(tx, ctx, runId, "warn", `Blocked: ${b}`);
    await finishRun(tx, runId, { assessmentId: row!.id, version: next!.n, score: assessment.score, launchReady: assessment.launchReady, counts: assessment.counts });
    await audit(tx, ctx, { action: "launch.assessed", entityType: "venture", entityId: ventureId, summary: `Launch readiness v${next!.n} for "${v.name}": ${Math.round(assessment.score * 100)}%${assessment.launchReady ? " — launch-ready" : ""}`, metadata: { runId } });
    return { id: row!.id, version: next!.n, runId, assessment };
  });
}

export async function requestLaunchApproval(ctx: AuthContext, ventureId: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, ventureId);
  const gtm = await getVentureGtm(ctx, ventureId);
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    const open = await one(tx, `select 1 from public.approvals where organization_id = $1 and venture_id = $2 and approval_type = 'product_launch' and status in ('pending', 'changes_requested', 'approved')`, [ctx.orgId, ventureId]);
    if (open) throw validationError("A product launch approval is already open or approved for this venture.");
    const { facts, attestations } = await launchFacts(tx, ctx, ventureId, gtm);
    const a = assessLaunch(facts, attestations);
    const rationale = `Readiness ${Math.round(a.score * 100)}% (${a.counts.completed} completed, ${a.counts.incomplete} incomplete, ${a.counts.unverified} unverified, ${a.counts.blocked} blocked).${a.blockers.length ? ` Blockers: ${a.blockers.join("; ")}` : ""}`;
    const row = await one<{ id: string }>(tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, venture_id, requested_by)
       values ($1,'product_launch',$2,$3,$4,'high',$5,$6) returning id`,
      [ctx.orgId, `Launch ${v.name}`.slice(0, 200), `Approve launching ${v.name} to customers. VentureOS does not deploy or launch anything itself; the launch is carried out by people outside VentureOS.`, rationale.slice(0, 10000), ventureId, ctx.userId]);
    await tx.query(`insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`,
      [ctx.orgId, row!.id, "Requested from the launch readiness view.", ctx.userId]);
    await audit(tx, ctx, { action: "approval.requested", entityType: "approval", entityId: row!.id, summary: `Requested product launch approval for "${v.name}"`, metadata: { ventureId } });
    return { approvalId: row!.id };
  });
}

// ---------------------------------------------------------------------------
// Orchestration (agent jobs)
// ---------------------------------------------------------------------------
interface JobRow { id: string; pipelineId: string; dispatch: "request" | "worker"; stepKey: PipelineStepKey; agentKey: string; label: string; dependsOn: string[]; state: JobState; executor: ExecutorKind; requiresApproval: boolean; approvalId: string | null; approvalStatus: string | null; attempts: number; maxAttempts: number; nextAttemptAt: Date | null; lastError: string | null; output: Record<string, unknown>; agentRunId: string | null; createdAt: Date; updatedAt: Date }

const JOB_COLUMNS = `j.id, j.pipeline_id as "pipelineId", j.dispatch, j.step_key as "stepKey", j.agent_key as "agentKey", j.label, j.depends_on as "dependsOn", j.state, j.executor,
  j.requires_approval as "requiresApproval", j.approval_id as "approvalId", a.status as "approvalStatus", j.attempts, j.max_attempts as "maxAttempts",
  j.next_attempt_at as "nextAttemptAt", j.last_error as "lastError", j.output, j.agent_run_id as "agentRunId", j.created_at as "createdAt", j.updated_at as "updatedAt"`;

async function pipelineJobs(tx: Queryable, ctx: AuthContext, pipelineId: string): Promise<JobRow[]> {
  const rows = await tx.query<JobRow>(`select ${JOB_COLUMNS} from public.agent_jobs j left join public.approvals a on a.id = j.approval_id where j.pipeline_id = $1 and j.organization_id = $2`, [pipelineId, ctx.orgId]);
  const order = PIPELINE_STEPS.map((s) => s.key as string);
  return rows.sort((x, y) => order.indexOf(x.stepKey) - order.indexOf(y.stepKey));
}

async function setJobState(tx: Queryable, ctx: AuthContext, job: Pick<JobRow, "id" | "state" | "stepKey">, ventureId: string | null, to: JobState, message: string, extra: { lastError?: string | null; nextAttemptAt?: Date | null; attempts?: number; output?: Record<string, unknown>; agentRunId?: string | null; data?: Record<string, unknown> } = {}) {
  if (!canTransition(job.state, to)) throw validationError(`Job ${job.stepKey} cannot move from ${job.state} to ${to}.`);
  await tx.query(
    `update public.agent_jobs set state = $3, last_error = coalesce($4, case when $3 in ('succeeded') then null else last_error end),
            next_attempt_at = $5, attempts = coalesce($6, attempts), output = coalesce($7::jsonb, output), agent_run_id = coalesce($8, agent_run_id),
            locked_by = case when $3 = 'running' then locked_by end, lease_expires_at = case when $3 = 'running' then lease_expires_at end,
            heartbeat_at = case when $3 = 'running' then heartbeat_at end,
            finished_at = case when $3 in ('succeeded', 'failed', 'cancelled', 'dead_letter') then now() when $3 = 'pending' then null else finished_at end,
            dead_letter_reason = case when $3 = 'dead_letter' then coalesce($4, dead_letter_reason) when $3 = 'pending' then null else dead_letter_reason end
      where id = $1 and organization_id = $2`,
    [job.id, ctx.orgId, to, extra.lastError ?? null, extra.nextAttemptAt ?? null, extra.attempts ?? null, extra.output ? JSON.stringify(extra.output) : null, extra.agentRunId ?? null]);
  await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
    [ctx.orgId, job.id, ventureId, job.state, to, message.slice(0, 4000), JSON.stringify(extra.data ?? {}), ctx.userId]);
  job.state = to;
}

const startPipelineSchema = z.object({
  executor: z.enum(["rule_based", "live_model"]).default("rule_based"),
  /** request: advanced by "Run pipeline" in the app; worker: claimed and run by a background worker. */
  dispatch: z.enum(["request", "worker"]).default("request"),
  approvalSteps: z.array(z.string()).max(PIPELINE_STEPS.length).default([]).refine((xs) => xs.every(isPipelineStep), "Unknown pipeline step"),
});

export async function startPipeline(ctx: AuthContext, ventureId: string, input: unknown = {}): Promise<{ pipelineId: string }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, ventureId);
  const d = parse(startPipelineSchema, input ?? {});
  return asUser(ctx, async (tx) => {
    const v = await loadVenture(tx, ctx, ventureId);
    await assertEligible(tx, ctx, v);
    const active = await one(tx, `select 1 from public.agent_jobs where venture_id = $1 and organization_id = $2 and state in ('pending', 'ready', 'running', 'retry_scheduled', 'awaiting_approval') and step_key <> 'sandbox_build'`, [ventureId, ctx.orgId]);
    if (active) throw validationError("A pipeline is already in progress for this venture. Finish or cancel it first.");
    const pipelineId = randomUUID();
    for (const s of PIPELINE_STEPS) {
      const job = await one<{ id: string }>(tx,
        `insert into public.agent_jobs (organization_id, venture_id, pipeline_id, step_key, agent_key, label, depends_on, state, executor, requires_approval, max_attempts, created_by, dispatch, timeout_seconds)
         values ($1,$2,$3,$4,$5,$6,$7::text[],'pending',$8,$9,$10,$11,$12,$13) returning id`,
        [ctx.orgId, ventureId, pipelineId, s.key, s.agentKey, s.label, [...s.dependsOn], d.executor, (d.approvalSteps as string[]).includes(s.key), DEFAULT_RETRY.maxAttempts, ctx.userId, d.dispatch, jobTimeoutSeconds(s.key)]);
      await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,null,'pending',$4,$5::jsonb,$6)`,
        [ctx.orgId, job!.id, ventureId, `Queued (${d.executor === "rule_based" ? "rule-based" : "live model"} executor, ${d.dispatch === "worker" ? "background worker" : "in-app run"})`, JSON.stringify({ requiresApproval: (d.approvalSteps as string[]).includes(s.key) }), ctx.userId]);
    }
    await audit(tx, ctx, { action: "pipeline.started", entityType: "venture", entityId: ventureId, summary: `Queued the execution pipeline for "${v.name}" (${PIPELINE_STEPS.length} jobs)`, metadata: { pipelineId, executor: d.executor, dispatch: d.dispatch, approvalSteps: d.approvalSteps } });
    return { pipelineId };
  });
}

export async function executeStep(ctx: AuthContext, ventureId: string, step: PipelineStepKey): Promise<{ runId: string; output: Record<string, unknown> }> {
  switch (step) {
    case "blueprint": { const r = await generateBlueprint(ctx, ventureId); return { runId: r.runId, output: { blueprintId: r.id, version: r.version, completeness: r.completeness } }; }
    case "product_development": { const r = await generateProductDeliverables(ctx, ventureId); return { runId: r.runId, output: { blueprintVersion: r.blueprintVersion, deliverables: r.deliverables.length } }; }
    case "mvp_build": { const r = await buildMvp(ctx, ventureId); return { runId: r.runId, output: { buildNumber: r.buildNumber, status: r.report.status, refused: r.refused.length } }; }
    case "static_checks": {
      const r = await runChecks(ctx, ventureId);
      if (r.report.status === "failed") throw new StepFailure(`Static checks failed: ${r.report.checks.filter((c) => c.status === "fail").map((c) => c.label).join("; ")}`, false, r.runId);
      return { runId: r.runId, output: { buildNumber: r.buildNumber, status: r.report.status, summary: r.report.summary } };
    }
    case "business_operations": { const r = await generateOperations(ctx, ventureId); return { runId: r.runId, output: { documents: r.documents.length } }; }
    case "launch_assessment": { const r = await assessLaunchReadiness(ctx, ventureId); return { runId: r.runId, output: { version: r.version, score: r.assessment.score, launchReady: r.assessment.launchReady } }; }
  }
}

export class StepFailure extends Error {
  constructor(message: string, readonly retryable: boolean, readonly runId: string | null = null) { super(message); }
}

/**
 * Advances a pipeline: resolves dependencies, then runs every ready job (and
 * every retry that is due) in dependency order until nothing more can run.
 * Deterministic and synchronous within the request.
 */
export async function runPipeline(ctx: AuthContext, pipelineId: string, opts: { now?: Date; maxSteps?: number } = {}): Promise<{ jobs: JobRow[]; progress: ReturnType<typeof pipelineProgress> }> {
  authorize(ctx, "agent.run");
  authorize(ctx, "research.write");
  parse(uuid, pipelineId);
  const now = opts.now ?? new Date();
  const ventureId = await asUser(ctx, async (tx) => {
    const j = await one<{ ventureId: string; dispatch: string }>(tx, `select venture_id as "ventureId", dispatch from public.agent_jobs where pipeline_id = $1 and organization_id = $2 limit 1`, [pipelineId, ctx.orgId]);
    if (!j) throw notFound("Pipeline");
    if (j.dispatch === "worker") throw validationError("This pipeline runs on the background worker. It advances when a worker claims its jobs.");
    return j.ventureId;
  });
  const policy = { spendLimitUsd: 0, liveProviderConfigured: false };
  for (let i = 0; i < (opts.maxSteps ?? 20); i++) {
    // 1. Resolve readiness/blocking.
    const next = await asUser(ctx, async (tx) => {
      const jobs = await pipelineJobs(tx, ctx, pipelineId);
      const views: JobView[] = jobs.map((j) => ({ key: j.stepKey, state: j.state, dependsOn: j.dependsOn, attempts: j.attempts, requiresApproval: j.requiresApproval, approved: j.approvalStatus === "approved" }));
      for (const u of resolveJobs(views)) await setJobState(tx, ctx, jobs.find((j) => j.stepKey === u.key)!, ventureId, u.to, u.reason);
      return jobs.find((j) => j.state === "ready" || (j.state === "retry_scheduled" && (!j.nextAttemptAt || j.nextAttemptAt <= now))) ?? null;
    });
    if (!next) break;
    // 2. Enforcement (recorded), then an atomic claim: only one request can move this job to running.
    const startedAt = new Date();
    const started = await asUser(ctx, async (tx) => {
      const d = await decideExecution(tx, { orgId: ctx.orgId, ventureId, jobId: next.id, action: "pipeline_step", executor: next.executor, actorUserId: ctx.userId, requiresApproval: next.requiresApproval, approvalId: next.approvalId, decidedBy: "request" });
      const pf = preflight(next.executor, policy);
      if (!d.allowed || !pf.allowed) {
        const reason = !pf.allowed ? pf.reason : d.reason;
        if (d.retryable && pf.allowed) {
          await setJobState(tx, ctx, next, ventureId, "retry_scheduled", `Waiting for capacity: ${reason}`, { lastError: reason, nextAttemptAt: new Date(now.getTime() + 30_000), data: { decisionId: d.decisionId } });
        } else {
          // Refusal: the job never runs (the database also refuses live-model jobs in 'running').
          await setJobState(tx, ctx, next, ventureId, "failed", `Preflight refused: ${reason}`, { lastError: reason, data: { preflight: pf, decisionId: d.decisionId } });
        }
        await recordAttempt(tx, ctx.orgId, next.id, ventureId, next.attempts + 1, "refused", reason, startedAt, d.decisionId);
        return null;
      }
      const claimed = await one<{ attempts: number }>(tx,
        `update public.agent_jobs set state = 'running', attempts = attempts + 1, started_at = now(), finished_at = null
          where id = $1 and organization_id = $2 and state = $3 and dispatch = 'request' returning attempts`, [next.id, ctx.orgId, next.state]);
      if (!claimed) return null; // another request claimed it first
      await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,$4,'running',$5,$6::jsonb,$7)`,
        [ctx.orgId, next.id, ventureId, next.state, `Attempt ${claimed.attempts} started (rule-based, $0)`, JSON.stringify({ decisionId: d.decisionId }), ctx.userId]);
      next.state = "running";
      next.attempts = claimed.attempts;
      return d.decisionId;
    });
    if (!started) continue;
    // 3. Execute.
    try {
      const r = await executeStep(ctx, ventureId, next.stepKey);
      await asUser(ctx, async (tx) => {
        await setJobState(tx, ctx, next, ventureId, "succeeded", "Succeeded", { output: r.output, agentRunId: r.runId, data: r.output });
        await recordAttempt(tx, ctx.orgId, next.id, ventureId, next.attempts, "succeeded", null, startedAt, started);
      });
    } catch (e) {
      const retryable = e instanceof StepFailure ? e.retryable : !(e instanceof AppError && ["validation", "forbidden", "not_found"].includes(e.code));
      const msg = e instanceof Error ? e.message : String(e);
      const decision = onJobFailure(next.attempts, { ...DEFAULT_RETRY, maxAttempts: next.maxAttempts }, retryable, msg);
      await asUser(ctx, async (tx) => {
        await setJobState(tx, ctx, next, ventureId, decision.to, decision.reason, {
          lastError: msg, nextAttemptAt: decision.delaySeconds != null ? new Date(now.getTime() + decision.delaySeconds * 1000) : null,
          agentRunId: e instanceof StepFailure ? e.runId : null, data: { retryable, delaySeconds: decision.delaySeconds },
        });
        await recordAttempt(tx, ctx.orgId, next.id, ventureId, next.attempts, decision.to === "retry_scheduled" ? "retry_scheduled" : decision.to === "dead_letter" ? "dead_letter" : "failed", msg, startedAt, started);
      });
    }
  }
  return asUser(ctx, async (tx) => {
    const jobs = await pipelineJobs(tx, ctx, pipelineId);
    // Final resolution so dependents of failures show as blocked.
    const views: JobView[] = jobs.map((j) => ({ key: j.stepKey, state: j.state, dependsOn: j.dependsOn, attempts: j.attempts, requiresApproval: j.requiresApproval, approved: j.approvalStatus === "approved" }));
    for (const u of resolveJobs(views)) await setJobState(tx, ctx, jobs.find((j) => j.stepKey === u.key)!, ventureId, u.to, u.reason);
    return { jobs, progress: pipelineProgress(jobs) };
  });
}

/** One append-only row per finished in-request attempt: rule-based, no model call, $0. */
async function recordAttempt(tx: Queryable, orgId: string, jobId: string, ventureId: string, attempt: number, outcome: string, error: string | null, startedAt: Date, decisionId: string | null) {
  const finishedAt = new Date();
  await tx.query(
    `insert into public.job_attempts (organization_id, job_id, venture_id, attempt, outcome, error, started_at, finished_at, duration_ms, provider, cost_status, decision_id)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'rule_based','no_model_call',$10)`,
    [orgId, jobId, ventureId, Math.max(1, attempt), outcome, error?.slice(0, 4000) ?? null, startedAt, finishedAt, Math.max(0, finishedAt.getTime() - startedAt.getTime()), decisionId]);
}

export async function retryJob(ctx: AuthContext, jobId: string): Promise<{ pipelineId: string; dispatch: "request" | "worker" }> {
  authorize(ctx, "agent.run");
  parse(uuid, jobId);
  return asUser(ctx, async (tx) => {
    const j = await one<JobRow & { ventureId: string | null }>(tx, `select ${JOB_COLUMNS}, j.venture_id as "ventureId" from public.agent_jobs j left join public.approvals a on a.id = j.approval_id where j.id = $1 and j.organization_id = $2`, [jobId, ctx.orgId]);
    if (!j) throw notFound("Job");
    if (j.state !== "failed" && j.state !== "dead_letter") throw validationError("Only failed or dead-lettered jobs can be retried.");
    if (j.executor === "live_model") throw validationError("Live-model jobs cannot run while paid AI is disabled.");
    await setJobState(tx, ctx, j, j.ventureId, "pending", "Retry requested by a person", { attempts: 0 });
    await audit(tx, ctx, { action: "job.retried", entityType: "agent_job", entityId: jobId, summary: `Retried job ${j.stepKey}` });
    if ((j.stepKey as string) === "sandbox_build") {
      // A retried build needs a queued build run again.
      const prev = await one<{ projectId: string; buildNumber: number; limits: unknown }>(tx, `select project_id as "projectId", build_number as "buildNumber", limits from public.build_runs where job_id = $1 order by created_at desc limit 1`, [jobId]);
      if (prev) await tx.query(`insert into public.build_runs (organization_id, venture_id, project_id, build_number, job_id, status, limits, requested_by) values ($1,$2,$3,$4,$5,'queued',$6::jsonb,$7)`,
        [ctx.orgId, j.ventureId, prev.projectId, prev.buildNumber, jobId, JSON.stringify(prev.limits ?? {}), ctx.userId]);
    }
    return { pipelineId: j.pipelineId, dispatch: j.dispatch };
  });
}

export async function cancelJob(ctx: AuthContext, jobId: string): Promise<{ cancelled: string[] }> {
  authorize(ctx, "agent.run");
  parse(uuid, jobId);
  return asUser(ctx, async (tx) => {
    const j = await one<{ pipelineId: string; ventureId: string | null; stepKey: string }>(tx, `select pipeline_id as "pipelineId", venture_id as "ventureId", step_key as "stepKey" from public.agent_jobs where id = $1 and organization_id = $2`, [jobId, ctx.orgId]);
    if (!j) throw notFound("Job");
    const jobs = await pipelineJobs(tx, ctx, j.pipelineId);
    const target = jobs.find((x) => x.id === jobId)!;
    if (!canTransition(target.state, "cancelled")) throw validationError(`A ${target.state.replace(/_/g, " ")} job cannot be cancelled.`);
    const views = jobs.map((x) => ({ key: x.stepKey, state: x.state, dependsOn: x.dependsOn, attempts: x.attempts, requiresApproval: x.requiresApproval, approved: false }));
    const keys = [target.stepKey, ...cascadeCancel(views, target.stepKey)];
    const done: string[] = [];
    for (const k of keys) {
      const x = jobs.find((y) => y.stepKey === k)!;
      if (canTransition(x.state, "cancelled")) { await setJobState(tx, ctx, x, j.ventureId, "cancelled", k === target.stepKey ? "Cancelled by a person" : `Cancelled because ${target.stepKey} was cancelled`); done.push(k); }
    }
    // A queued sandbox build is cancelled with its job; a running one is stopped by its worker.
    await tx.query(`update public.build_runs set status = 'cancelled', reason = 'Cancelled by a person before it ran' where job_id = $1 and organization_id = $2 and status = 'queued'`, [jobId, ctx.orgId]);
    await audit(tx, ctx, { action: "job.cancelled", entityType: "agent_job", entityId: jobId, summary: `Cancelled ${done.join(", ")}` });
    return { cancelled: done };
  });
}

export async function requestJobApproval(ctx: AuthContext, jobId: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, jobId);
  return asUser(ctx, async (tx) => {
    const j = await one<JobRow & { ventureId: string; ventureName: string }>(tx,
      `select ${JOB_COLUMNS}, j.venture_id as "ventureId", v.name as "ventureName" from public.agent_jobs j left join public.approvals a on a.id = j.approval_id join public.ventures v on v.id = j.venture_id where j.id = $1 and j.organization_id = $2`, [jobId, ctx.orgId]);
    if (!j) throw notFound("Job");
    if (j.state !== "awaiting_approval") throw validationError("This job is not waiting for approval.");
    if (j.approvalId && ["pending", "changes_requested", "approved"].includes(j.approvalStatus ?? "")) throw validationError("An approval request is already open for this job.");
    const row = await one<{ id: string }>(tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, risk_level, venture_id, requested_by) values ($1,'other',$2,$3,'low',$4,$5) returning id`,
      [ctx.orgId, `Run ${j.label} for ${j.ventureName}`.slice(0, 200), `Allow the rule-based ${j.agentKey.replace(/_/g, " ")} agent to run step "${j.label}". It makes no model calls, spends nothing and sends nothing outside VentureOS.`, j.ventureId, ctx.userId]);
    await tx.query(`insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`, [ctx.orgId, row!.id, "Requested by the agent orchestrator.", ctx.userId]);
    await tx.query(`update public.agent_jobs set approval_id = $3 where id = $1 and organization_id = $2`, [jobId, ctx.orgId, row!.id]);
    await tx.query(`insert into public.agent_job_events (organization_id, job_id, venture_id, from_state, to_state, message, data, actor_id) values ($1,$2,$3,'awaiting_approval','awaiting_approval','Approval requested',$4::jsonb,$5)`,
      [ctx.orgId, jobId, j.ventureId, JSON.stringify({ approvalId: row!.id }), ctx.userId]);
    await audit(tx, ctx, { action: "approval.requested", entityType: "approval", entityId: row!.id, summary: `Requested approval to run ${j.label}`, metadata: { jobId } });
    return { approvalId: row!.id };
  });
}

// ---------------------------------------------------------------------------
// Read model: one venture
// ---------------------------------------------------------------------------
export async function getVentureExecution(ctx: AuthContext, ventureId: string) {
  authorize(ctx, "workspace.read");
  parse(uuid, ventureId);
  const v = await asUser(ctx, (tx) => loadVenture(tx, ctx, ventureId));
  const gtm = await getVentureGtm(ctx, ventureId);
  const facts = await asUser(ctx, (tx) => launchFacts(tx, ctx, ventureId, gtm));
  return asUser(ctx, async (tx) => {
    const elig = await eligibility(tx, ctx, v);
    const bp = await latestBlueprintRow(tx, ctx, ventureId);
    const versions = await tx.query<{ version: number; completeness: number; createdAt: Date; createdByName: string | null }>(
      `select b.version, b.completeness::float8 as completeness, b.created_at as "createdAt", coalesce(u.full_name, u.email) as "createdByName"
         from public.venture_blueprints b left join public.users u on u.id = b.created_by where b.venture_id = $1 and b.organization_id = $2 order by version desc limit 20`, [ventureId, ctx.orgId]);
    const deliverables = await tx.query<{ id: string; category: string; kind: string; version: number; title: string; status: string; missingCount: number; createdAt: Date; acceptedByName: string | null; blueprintVersion: number | null; versions: number }>(
      `select distinct on (d.kind) d.id, d.category, d.kind, d.version, d.title, d.status, d.missing_count as "missingCount", d.created_at as "createdAt",
              coalesce(u.full_name, u.email) as "acceptedByName", b.version as "blueprintVersion",
              (select count(*)::int from public.venture_deliverables x where x.venture_id = d.venture_id and x.kind = d.kind) as versions
         from public.venture_deliverables d left join public.users u on u.id = d.accepted_by left join public.venture_blueprints b on b.id = d.blueprint_id
        where d.venture_id = $1 and d.organization_id = $2 order by d.kind, d.version desc`, [ventureId, ctx.orgId]);
    const project = await one<{ id: string; name: string; status: string; plan: ReturnType<typeof implementationPlan>; buildNumber: number; blueprintVersion: number | null }>(tx,
      `select id, name, status, plan, build_number as "buildNumber", (deliverable_set->>'blueprintVersion')::int as "blueprintVersion" from public.venture_projects where venture_id = $1 and organization_id = $2`, [ventureId, ctx.orgId]);
    const tasks = project ? await tx.query<{ id: string; key: string; title: string; kind: string; description: string; dependsOn: string[]; requirementIds: string[]; status: string; blockedReason: string | null; completedByName: string | null; completedAt: Date | null }>(
      `select t.id, t.key, t.title, t.kind, t.description, t.depends_on as "dependsOn", t.requirement_ids as "requirementIds", t.status, t.blocked_reason as "blockedReason",
              coalesce(u.full_name, u.email) as "completedByName", t.completed_at as "completedAt"
         from public.project_tasks t left join public.users u on u.id = t.completed_by where t.project_id = $1 order by t.created_at, t.key`, [project.id]) : [];
    const artifacts = project ? await tx.query<{ id: string; path: string; kind: string; bytes: number; sha256: string }>(
      `select id, path, kind, bytes, sha256 from public.project_artifacts where project_id = $1 and build_number = $2 order by path`, [project.id, project.buildNumber]) : [];
    const checkRuns = project ? await tx.query<{ id: string; buildNumber: number; runType: string; status: string; report: BuildReport | { recordedByPerson: true }; externalRef: string | null; notes: string | null; recordedByName: string | null; createdAt: Date; agentRunId: string | null }>(
      `select c.id, c.build_number as "buildNumber", c.run_type as "runType", c.status, c.report, c.external_ref as "externalRef", c.notes, coalesce(u.full_name, u.email) as "recordedByName",
              c.created_at as "createdAt", c.agent_run_id as "agentRunId"
         from public.project_check_runs c left join public.users u on u.id = c.recorded_by where c.project_id = $1 order by c.created_at desc limit 20`, [project.id]) : [];
    const lastAssessment = await one<{ id: string; version: number; score: number; launchReady: boolean; createdAt: Date }>(tx,
      `select id, version, score::float8 as score, launch_ready as "launchReady", created_at as "createdAt" from public.launch_assessments where venture_id = $1 and organization_id = $2 order by version desc limit 1`, [ventureId, ctx.orgId]);
    const latestPipeline = await one<{ pipelineId: string }>(tx, `select pipeline_id as "pipelineId" from public.agent_jobs where venture_id = $1 and organization_id = $2 and step_key <> 'sandbox_build' order by created_at desc limit 1`, [ventureId, ctx.orgId]);
    const jobs = latestPipeline ? await pipelineJobs(tx, ctx, latestPipeline.pipelineId) : [];
    const jobEvents = jobs.length ? await tx.query<{ jobId: string; fromState: string | null; toState: string; message: string; createdAt: Date; actorName: string | null }>(
      `select e.job_id as "jobId", e.from_state as "fromState", e.to_state as "toState", e.message, e.created_at as "createdAt", coalesce(u.full_name, u.email) as "actorName"
         from public.agent_job_events e left join public.users u on u.id = e.actor_id where e.job_id = any ($1::uuid[]) order by e.created_at, e.id`, [jobs.map((j) => j.id)]) : [];
    const launch = assessLaunch(facts.facts, facts.attestations);
    const latestStatic = checkRuns.find((c) => c.runType === "static" && c.buildNumber === project?.buildNumber) ?? null;
    const latestExternal = checkRuns.find((c) => c.runType === "external" && c.buildNumber === project?.buildNumber) ?? null;
    const deployment = deploymentReadiness({
      report: (latestStatic?.report as BuildReport | undefined) ?? null,
      externalTests: latestExternal ? { status: latestExternal.status as "passed" | "failed", recordedAt: latestExternal.createdAt.toISOString() } : null,
      tasks: facts.facts.tasks,
      deploymentApproved: facts.facts.launchApproval === "approved",
    });
    const launchApprovalRow = await launchApproval(tx, ctx, ventureId);
    return {
      venture: v,
      eligibility: elig,
      blueprint: bp ? { ...bp, markdown: blueprintMarkdown(bp.content, bp.version) } : null,
      blueprintVersions: versions,
      deliverables: deliverables.filter((d) => d.category === "product"),
      operations: deliverables.filter((d) => d.category === "operations"),
      project, tasks, artifacts, checkRuns, latestStatic, latestExternal, deployment,
      launch, lastAssessment, launchApproval: launchApprovalRow,
      pipeline: latestPipeline ? { id: latestPipeline.pipelineId, jobs, events: jobEvents, progress: pipelineProgress(jobs) } : null,
      opsKinds: OPERATIONS_KIND_KEYS as OperationsKind[],
    };
  });
}

export type VentureExecution = Awaited<ReturnType<typeof getVentureExecution>>;

// ---------------------------------------------------------------------------
// Portfolio execution dashboard
// ---------------------------------------------------------------------------
export async function getExecutionPortfolio(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const rows = await tx.query<{
      id: string; name: string; status: string; bpVersion: number | null; completeness: number | null; content: Blueprint | null;
      delTotal: number; delAccepted: number; tasksTotal: number; tasksDone: number; tasksBlocked: number; checkStatus: string | null; checkFailed: number | null; opsDocs: number;
      launchScore: number | null; launchReady: boolean | null; launchContent: { blockers?: string[] } | null; jobsFailed: number; jobsBlocked: number; jobsAwaiting: number; pendingApprovals: number;
      costEstimate: { buildUsdMin?: number | null; buildUsdMax?: number | null } | null; gtmModel: string | null; gtmStrategy: Partial<GtmStrategy> | null;
    }>(
      `select v.id, v.name, v.status,
              b.version as "bpVersion", b.completeness::float8 as completeness, b.content,
              (select count(*)::int from public.venture_deliverables d where d.venture_id = v.id and d.category = 'product' and d.status <> 'superseded') as "delTotal",
              (select count(*)::int from public.venture_deliverables d where d.venture_id = v.id and d.category = 'product' and d.status = 'accepted') as "delAccepted",
              (select count(*)::int from public.project_tasks t where t.venture_id = v.id and t.status <> 'cancelled') as "tasksTotal",
              (select count(*)::int from public.project_tasks t where t.venture_id = v.id and t.status = 'done') as "tasksDone",
              (select count(*)::int from public.project_tasks t where t.venture_id = v.id and t.status = 'blocked') as "tasksBlocked",
              c.status as "checkStatus", (c.report->'summary'->>'fail')::int as "checkFailed",
              (select count(distinct kind)::int from public.venture_deliverables d where d.venture_id = v.id and d.category = 'operations' and d.status <> 'superseded') as "opsDocs",
              la.score::float8 as "launchScore", la.launch_ready as "launchReady", la.content as "launchContent",
              (select count(*)::int from public.agent_jobs j where j.venture_id = v.id and j.state = 'failed') as "jobsFailed",
              (select count(*)::int from public.agent_jobs j where j.venture_id = v.id and j.state = 'blocked') as "jobsBlocked",
              (select count(*)::int from public.agent_jobs j where j.venture_id = v.id and j.state = 'awaiting_approval') as "jobsAwaiting",
              (select count(*)::int from public.approvals a where a.venture_id = v.id and a.status in ('pending', 'changes_requested')) as "pendingApprovals",
              ev.cost_estimate as "costEstimate", gp.business_model as "gtmModel", gp.strategy as "gtmStrategy"
         from public.ventures v
         left join public.gtm_plans gp on gp.venture_id = v.id
         left join lateral (select version, completeness, content from public.venture_blueprints b where b.venture_id = v.id order by version desc limit 1) b on true
         left join lateral (select status, report from public.project_check_runs c where c.venture_id = v.id and c.run_type = 'static' order by created_at desc limit 1) c on true
         left join lateral (select score, launch_ready, content from public.launch_assessments l where l.venture_id = v.id order by version desc limit 1) la on true
         left join lateral (select cost_estimate from public.opportunity_evaluations e where e.opportunity_id = v.opportunity_id order by version desc limit 1) ev on true
        where v.organization_id = $1 and v.status <> 'closed'
        order by v.created_at`, [ctx.orgId]);
    const items: ExecutionInput[] = [];
    for (const r of rows) {
      const gtmReadiness = r.gtmStrategy
        ? validateGtmStrategy({ ...EMPTY_STRATEGY, ...r.gtmStrategy, sections: { ...(r.gtmStrategy.sections ?? {}) } }, isBusinessModel(r.gtmModel) ? r.gtmModel : null).completeness
        : null;
      items.push({
        ventureId: r.id, ventureName: r.name, ventureStatus: r.status,
        blueprint: r.bpVersion ? { version: r.bpVersion, completeness: r.completeness ?? 0 } : null,
        deliverables: { total: r.delTotal, accepted: r.delAccepted },
        tasks: { total: r.tasksTotal, done: r.tasksDone, blocked: r.tasksBlocked },
        lastCheck: r.checkStatus ? { status: r.checkStatus, failed: r.checkFailed ?? 0 } : null,
        opsDocs: r.opsDocs,
        launch: r.launchScore != null ? { score: r.launchScore, launchReady: !!r.launchReady, blockers: r.launchContent?.blockers?.length ?? 0 } : null,
        gtmReadiness,
        jobs: { failed: r.jobsFailed, blocked: r.jobsBlocked, awaitingApproval: r.jobsAwaiting },
        pendingApprovals: r.pendingApprovals,
        budget: {
          buildUsdMin: r.costEstimate?.buildUsdMin ?? null, buildUsdMax: r.costEstimate?.buildUsdMax ?? null,
          peakCashNeedUsd: capitalFromBlueprint(r.content),
        },
      });
    }
    return executionPortfolio(items);
  });
}

function capitalFromBlueprint(b: Blueprint | null): number | null {
  const item = b?.sections.find((s) => s.key === "capital_requirements")?.items.find((i) => i.basis === "computed");
  const m = item?.text.match(/\$([\d,]+)/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

