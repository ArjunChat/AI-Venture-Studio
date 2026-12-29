/**
 * Venture Intelligence Engine — services.
 *
 * Orchestrates: Problem Discovery → Market Research → Evidence → Evaluation →
 * Validation Planning → Human Approval → Venture Creation.
 *
 * The engine prepares and organises; it never decides. Approving an
 * opportunity, creating a venture, spending money, contacting people and
 * paid model runs all stay behind the existing approval workflow.
 *
 * The Market Research Agent runs here in its deterministic, rule-based mode
 * only (agent_runs.mode = 'dry_run', output.kind = 'rule_based_analysis'):
 * no model is called, no web research is performed, nothing new is claimed
 * as fact. Live research is queued through startAgentRun (pre-flight + approval).
 */
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { aggregateEvidence, type EvidenceAggregate } from "@/lib/intelligence/evidence-quality";
import { evaluate, evidenceByCriterion, type CriterionAssessment, type CriterionKey, type Evaluation } from "@/lib/intelligence/evaluation";
import { isBusinessModel, type BusinessModel } from "@/lib/intelligence/business-models";
import { computeProgress, type WorkflowProgress } from "@/lib/intelligence/discovery";
import { buildRuleBasedReport, MARKET_RESEARCH_AGENT, problemBriefSchema, structureObservations, type MarketResearchReport } from "@/lib/intelligence/market-research";
import { experimentTypeLabel, type ExperimentPlan } from "@/lib/intelligence/validation";
import {
  evaluationInputSchema, experimentInputSchema, experimentUpdateSchema, type CostEstimate, type ExperimentInput,
} from "@/lib/intelligence/schemas";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

// ---------------------------------------------------------------------------
// Read model
// ---------------------------------------------------------------------------
export interface SavedEvaluation {
  id: string;
  version: number;
  businessModel: BusinessModel;
  criteria: { criterion: CriterionKey; score: number | null; rationale: string | null }[];
  costEstimate: CostEstimate | null;
  source: "rule_based" | "human" | "agent_live";
  notes: string | null;
  createdByName: string | null;
  createdAt: Date;
}

export interface Experiment {
  id: string;
  type: string;
  typeLabel: string;
  title: string;
  hypothesis: string;
  targetAudience: string;
  method: string[];
  resources: string[];
  estCostMinUsd: number;
  estCostMaxUsd: number;
  durationDays: number | null;
  successCriteria: string;
  failureCriteria: string;
  expectedLearning: string | null;
  nextDecision: string | null;
  targetsCriteria: string[];
  needsExternalContact: boolean;
  needsSpending: boolean;
  status: string;
  approvalId: string | null;
  approvalStatus: string | null;
  outcome: string | null;
  results: string | null;
  resultsRecordedByName: string | null;
  resultsRecordedAt: Date | null;
  source: string;
  createdAt: Date;
}

export interface OpportunityIntelligence {
  opportunityId: string;
  stage: string;
  evidence: EvidenceAggregate;
  latest: SavedEvaluation | null;
  history: { id: string; version: number; weightedScore: number | null; coverage: number; source: string; createdAt: Date }[];
  evaluation: Evaluation;
  experiments: Experiment[];
  progress: WorkflowProgress;
  lastAgentRun: { id: string; status: string; mode: string; createdAt: Date; kind: string | null } | null;
}

interface Loaded {
  opp: {
    id: string; title: string; summary: string | null; stage: string; problemStatement: string | null; targetCustomer: string | null;
    customerSegments: string | null; proposedSolution: string | null; monetizationModel: string | null; marketSizeAssumptions: string | null;
  };
  evidence: { status: string; sourceUrl: string | null; category: string; title: string; summary: string | null }[];
  competitorCount: number;
  assumptions: { statement: string; topic: string; status: string }[];
  latest: SavedEvaluation | null;
  experiments: Experiment[];
  scoreReadiness: "not_scored" | "incomplete" | "complete";
  hasReviewApproval: boolean;
}

const EXPERIMENT_COLUMNS = `
  x.id, x.experiment_type as type, x.title, x.hypothesis, x.target_audience as "targetAudience", x.method, x.resources,
  x.est_cost_min_usd::float8 as "estCostMinUsd", x.est_cost_max_usd::float8 as "estCostMaxUsd", x.duration_days as "durationDays",
  x.success_criteria as "successCriteria", x.failure_criteria as "failureCriteria", x.expected_learning as "expectedLearning",
  x.next_decision as "nextDecision", x.targets_criteria as "targetsCriteria", x.needs_external_contact as "needsExternalContact",
  x.needs_spending as "needsSpending", x.status, x.approval_id as "approvalId", a.status as "approvalStatus", x.outcome, x.results,
  coalesce(ru.full_name, ru.email) as "resultsRecordedByName", x.results_recorded_at as "resultsRecordedAt", x.source, x.created_at as "createdAt"`;

async function load(tx: Queryable, ctx: AuthContext, opportunityId: string): Promise<Loaded> {
  const opp = await one<Loaded["opp"]>(
    tx,
    `select id, title, summary, stage, problem_statement as "problemStatement", target_customer as "targetCustomer",
            customer_segments as "customerSegments", proposed_solution as "proposedSolution", monetization_model as "monetizationModel",
            market_size_assumptions as "marketSizeAssumptions"
       from public.opportunities where id = $1 and organization_id = $2`,
    [opportunityId, ctx.orgId],
  );
  if (!opp) throw notFound("Opportunity");
  const evidence = await tx.query<Loaded["evidence"][number]>(
    `select evidence_status as status, source_url as "sourceUrl", category, title, coalesce(observation, description) as summary
       from public.opportunity_evidence where opportunity_id = $1 and organization_id = $2 order by created_at`,
    [opportunityId, ctx.orgId],
  );
  const counts = await one<{ competitors: number }>(
    tx, `select (select count(*)::int from public.competitors where opportunity_id = $1 and organization_id = $2) as competitors`, [opportunityId, ctx.orgId]);
  const assumptions = await tx.query<Loaded["assumptions"][number]>(
    `select statement, topic, status from public.opportunity_assumptions where opportunity_id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
  const latest = await one<SavedEvaluation>(
    tx,
    `select e.id, e.version, e.business_model as "businessModel", e.criteria, e.cost_estimate as "costEstimate", e.source, e.notes,
            coalesce(u.full_name, u.email) as "createdByName", e.created_at as "createdAt"
       from public.opportunity_evaluations e left join public.users u on u.id = e.created_by
      where e.opportunity_id = $1 and e.organization_id = $2 order by e.version desc limit 1`,
    [opportunityId, ctx.orgId],
  );
  const experiments = (await tx.query<Omit<Experiment, "typeLabel">>(
    `select ${EXPERIMENT_COLUMNS}
       from public.validation_experiments x
       left join public.approvals a on a.id = x.approval_id
       left join public.users ru on ru.id = x.results_recorded_by
      where x.opportunity_id = $1 and x.organization_id = $2
      order by case x.status when 'running' then 0 when 'approved' then 1 when 'planned' then 2 when 'completed' then 3 else 4 end, x.created_at`,
    [opportunityId, ctx.orgId],
  )).map((x) => ({ ...x, typeLabel: experimentTypeLabel(x.type) }));
  const sc = await one<{ scored: number; active: number }>(
    tx,
    `select (select count(*)::int from public.opportunity_scores s join public.opportunity_score_dimensions d on d.id = s.dimension_id and d.is_active
              where s.opportunity_id = $1 and s.organization_id = $2) as scored,
            (select count(*)::int from public.opportunity_score_dimensions where organization_id = $2 and is_active) as active`,
    [opportunityId, ctx.orgId],
  );
  const scoreReadiness = !sc || sc.scored === 0 ? "not_scored" : sc.scored < sc.active ? "incomplete" : "complete";
  const review = await one(tx,
    `select 1 from public.approvals where opportunity_id = $1 and organization_id = $2 and approval_type = 'opportunity_approval' and status in ('pending', 'changes_requested', 'approved')`,
    [opportunityId, ctx.orgId]);
  return { opp, evidence, competitorCount: counts?.competitors ?? 0, assumptions, latest, experiments, scoreReadiness, hasReviewApproval: !!review };
}

function assessmentsFrom(latest: SavedEvaluation | null, evidence: Loaded["evidence"]): CriterionAssessment[] {
  const byCriterion = evidenceByCriterion(evidence);
  const saved = new Map((latest?.criteria ?? []).map((c) => [c.criterion, c]));
  return (Object.keys(byCriterion) as CriterionKey[]).map((criterion) => ({
    criterion,
    score: saved.get(criterion)?.score ?? null,
    rationale: saved.get(criterion)?.rationale ?? null,
    evidence: byCriterion[criterion],
  }));
}

function build(l: Loaded) {
  const businessModel = l.latest?.businessModel ?? null;
  const evaluation = evaluate(businessModel, assessmentsFrom(l.latest, l.evidence));
  const progress = computeProgress({
    stage: l.opp.stage,
    problemStatement: l.opp.problemStatement,
    proposedSolution: l.opp.proposedSolution,
    targetCustomer: l.opp.targetCustomer,
    evidenceCount: l.evidence.length,
    sourcedEvidenceCount: l.evidence.filter((e) => e.sourceUrl && e.status !== "assumption" && e.status !== "hypothesis").length,
    competitorCount: l.competitorCount,
    evaluationCoverage: l.latest ? evaluation.coverage : null,
    hasCostEstimate: !!l.latest?.costEstimate && (l.latest.costEstimate.buildUsdMax != null || l.latest.costEstimate.monthlyUsd != null),
    scorecardReadiness: l.scoreReadiness,
    experimentStatuses: l.experiments.map((x) => x.status),
    hasPendingOrApprovedOpportunityApproval: l.hasReviewApproval,
  });
  return { evaluation, progress };
}

export async function getOpportunityIntelligence(ctx: AuthContext, opportunityId: string): Promise<OpportunityIntelligence> {
  authorize(ctx, "workspace.read");
  parse(uuid, opportunityId);
  return asUser(ctx, async (tx) => {
    const l = await load(tx, ctx, opportunityId);
    const { evaluation, progress } = build(l);
    const history = await tx.query<OpportunityIntelligence["history"][number]>(
      `select id, version, weighted_score::float8 as "weightedScore", coverage::float8 as coverage, source, created_at as "createdAt"
         from public.opportunity_evaluations where opportunity_id = $1 and organization_id = $2 order by version desc limit 20`,
      [opportunityId, ctx.orgId],
    );
    const run = await one<{ id: string; status: string; mode: string; createdAt: Date; kind: string | null }>(
      tx,
      `select r.id, r.status, r.mode, r.created_at as "createdAt", r.output->>'kind' as kind
         from public.agent_runs r join public.agents g on g.id = r.agent_id
        where r.opportunity_id = $1 and r.organization_id = $2 and g.key = $3 order by r.created_at desc limit 1`,
      [opportunityId, ctx.orgId, MARKET_RESEARCH_AGENT.key],
    );
    return {
      opportunityId, stage: l.opp.stage, evidence: aggregateEvidence(l.evidence), latest: l.latest, history, evaluation,
      experiments: l.experiments, progress, lastAgentRun: run,
    };
  });
}

// ---------------------------------------------------------------------------
// Evaluations (append-only versions)
// ---------------------------------------------------------------------------
export async function saveEvaluation(ctx: AuthContext, opportunityId: string, input: unknown): Promise<{ id: string; version: number }> {
  authorize(ctx, "score.write");
  parse(uuid, opportunityId);
  const d = parse(evaluationInputSchema, input);
  return asUser(ctx, async (tx) => {
    const l = await load(tx, ctx, opportunityId);
    if (l.opp.stage === "archived") throw validationError("Archived opportunities cannot be evaluated.");
    const criteria = d.criteria.map((c) => ({ criterion: c.criterion, score: c.score ?? null, rationale: c.rationale ?? null }));
    const evaluation = evaluate(d.businessModel, assessmentsFrom({ ...(l.latest ?? ({} as SavedEvaluation)), businessModel: d.businessModel, criteria }, l.evidence));
    const summary = {
      weightedScore: evaluation.weightedScore, coverage: evaluation.coverage, confidence: evaluation.confidence,
      evidenceQuality: evaluation.evidenceQuality, recommendation: evaluation.recommendation,
      redFlags: evaluation.redFlags.map((f) => f.criterion), caveat: evaluation.caveat,
    };
    const row = await one<{ id: string; version: number }>(
      tx,
      `insert into public.opportunity_evaluations (organization_id, opportunity_id, version, business_model, criteria, summary, weighted_score, coverage, cost_estimate, source, notes, created_by)
       values ($1, $2, coalesce((select max(version) from public.opportunity_evaluations where opportunity_id = $2), 0) + 1,
               $3, $4::jsonb, $5::jsonb, $6, $7, $8::jsonb, 'human', $9, $10)
       returning id, version`,
      [ctx.orgId, opportunityId, d.businessModel, JSON.stringify(criteria), JSON.stringify(summary), evaluation.weightedScore,
        Math.round(evaluation.coverage * 1000) / 1000, d.costEstimate ? JSON.stringify(d.costEstimate) : null, d.notes ?? null, ctx.userId],
    );
    await audit(tx, ctx, {
      action: "evaluation.saved", entityType: "opportunity", entityId: opportunityId,
      summary: `Saved venture evaluation v${row!.version} for "${l.opp.title}" (${evaluation.weightedScore ?? "no total"}; ${Math.round(evaluation.coverage * 100)}% assessed)`,
      metadata: { evaluationId: row!.id, businessModel: d.businessModel, weightedScore: evaluation.weightedScore, confidence: evaluation.confidence },
    });
    return row!;
  });
}

// ---------------------------------------------------------------------------
// Validation experiments
// ---------------------------------------------------------------------------
function planToInput(p: ExperimentPlan): ExperimentInput {
  return {
    type: p.type, title: p.title, hypothesis: p.hypothesis, targetAudience: p.targetAudience, method: p.method, resources: p.resources,
    estCostMinUsd: p.estimatedCostUsd.min, estCostMaxUsd: p.estimatedCostUsd.max, durationDays: p.durationDays,
    successCriteria: p.successCriteria, failureCriteria: p.failureCriteria, expectedLearning: p.expectedLearning, nextDecision: p.nextDecision,
    targetsCriteria: p.targetsCriteria, needsExternalContact: p.requiresApproval.includes("external_communication"),
    needsSpending: p.requiresApproval.includes("spending"),
  };
}

async function insertExperiment(tx: Queryable, ctx: AuthContext, opportunityId: string, e: ExperimentInput, source: "human" | "rule_based", runId: string | null) {
  return one<{ id: string }>(
    tx,
    `insert into public.validation_experiments (organization_id, opportunity_id, experiment_type, title, hypothesis, target_audience, method, resources,
       est_cost_min_usd, est_cost_max_usd, duration_days, success_criteria, failure_criteria, expected_learning, next_decision, targets_criteria,
       needs_external_contact, needs_spending, status, source, agent_run_id, created_by)
     values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16::text[],$17,$18,'planned',$19,$20,$21) returning id`,
    [ctx.orgId, opportunityId, e.type, e.title, e.hypothesis, e.targetAudience, JSON.stringify(e.method), JSON.stringify(e.resources),
      e.estCostMinUsd, e.estCostMaxUsd, e.durationDays ?? null, e.successCriteria, e.failureCriteria, e.expectedLearning ?? null,
      e.nextDecision ?? null, e.targetsCriteria, e.needsExternalContact, e.needsSpending, source, runId, ctx.userId],
  );
}

export async function createExperiment(ctx: AuthContext, opportunityId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  parse(uuid, opportunityId);
  const d = parse(experimentInputSchema, input);
  return asUser(ctx, async (tx) => {
    const o = await one<{ title: string }>(tx, `select title from public.opportunities where id = $1 and organization_id = $2`, [opportunityId, ctx.orgId]);
    if (!o) throw notFound("Opportunity");
    const row = await insertExperiment(tx, ctx, opportunityId, d, "human", null);
    await audit(tx, ctx, { action: "experiment.planned", entityType: "validation_experiment", entityId: row!.id, summary: `Planned experiment "${d.title}" for "${o.title}"` });
    return row!;
  });
}

const TRANSITIONS: Record<string, string[]> = {
  planned: ["approved", "running", "cancelled"],
  approved: ["running", "cancelled", "planned"],
  running: ["completed", "cancelled"],
  completed: [],
  cancelled: ["planned"],
};

/**
 * Moves an experiment through its lifecycle. Marking it running or completed
 * records that a PERSON says it happened; results are attributed to them.
 * Contact/spending experiments need an approved approval (database-enforced).
 */
export async function updateExperiment(ctx: AuthContext, experimentId: string, input: unknown): Promise<void> {
  authorize(ctx, "research.write");
  parse(uuid, experimentId);
  const d = parse(experimentUpdateSchema, input);
  return asUser(ctx, async (tx) => {
    const x = await one<{ status: string; title: string; approvalId: string | null; needsExternalContact: boolean; needsSpending: boolean }>(
      tx,
      `select status, title, approval_id as "approvalId", needs_external_contact as "needsExternalContact", needs_spending as "needsSpending"
         from public.validation_experiments where id = $1 and organization_id = $2`,
      [experimentId, ctx.orgId],
    );
    if (!x) throw notFound("Experiment");
    if (d.status !== x.status && !TRANSITIONS[x.status]?.includes(d.status)) {
      throw validationError(`An experiment cannot move from ${x.status} to ${d.status}.`);
    }
    if (d.status === "completed" && (!d.outcome || !d.results)) {
      throw validationError("Record the outcome and what actually happened to complete an experiment.", {
        ...(d.outcome ? {} : { outcome: ["Required"] }), ...(d.results ? {} : { results: ["Required"] }),
      });
    }
    if (d.results && !["running", "completed"].includes(d.status)) throw validationError("Results can only be recorded once the experiment is running.");
    const approvalId = d.approvalId === undefined ? x.approvalId : d.approvalId;
    if (approvalId) {
      const a = await one(tx, `select 1 from public.approvals where id = $1 and organization_id = $2`, [approvalId, ctx.orgId]);
      if (!a) throw notFound("Approval");
    }
    const recording = d.results != null || d.outcome != null;
    await tx.query(
      `update public.validation_experiments set status = $3, approval_id = $4,
              outcome = case when $3 = 'completed' then $5 else null end,
              results = coalesce($6, results),
              results_recorded_by = case when $7 then $8::uuid else results_recorded_by end,
              results_recorded_at = case when $7 then now() else results_recorded_at end,
              started_at = case when $3 = 'running' and started_at is null then now() else started_at end,
              completed_at = case when $3 = 'completed' then now() else completed_at end,
              conclusion = coalesce($9, conclusion)
        where id = $1 and organization_id = $2`,
      [experimentId, ctx.orgId, d.status, approvalId, d.outcome ?? null, d.results ?? null, recording, ctx.userId, d.conclusion ?? null],
    );
    await audit(tx, ctx, {
      action: `experiment.${d.status === x.status ? "updated" : d.status}`, entityType: "validation_experiment", entityId: experimentId,
      summary: `Experiment "${x.title}": ${x.status} → ${d.status}${d.outcome ? ` (${d.outcome})` : ""}`,
      changes: d.status !== x.status ? { status: { from: x.status, to: d.status } } : null,
    });
  });
}

/** Creates the approval request an outreach / spending experiment needs, and links it. */
export async function requestExperimentApproval(ctx: AuthContext, experimentId: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, experimentId);
  return asUser(ctx, async (tx) => {
    const x = await one<{ opportunityId: string; title: string; hypothesis: string; status: string; approvalId: string | null; needsSpending: boolean; needsExternalContact: boolean; max: number; method: string[] }>(
      tx,
      `select opportunity_id as "opportunityId", title, hypothesis, status, approval_id as "approvalId", needs_spending as "needsSpending",
              needs_external_contact as "needsExternalContact", est_cost_max_usd::float8 as max, method
         from public.validation_experiments where id = $1 and organization_id = $2`,
      [experimentId, ctx.orgId],
    );
    if (!x) throw notFound("Experiment");
    if (!x.needsSpending && !x.needsExternalContact) throw validationError("This experiment needs no approval: it neither contacts people nor spends money.");
    if (x.status !== "planned") throw validationError("Only planned experiments can be submitted for approval.");
    if (x.approvalId) {
      const open = await one(tx, `select 1 from public.approvals where id = $1 and status in ('pending', 'changes_requested', 'approved')`, [x.approvalId]);
      if (open) throw validationError("This experiment already has an approval request.");
    }
    const type = x.needsSpending ? "external_spending" : "other";
    const what = [x.needsExternalContact ? "contacts people outside the studio" : null, x.needsSpending ? `may spend up to $${x.max.toFixed(2)}` : null].filter(Boolean).join(" and ");
    const a = await one<{ id: string }>(
      tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, estimated_financial_impact_usd, opportunity_id, requested_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [ctx.orgId, type, `Run validation experiment: ${x.title}`.slice(0, 200),
        `Run the experiment "${x.title}", which ${what}.\n\nMethod:\n- ${x.method.join("\n- ")}`.slice(0, 10000),
        `Hypothesis: ${x.hypothesis}`.slice(0, 10000), x.max >= 500 ? "high" : x.max > 0 ? "medium" : "low",
        x.needsSpending ? x.max : null, x.opportunityId, ctx.userId],
    );
    await tx.query(
      `insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`,
      [ctx.orgId, a!.id, "Requested for a validation experiment.", ctx.userId],
    );
    await tx.query(`update public.validation_experiments set approval_id = $3 where id = $1 and organization_id = $2`, [experimentId, ctx.orgId, a!.id]);
    await audit(tx, ctx, { action: "approval.requested", entityType: "approval", entityId: a!.id, summary: `Requested approval to run experiment "${x.title}"`, metadata: { experimentId } });
    return { approvalId: a!.id };
  });
}

// ---------------------------------------------------------------------------
// Market Research Agent — deterministic run
// ---------------------------------------------------------------------------
async function marketResearchAgent(tx: Queryable, ctx: AuthContext) {
  const a = await one<{ id: string; name: string }>(tx, `select id, name from public.agents where organization_id = $1 and key = $2`, [ctx.orgId, MARKET_RESEARCH_AGENT.key]);
  if (!a) throw notFound("Market Research Agent");
  return a;
}

async function event(tx: Queryable, ctx: AuthContext, runId: string, level: "info" | "warn", message: string, data: Record<string, unknown> = {}) {
  await tx.query(`insert into public.agent_run_events (organization_id, run_id, level, message, data, created_at) values ($1,$2,$3,$4,$5::jsonb, clock_timestamp())`,
    [ctx.orgId, runId, level, message, JSON.stringify(data)]);
}

export interface ResearchRunResult {
  runId: string;
  report: MarketResearchReport;
  experimentsAdded: number;
  hypothesesAdded: number;
}

/**
 * Runs the Market Research Agent deterministically on one opportunity.
 * Persists: the run (mode dry_run, zero cost), its events, planned
 * experiments it proposes (skipping types already planned/active), and its
 * hypotheses as untested assumptions (skipping duplicates). It never writes
 * scores, evidence or facts.
 */
export async function runMarketResearch(ctx: AuthContext, opportunityId: string, opts: { persist?: boolean } = {}): Promise<ResearchRunResult> {
  authorize(ctx, "agent.run");
  parse(uuid, opportunityId);
  const persist = opts.persist ?? true;
  if (persist) authorize(ctx, "research.write");
  return asUser(ctx, async (tx) => {
    const agent = await marketResearchAgent(tx, ctx);
    const l = await load(tx, ctx, opportunityId);
    if (l.opp.stage === "archived") throw validationError("Archived opportunities cannot be researched.");
    const report = buildRuleBasedReport({
      opportunity: l.opp,
      businessModel: l.latest && isBusinessModel(l.latest.businessModel) ? l.latest.businessModel : null,
      evidence: l.evidence,
      competitorCount: l.competitorCount,
      assumptions: l.assumptions,
      assessments: assessmentsFrom(l.latest, l.evidence),
    });
    const run = await one<{ id: string }>(
      tx,
      `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, opportunity_id, input, started_at, metadata, created_by)
       values ($1,$2,'running','dry_run','manual',$3,$4::jsonb, clock_timestamp(), $5::jsonb, $6) returning id`,
      [ctx.orgId, agent.id, opportunityId, JSON.stringify({ reasoner: "rule_based", persist }),
        JSON.stringify({ agentVersion: MARKET_RESEARCH_AGENT.version, execution: "rule_based", modelCalled: false, webResearch: false }), ctx.userId],
    );
    const runId = run!.id;
    await event(tx, ctx, runId, "info", "Rule-based Market Research run started. No AI model is called and no web research is performed.");
    await event(tx, ctx, runId, "info", "Retrieved internal evidence (no network)", { items: l.evidence.length, grade: report.evidence.grade, competitors: l.competitorCount });
    await event(tx, ctx, runId, "info", "Built research plan and gap analysis", { openQuestions: report.openQuestionCount });

    let experimentsAdded = 0;
    let hypothesesAdded = 0;
    if (persist) {
      const active = new Set(l.experiments.filter((x) => x.status !== "cancelled").map((x) => x.type));
      for (const plan of report.validationPlan) {
        if (active.has(plan.type)) continue;
        await insertExperiment(tx, ctx, opportunityId, planToInput(plan), "rule_based", runId);
        experimentsAdded++;
      }
      const existing = new Set(l.assumptions.map((a) => a.statement.trim().toLowerCase()));
      for (const h of report.hypotheses) {
        if (existing.has(h.statement.trim().toLowerCase())) continue;
        await tx.query(
          `insert into public.opportunity_assumptions (organization_id, opportunity_id, statement, kind, topic, status, validation_method, created_by)
           values ($1,$2,$3,'hypothesis',$4,'untested',$5,$6)`,
          [ctx.orgId, opportunityId, h.statement.slice(0, 2000), h.topic, "Proposed by the rule-based Market Research Agent; test with the planned validation experiments.", ctx.userId],
        );
        hypothesesAdded++;
      }
      await event(tx, ctx, runId, "info", "Saved proposals for human review", { experimentsAdded, hypothesesAdded });
    }
    for (const c of report.capabilitiesNotRun) await event(tx, ctx, runId, "warn", `Not run: ${c.key} — ${c.reason}`);
    await tx.query(
      `update public.agent_runs set status = 'succeeded', output = $2::jsonb, input_tokens = 0, output_tokens = 0, estimated_cost_usd = 0, completed_at = clock_timestamp() where id = $1`,
      [runId, JSON.stringify({ ...report, persisted: { experimentsAdded, hypothesesAdded } })],
    );
    await audit(tx, ctx, {
      action: "agent.run_executed", entityType: "agent_run", entityId: runId,
      summary: `Ran ${agent.name} (rule-based, no model) on "${l.opp.title}"`,
      metadata: { opportunityId, experimentsAdded, hypothesesAdded, cost: 0 },
    });
    return { runId, report, experimentsAdded, hypothesesAdded };
  });
}

// ---------------------------------------------------------------------------
// Problem discovery: human observations → Inbox opportunities (hypotheses)
// ---------------------------------------------------------------------------
export async function discoverProblems(ctx: AuthContext, input: unknown): Promise<{ created: { id: string; title: string }[]; runId: string }> {
  authorize(ctx, "opportunity.write");
  authorize(ctx, "agent.run");
  const brief = parse(problemBriefSchema, input);
  const candidates = structureObservations(brief);
  if (!candidates.length) throw validationError("Add at least one observation of 10 characters or more.", { observations: ["No usable observations"] });
  return asUser(ctx, async (tx) => {
    const agent = await marketResearchAgent(tx, ctx);
    const run = await one<{ id: string }>(
      tx,
      `insert into public.agent_runs (organization_id, agent_id, status, mode, trigger, input, started_at, metadata, created_by)
       values ($1,$2,'running','dry_run','manual',$3::jsonb, clock_timestamp(), $4::jsonb, $5) returning id`,
      [ctx.orgId, agent.id, JSON.stringify({ capability: "structure_observations", segment: brief.segment, signal: brief.signal ?? null, observations: candidates.length }),
        JSON.stringify({ agentVersion: MARKET_RESEARCH_AGENT.version, execution: "rule_based", modelCalled: false, webResearch: false }), ctx.userId],
    );
    const runId = run!.id;
    const created: { id: string; title: string }[] = [];
    for (const c of candidates) {
      const dup = await one(tx, `select 1 from public.opportunities where organization_id = $1 and lower(problem_statement) = lower($2) and archived_at is null`, [ctx.orgId, c.problemStatement]);
      if (dup) {
        await event(tx, ctx, runId, "info", "Skipped a duplicate of an existing opportunity", { title: c.title });
        continue;
      }
      const row = await one<{ id: string }>(
        tx,
        `insert into public.opportunities (organization_id, title, summary, problem_statement, target_customer, stage, source, created_by, updated_by, owner_id)
         values ($1,$2,$3,$4,$5,'inbox','agent',$6,$6,$6) returning id`,
        [ctx.orgId, c.title, c.summary, c.problemStatement, c.targetCustomer, ctx.userId],
      );
      await tx.query(
        `insert into public.opportunity_assumptions (organization_id, opportunity_id, statement, kind, topic, status, created_by)
         values ($1,$2,$3,'hypothesis','problem','untested',$4)`,
        [ctx.orgId, row!.id, `This problem is frequent and costly for ${c.targetCustomer}.`.slice(0, 2000), ctx.userId],
      );
      created.push({ id: row!.id, title: c.title });
    }
    await event(tx, ctx, runId, "info", "Structured observations into Inbox opportunities (hypotheses, not validated)", { created: created.length });
    await tx.query(
      `update public.agent_runs set status = 'succeeded', output = $2::jsonb, input_tokens = 0, output_tokens = 0, estimated_cost_usd = 0, completed_at = clock_timestamp() where id = $1`,
      [runId, JSON.stringify({ kind: "rule_based_analysis", capability: "structure_observations", disclaimer: "Structured from observations a person entered. No AI model, no web research; nothing here is validated.", created })],
    );
    await audit(tx, ctx, {
      action: "opportunity.discovered", entityType: "agent_run", entityId: runId,
      summary: `Added ${created.length} Inbox opportunit${created.length === 1 ? "y" : "ies"} from recorded observations (${brief.segment})`,
      metadata: { created: created.map((c) => c.id) },
    });
    return { created, runId };
  });
}

// ---------------------------------------------------------------------------
// Pipeline signals (for the opportunity list)
// ---------------------------------------------------------------------------
export interface PipelineSignal {
  opportunityId: string;
  evaluationScore: number | null;
  evaluationCoverage: number | null;
  evidenceGrade: EvidenceAggregate["grade"];
  validationStatus: WorkflowProgress["validationStatus"];
  phase: WorkflowProgress["phase"];
  completedSteps: number;
  totalSteps: number;
  nextAction: string | null;
}

export async function getPipelineSignals(ctx: AuthContext, opportunityIds: string[]): Promise<Record<string, PipelineSignal>> {
  authorize(ctx, "workspace.read");
  const ids = [...new Set(opportunityIds)].filter((id) => uuid.safeParse(id).success).slice(0, 500);
  if (!ids.length) return {};
  return asUser(ctx, async (tx) => {
    const rows = await tx.query<{
      id: string; stage: string; problemStatement: string | null; proposedSolution: string | null; targetCustomer: string | null;
      evidence: { status: string; sourceUrl: string | null }[]; competitors: number; evalScore: number | null; evalCoverage: number | null;
      hasCost: boolean; scored: number; experiments: string[]; review: boolean;
    }>(
      `select o.id, o.stage, o.problem_statement as "problemStatement", o.proposed_solution as "proposedSolution", o.target_customer as "targetCustomer",
              coalesce((select jsonb_agg(jsonb_build_object('status', e.evidence_status, 'sourceUrl', e.source_url)) from public.opportunity_evidence e where e.opportunity_id = o.id), '[]'::jsonb) as evidence,
              (select count(*)::int from public.competitors c where c.opportunity_id = o.id) as competitors,
              ev.weighted_score::float8 as "evalScore", ev.coverage::float8 as "evalCoverage",
              coalesce(ev.cost_estimate->>'buildUsdMax', ev.cost_estimate->>'monthlyUsd') is not null as "hasCost",
              (select count(*)::int from public.opportunity_scores s join public.opportunity_score_dimensions d on d.id = s.dimension_id and d.is_active where s.opportunity_id = o.id) as scored,
              coalesce((select array_agg(x.status) from public.validation_experiments x where x.opportunity_id = o.id), '{}') as experiments,
              exists (select 1 from public.approvals a where a.opportunity_id = o.id and a.approval_type = 'opportunity_approval' and a.status in ('pending', 'changes_requested', 'approved')) as review
         from public.opportunities o
         left join lateral (select weighted_score, coverage, cost_estimate from public.opportunity_evaluations e where e.opportunity_id = o.id order by version desc limit 1) ev on true
        where o.organization_id = $1 and o.id = any($2::uuid[])`,
      [ctx.orgId, ids],
    );
    const active = await one<{ n: number }>(tx, `select count(*)::int as n from public.opportunity_score_dimensions where organization_id = $1 and is_active`, [ctx.orgId]);
    const out: Record<string, PipelineSignal> = {};
    for (const r of rows) {
      const p = computeProgress({
        stage: r.stage, problemStatement: r.problemStatement, proposedSolution: r.proposedSolution, targetCustomer: r.targetCustomer,
        evidenceCount: r.evidence.length,
        sourcedEvidenceCount: r.evidence.filter((e) => e.sourceUrl && e.status !== "assumption" && e.status !== "hypothesis").length,
        competitorCount: r.competitors, evaluationCoverage: r.evalCoverage, hasCostEstimate: r.hasCost,
        scorecardReadiness: r.scored === 0 ? "not_scored" : r.scored < (active?.n ?? 0) ? "incomplete" : "complete",
        experimentStatuses: r.experiments, hasPendingOrApprovedOpportunityApproval: r.review,
      });
      out[r.id] = {
        opportunityId: r.id, evaluationScore: r.evalScore, evaluationCoverage: r.evalCoverage, evidenceGrade: aggregateEvidence(r.evidence).grade,
        validationStatus: p.validationStatus, phase: p.phase, completedSteps: p.completed, totalSteps: p.total, nextAction: p.nextAction?.label ?? null,
      };
    }
    return out;
  });
}

/**
 * The evaluation basis of one opportunity inside the caller's transaction
 * (request or worker). Used by the decision engine; same rules as the
 * intelligence page, so a recommendation never sees different numbers.
 */
export async function opportunityBasis(tx: Queryable, ctx: Pick<AuthContext, "orgId">, opportunityId: string) {
  const l = await load(tx, ctx as AuthContext, opportunityId);
  const { evaluation, progress } = build(l);
  return { opportunity: l.opp, evidence: l.evidence, assumptions: l.assumptions, experiments: l.experiments, competitorCount: l.competitorCount, latest: l.latest, evaluation, progress };
}
