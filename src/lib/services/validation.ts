/**
 * Stage E — opportunity validation and venture selection (services).
 *
 * Everything runs under the signed-in user's RLS. Nothing here contacts a
 * customer, publishes, spends, signs or takes payment: experiments are plans
 * until an approved approval exists (database-enforced), interviews and
 * commitments are a person's records, and a pilot is selected only by an
 * admin from an accepted selection run. Contact details are admin-only.
 */
import { z } from "zod";
import type { AuthContext } from "@/lib/auth/types";
import { can } from "@/lib/auth/permissions";
import { notFound, validationError } from "@/lib/errors";
import { uuid } from "@/lib/validation/schemas";
import { buildProgramme } from "@/lib/customer-validation/programme";
import { buildExperiment, VALIDATION_EXPERIMENT_TYPES, APPROVAL_GATE_LABELS, recommendedSequence, type ApprovalGate, type ValidationExperimentType } from "@/lib/customer-validation/experiments";
import { selectVenture, SELECTION_KEYS, SELECTION_WEIGHTS, type Selection, type SelectionCriterion } from "@/lib/customer-validation/selection";
import { proposeSelectionCalibration, type ValidationSnapshot } from "@/lib/customer-validation/learning";
import { computeValidation, loadCore, type CandidateCore, type ValidationStatus } from "@/lib/customer-validation/load";
import {
  AUTHORITY, BUDGET, COMMERCIAL_KINDS, COMMITMENT_KINDS, COMPETITOR_CATEGORIES, FREQUENCY, PROBLEM_CONFIRMATION, URGENCY, VALIDATION_OUTCOMES,
  type CommercialKind, type ValidationOutcome,
} from "@/lib/customer-validation/types";
import { PROFILE_KEYS, isProfileKey, type ProfileKey } from "@/lib/market/profiles";
import { VALIDATION_OBJECTIVE_PREFIX } from "@/lib/agents/registry";
import { asUser, audit, authorize, one, parse, type Queryable } from "./base";

const enumOf = <T extends string>(values: readonly T[]) => z.enum(values as unknown as [T, ...T[]]);
const optText = (max: number) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());
const optMoney = z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().min(0).max(100_000_000).nullable().optional());
const lines = (max: number, len = 1000) => z.preprocess((v) => (typeof v === "string" ? v.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : v ?? []), z.array(z.string().trim().min(1).max(len)).max(max));
const reasonSchema = z.string().trim().min(3).max(2000);

const OPEN_CANDIDATE = ["pending_review", "research_requested", "accepted"];

async function candidate(tx: Queryable, ctx: AuthContext, id: string): Promise<CandidateCore> {
  parse(uuid, id);
  const c = await loadCore(tx, ctx.orgId, id);
  if (!c || !c.signalId) throw notFound("Candidate");
  return c;
}

async function decide(tx: Queryable, ctx: AuthContext, c: CandidateCore, decision: string, to: ValidationStatus, reason: string, extra: { selectionRunId?: string | null; evidence?: Record<string, unknown> } = {}) {
  await tx.query(
    `insert into public.validation_decisions (organization_id, candidate_id, decision, from_status, to_status, reason, selection_run_id, evidence, decided_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,
    [ctx.orgId, c.id, decision, c.validationStatus, to, reason, extra.selectionRunId ?? null, JSON.stringify(extra.evidence ?? {}), ctx.userId]);
  await audit(tx, ctx, { action: `validation.${decision}`, entityType: "research_candidate", entityId: c.id, summary: `Validation of "${c.title}": ${c.validationStatus ?? "none"} → ${to}`.slice(0, 1000), changes: { validationStatus: { from: c.validationStatus, to } }, metadata: { reason } });
}

// ---------------------------------------------------------------------------
// Entering validation, programmes and decisions
// ---------------------------------------------------------------------------
/** Puts a candidate under validation and prepares its programme (v1). Analyst+. Nothing is sent. */
export async function startValidation(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ programmeVersion: number }> {
  authorize(ctx, "research.write");
  const { reason } = parse(z.object({ reason: reasonSchema }), input);
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (!OPEN_CANDIDATE.includes(c.status)) throw validationError(`A ${c.status} candidate cannot enter validation.`);
    if (c.validationStatus) throw validationError("This candidate is already in validation.");
    if (!c.intelligence) throw validationError("The candidate has no discovery intelligence.");
    await decide(tx, ctx, c, "start_validation", "under_validation", reason);
    const v = await insertProgramme(tx, ctx, c);
    return { programmeVersion: v };
  });
}

async function insertProgramme(tx: Queryable, ctx: AuthContext, c: CandidateCore): Promise<number> {
  const p = buildProgramme(c.intelligence!, c.assessment, new Date().toISOString());
  const v = (await one<{ v: number }>(tx, `select coalesce(max(version), 0)::int + 1 as v from public.validation_programmes where candidate_id = $1`, [c.id]))!.v;
  await tx.query(`insert into public.validation_programmes (organization_id, candidate_id, version, programme, assessment_id, created_by) values ($1,$2,$3,$4::jsonb,$5,$6)`,
    [ctx.orgId, c.id, v, JSON.stringify(p), c.assessmentId, ctx.userId]);
  await audit(tx, ctx, { action: "validation.programme_prepared", entityType: "research_candidate", entityId: c.id, summary: `Prepared validation programme v${v} for "${c.title}" (${p.questions.length} questions; nothing sent)` });
  return v;
}

/** A new programme version from the latest assessment (earlier versions stay). */
export async function regenerateProgramme(ctx: AuthContext, candidateId: string): Promise<{ programmeVersion: number }> {
  authorize(ctx, "research.write");
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (!c.validationStatus) throw validationError("Start validation first.");
    return { programmeVersion: await insertProgramme(tx, ctx, c) };
  });
}

const DECISIONS = { pause: "paused", resume: "under_validation", ready_for_selection: "ready_for_selection", reject: "rejected" } as const;
/** pause (analyst+); resume, ready_for_selection, reject (admin; enforced in the database too). */
export async function decideValidation(ctx: AuthContext, candidateId: string, input: unknown): Promise<void> {
  const d = parse(z.object({ decision: enumOf(Object.keys(DECISIONS) as (keyof typeof DECISIONS)[]), reason: reasonSchema }), input);
  authorize(ctx, d.decision === "pause" ? "research.write" : "approval.decide");
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (!c.validationStatus) throw validationError("This candidate is not in validation.");
    const evidence = d.decision === "ready_for_selection" || d.decision === "reject" ? (await computeValidation(tx, ctx.orgId, c)).score : null;
    await decide(tx, ctx, c, d.decision, DECISIONS[d.decision], d.reason, { evidence: evidence ? { readiness: evidence.readiness, gates: evidence.gates } : {} });
  });
}

// ---------------------------------------------------------------------------
// Interviews (no personal data unless an admin adds it, with consent)
// ---------------------------------------------------------------------------
const interviewSchema = z.object({
  interviewDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  segment: optText(300), intervieweeRole: z.string().trim().min(2).max(200), accountLabel: z.string().trim().min(1).max(120), companySize: optText(60),
  problemConfirmed: enumOf(PROBLEM_CONFIRMATION), frequency: enumOf(FREQUENCY).default("unknown"), currentSolution: optText(2000),
  existingSpendUsdPerYear: optMoney, problemCostUsdPerYear: optMoney, urgency: enumOf(URGENCY).default("unknown"), budget: enumOf(BUDGET).default("unknown"),
  authority: enumOf(AUTHORITY).default("unknown"), objections: lines(30), statements: lines(30, 2000), followUp: optText(1000),
  attachments: lines(10, 2100), experimentId: z.preprocess((v) => (v === "" ? null : v), uuid.nullable().optional()), correctsId: z.preprocess((v) => (v === "" ? null : v), uuid.nullable().optional()),
  contactName: optText(200), contactEmail: z.preprocess((v) => (v === "" ? null : v), z.string().trim().email().max(320).nullable().optional()), organizationName: optText(200),
  consent: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()).default(false),
}).refine((x) => !x.attachments.some((a) => { const u = a.split("|").pop()!.trim(); return /^[a-z]+:/i.test(u) && !/^https:\/\//i.test(u); }), { message: "Attachment links must be https", path: ["attachments"] })
  .refine((x) => x.interviewDate <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), { message: "An interview cannot be in the future", path: ["interviewDate"] });

/** Records an interview a person HELD. Analyst+. Contact details need admin and the interviewee's consent. */
export async function recordInterview(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(interviewSchema, input);
  const hasContact = Boolean(d.contactName || d.contactEmail || d.organizationName);
  if (hasContact && !can(ctx.role, "approval.decide")) throw validationError("Only an admin can store contact details.", { contactName: ["Admin only"] });
  if (hasContact && !d.consent) throw validationError("Record the interviewee's consent before storing contact details.", { consent: ["Required"] });
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (c.validationStatus !== "under_validation") throw validationError("Interviews are recorded while the candidate is under validation.");
    const attachments = d.attachments.map((a) => { const [l, u] = a.includes("|") ? a.split("|").map((s) => s.trim()) : [a, null]; return { label: l.slice(0, 200), url: u && /^https:\/\//i.test(u) ? u : null }; });
    const row = (await one<{ id: string }>(tx,
      `insert into public.customer_interviews (organization_id, candidate_id, experiment_id, corrects_id, interview_date, segment, interviewee_role, account_label, company_size, problem_confirmed,
         frequency, current_solution, existing_spend_usd_per_year, problem_cost_usd_per_year, urgency, budget, authority, objections, statements, follow_up, attachments, recorded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb,$19::jsonb,$20,$21::jsonb,$22) returning id`,
      [ctx.orgId, c.id, d.experimentId ?? null, d.correctsId ?? null, d.interviewDate, d.segment ?? null, d.intervieweeRole, d.accountLabel, d.companySize ?? null, d.problemConfirmed,
        d.frequency, d.currentSolution ?? null, d.existingSpendUsdPerYear ?? null, d.problemCostUsdPerYear ?? null, d.urgency, d.budget, d.authority,
        JSON.stringify(d.objections), JSON.stringify(d.statements), d.followUp ?? null, JSON.stringify(attachments), ctx.userId]))!;
    if (hasContact) {
      await tx.query(`insert into public.interview_contacts (organization_id, interview_id, contact_name, contact_email, organization_name, consent, recorded_by) values ($1,$2,$3,$4,$5,true,$6)`,
        [ctx.orgId, row.id, d.contactName ?? null, d.contactEmail ?? null, d.organizationName ?? null, ctx.userId]);
    }
    await audit(tx, ctx, { action: d.correctsId ? "validation.interview_corrected" : "validation.interview_recorded", entityType: "customer_interview", entityId: row.id,
      summary: `Recorded an interview (${d.intervieweeRole}, ${d.accountLabel}) for "${c.title}": ${d.problemConfirmed.replace(/_/g, " ")}`.slice(0, 1000), metadata: { candidateId: c.id, contactStored: hasContact } });
    return row;
  });
}

/** Admin-only: an interview's contact details. */
export async function getInterviewContact(ctx: AuthContext, interviewId: string) {
  authorize(ctx, "approval.decide");
  parse(uuid, interviewId);
  return asUser(ctx, async (tx) => {
    const row = await one<{ contactName: string | null; contactEmail: string | null; organizationName: string | null; createdAt: Date }>(tx,
      `select contact_name as "contactName", contact_email as "contactEmail", organization_name as "organizationName", created_at as "createdAt" from public.interview_contacts where interview_id = $1 and organization_id = $2`, [interviewId, ctx.orgId]);
    // Every read of personal details is audited (who and which interview; never the details themselves).
    if (row) await audit(tx, ctx, { action: "interview.contact_viewed", entityType: "customer_interview", entityId: interviewId, summary: "Viewed an interviewee's contact details" });
    return row;
  });
}

/** Admin-only: removes contact details (on request); the anonymous interview stays. */
export async function deleteInterviewContact(ctx: AuthContext, interviewId: string): Promise<void> {
  authorize(ctx, "approval.decide");
  parse(uuid, interviewId);
  return asUser(ctx, async (tx) => {
    const r = await tx.query<{ id: string }>(`delete from public.interview_contacts where interview_id = $1 and organization_id = $2 returning id`, [interviewId, ctx.orgId]);
    if (!r.length) throw notFound("Contact details");
    await audit(tx, ctx, { action: "validation.contact_deleted", entityType: "customer_interview", entityId: interviewId, summary: "Deleted an interviewee's contact details" });
  });
}

// ---------------------------------------------------------------------------
// Commercial evidence (willingness-to-pay ladder)
// ---------------------------------------------------------------------------
const commercialSchema = z.object({
  kind: enumOf(COMMERCIAL_KINDS), accountLabel: z.string().trim().min(1).max(120), segment: optText(300), amountUsd: optMoney,
  period: z.preprocess((v) => (v === "" ? null : v), z.enum(["one_time", "monthly", "annual"]).nullable().optional()),
  description: z.string().trim().min(3).max(2000), reference: optText(500),
  interviewId: z.preprocess((v) => (v === "" ? null : v), uuid.nullable().optional()), experimentId: z.preprocess((v) => (v === "" ? null : v), uuid.nullable().optional()),
}).refine((x) => (x.amountUsd == null) === (x.period == null), { message: "Give both an amount and a period, or neither", path: ["period"] })
  .refine((x) => !COMMITMENT_KINDS.includes(x.kind) || Boolean(x.reference), { message: "A commitment needs a document reference", path: ["reference"] })
  .refine((x) => !["deposit", "revenue"].includes(x.kind) || x.amountUsd != null, { message: "Money received needs an amount", path: ["amountUsd"] });

/** Records commercial evidence. Interest and statements: analyst+. Commitments (LOI and stronger): admin, with a reference. Nothing is invoiced or charged. */
export async function recordCommercialEvidence(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(commercialSchema, input);
  if (COMMITMENT_KINDS.includes(d.kind as CommercialKind)) authorize(ctx, "approval.decide");
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (!c.validationStatus || c.validationStatus === "rejected") throw validationError("Start validation first.");
    const row = (await one<{ id: string }>(tx,
      `insert into public.commercial_evidence (organization_id, candidate_id, kind, account_label, segment, amount_usd, period, description, reference, interview_id, experiment_id, recorded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning id`,
      [ctx.orgId, c.id, d.kind, d.accountLabel, d.segment ?? null, d.amountUsd ?? null, d.period ?? null, d.description, d.reference ?? null, d.interviewId ?? null, d.experimentId ?? null, ctx.userId]))!;
    await audit(tx, ctx, { action: "validation.commercial_recorded", entityType: "commercial_evidence", entityId: row.id, summary: `Recorded ${d.kind.replace(/_/g, " ")} from ${d.accountLabel} for "${c.title}"`.slice(0, 1000), metadata: { candidateId: c.id, kind: d.kind } });
    return row;
  });
}

/** Admin: marks a commercial record verified against its document. */
export async function verifyCommercialEvidence(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "approval.decide");
  parse(uuid, id);
  return asUser(ctx, async (tx) => {
    const r = await one<{ kind: string; verified: boolean; reference: string | null }>(tx, `select kind, verified, reference from public.commercial_evidence where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!r) throw notFound("Commercial evidence");
    if (r.verified) throw validationError("Already verified.");
    if (!r.reference) throw validationError("Only evidence with a document reference can be verified.");
    await tx.query(`update public.commercial_evidence set verified = true, verified_by = $3, verified_at = now() where id = $1 and organization_id = $2`, [id, ctx.orgId, ctx.userId]);
    await audit(tx, ctx, { action: "validation.commercial_verified", entityType: "commercial_evidence", entityId: id, summary: `Verified a ${r.kind.replace(/_/g, " ")} record` });
  });
}

// ---------------------------------------------------------------------------
// Competitive validation
// ---------------------------------------------------------------------------
const competitorSchema = z.object({
  name: z.string().trim().min(1).max(200), category: enumOf(COMPETITOR_CATEGORIES), product: optText(1000), targetCustomer: optText(500),
  pricing: optText(1000), pricingSourceUrl: z.preprocess((v) => (v === "" ? null : v), z.string().trim().url().max(2000).regex(/^https:\/\//i, "Use an https link").nullable().optional()),
  positioning: optText(1000), distribution: optText(1000), strengths: lines(15), weaknesses: lines(15), complaints: lines(15),
  sources: z.preprocess((v) => (typeof v === "string" ? v.split(/\s+/).filter(Boolean) : v ?? []), z.array(z.string().url().regex(/^https:\/\//i, "Use https links")).max(20)),
}).refine((x) => !x.pricing || Boolean(x.pricingSourceUrl), { message: "Give the page the price comes from; never estimate a competitor's price", path: ["pricingSourceUrl"] });

/** Records or updates (by name) a competitor or alternative for a candidate. Analyst+. */
export async function saveCompetitorEntry(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(competitorSchema, input);
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    const row = (await one<{ id: string; inserted: boolean }>(tx,
      `insert into public.competitor_entries (organization_id, candidate_id, name, category, product, target_customer, pricing, pricing_source_url, positioning, distribution, strengths, weaknesses, complaints, sources, recorded_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15)
       on conflict (candidate_id, name) do update set category = excluded.category, product = excluded.product, target_customer = excluded.target_customer, pricing = excluded.pricing,
         pricing_source_url = excluded.pricing_source_url, positioning = excluded.positioning, distribution = excluded.distribution, strengths = excluded.strengths,
         weaknesses = excluded.weaknesses, complaints = excluded.complaints, sources = excluded.sources, researched_at = now()
       returning id, (xmax = 0) as inserted`,
      [ctx.orgId, c.id, d.name, d.category, d.product ?? null, d.targetCustomer ?? null, d.pricing ?? null, d.pricingSourceUrl ?? null, d.positioning ?? null, d.distribution ?? null,
        JSON.stringify(d.strengths), JSON.stringify(d.weaknesses), JSON.stringify(d.complaints), d.sources, ctx.userId]))!;
    await audit(tx, ctx, { action: row.inserted ? "validation.competitor_recorded" : "validation.competitor_updated", entityType: "competitor_entry", entityId: row.id, summary: `${row.inserted ? "Recorded" : "Updated"} ${d.category.replace(/_/g, " ")} "${d.name}" for "${c.title}"`.slice(0, 1000) });
    return { id: row.id };
  });
}

// ---------------------------------------------------------------------------
// Experiments (prepared here; approval-gated in the database)
// ---------------------------------------------------------------------------
const experimentCreateSchema = z.object({
  type: enumOf(VALIDATION_EXPERIMENT_TYPES.map((t) => t.value) as ValidationExperimentType[]),
  title: optText(200), hypothesis: optText(2000), segment: optText(500),
  estCostMaxUsd: optMoney,
});

/** Prepares a validation experiment for a candidate from the builder. Cost defaults to $0. */
export async function createValidationExperiment(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "research.write");
  const d = parse(experimentCreateSchema, input);
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (c.validationStatus !== "under_validation") throw validationError("Experiments are prepared while the candidate is under validation.");
    const v = await computeValidation(tx, ctx.orgId, c);
    const a = c.assessment;
    const plan = buildExperiment(d.type, {
      title: c.title, segment: d.segment ?? c.intelligence?.targetCustomer ?? null, icp: v.programme?.icp ?? null, hypotheses: v.programme?.hypotheses ?? [],
      acvUsd: a?.sizing.acv.valueUsd ?? null, acvSource: a?.sizing.acv.source ?? null, priceLowUsdPerYear: a?.landscape.pricing.lowUsdPerYear ?? null, priceHighUsdPerYear: a?.landscape.pricing.highUsdPerYear ?? null,
    });
    const max = d.estCostMaxUsd ?? 0;
    const gates = new Set<ApprovalGate>(plan.gates);
    if (max > 0) gates.add("spending");
    const row = (await one<{ id: string }>(tx,
      `insert into public.validation_experiments (organization_id, candidate_id, experiment_type, title, hypothesis, target_audience, method, resources, est_cost_min_usd, est_cost_max_usd,
         duration_days, success_criteria, failure_criteria, expected_learning, next_decision, targets_criteria, needs_external_contact, needs_spending, needs_publishing, needs_commitment,
         needs_personal_data, objective, segment, sample_size, sample_rationale, evidence_requirements, risks, pricing, source, created_by)
       values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,0,$9,$10,$11,$12,$13,$14,'{}',$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::jsonb,$25::jsonb,$26::jsonb,'rule_based',$27) returning id`,
      [ctx.orgId, c.id, plan.type, (d.title ?? plan.title).slice(0, 200), (d.hypothesis ?? plan.hypothesis).slice(0, 2000), plan.segment.slice(0, 1000), JSON.stringify(plan.method), JSON.stringify(plan.resources),
        max, plan.durationDays, plan.successCriteria, plan.failureCriteria, plan.expectedLearning, plan.nextDecision,
        gates.has("external_communication"), gates.has("spending"), gates.has("publishing"), gates.has("commercial_commitment"), gates.has("personal_data"),
        plan.objective, plan.segment.slice(0, 500), plan.sampleSize, plan.sampleRationale, JSON.stringify(plan.evidenceRequirements), JSON.stringify(plan.risks), plan.pricing ? JSON.stringify(plan.pricing) : null, ctx.userId]))!;
    await audit(tx, ctx, { action: "experiment.planned", entityType: "validation_experiment", entityId: row.id, summary: `Prepared ${plan.type.replace(/_/g, " ")} for "${c.title}" ($${max}; needs approval: ${[...gates].join(", ") || "none"})`.slice(0, 1000), metadata: { candidateId: c.id, gates: [...gates] } });
    return row;
  });
}

const GATE_COLUMNS: [ApprovalGate, string][] = [["external_communication", "needsExternalContact"], ["publishing", "needsPublishing"], ["spending", "needsSpending"], ["commercial_commitment", "needsCommitment"], ["personal_data", "needsPersonalData"]];

/** Creates the approval request a candidate experiment needs and links it. Approval.request. */
export async function requestValidationExperimentApproval(ctx: AuthContext, experimentId: string): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, experimentId);
  return asUser(ctx, async (tx) => {
    const x = await one<{ candidateId: string | null; title: string; hypothesis: string; status: string; approvalId: string | null; max: number; method: string[]; type: string } & Record<string, boolean>>(tx,
      `select candidate_id as "candidateId", title, hypothesis, status, approval_id as "approvalId", est_cost_max_usd::float8 as max, method, experiment_type as type,
              needs_external_contact as "needsExternalContact", needs_spending as "needsSpending", needs_publishing as "needsPublishing", needs_commitment as "needsCommitment", needs_personal_data as "needsPersonalData"
         from public.validation_experiments where id = $1 and organization_id = $2`, [experimentId, ctx.orgId]);
    if (!x || !x.candidateId) throw notFound("Experiment");
    const gates = GATE_COLUMNS.filter(([, col]) => x[col]).map(([g]) => g);
    if (!gates.length) throw validationError("This experiment needs no approval.");
    if (x.status !== "planned") throw validationError("Only planned experiments can be submitted for approval.");
    if (x.approvalId && await one(tx, `select 1 from public.approvals where id = $1 and status in ('pending', 'changes_requested', 'approved')`, [x.approvalId])) throw validationError("This experiment already has an approval request.");
    const type = gates.includes("spending") ? "external_spending" : gates.includes("commercial_commitment") ? "contract_commitment" : gates.includes("publishing") ? "publishing"
      : gates.includes("external_communication") ? "external_communication" : "data_collection";
    const risk = gates.includes("spending") || gates.includes("commercial_commitment") ? "high" : gates.includes("personal_data") || gates.includes("publishing") ? "medium" : "low";
    const a = (await one<{ id: string }>(tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, estimated_financial_impact_usd, candidate_id, requested_by)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
      [ctx.orgId, type, `Run validation experiment: ${x.title}`.slice(0, 200),
        `Run the ${x.type.replace(/_/g, " ")} "${x.title}". It:\n- ${gates.map((g) => APPROVAL_GATE_LABELS[g]).join("\n- ")}${x.max ? `\n- Spends at most $${x.max.toFixed(2)}` : ""}\n\nMethod:\n- ${x.method.join("\n- ")}\n\nThe system does not perform any of this; a person does, after approval.`.slice(0, 10000),
        `Hypothesis: ${x.hypothesis}`.slice(0, 10000), risk, gates.includes("spending") ? x.max : null, x.candidateId, ctx.userId]))!;
    await tx.query(`insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',$3,$4)`,
      [ctx.orgId, a.id, "Requested for a validation experiment.", ctx.userId]);
    await tx.query(`update public.validation_experiments set approval_id = $3 where id = $1 and organization_id = $2`, [experimentId, ctx.orgId, a.id]);
    await audit(tx, ctx, { action: "approval.requested", entityType: "approval", entityId: a.id, summary: `Requested approval to run experiment "${x.title}"`.slice(0, 1000), metadata: { experimentId, gates } });
    return { approvalId: a.id };
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------
export interface WorkspaceRow { id: string; title: string; status: ValidationStatus; industry: string | null; interviews: number; accounts: number; experimentsRunning: number; experimentsCompleted: number; commercialTop: string | null; firstHand: number; updatedAt: string }

/** The validation dashboard: counts and the candidates in validation. */
export async function getValidationWorkspace(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const rows = await tx.query<WorkspaceRow>(
      `with latest as (select distinct on (candidate_id) candidate_id, to_status, created_at from public.validation_decisions where organization_id = $1 order by candidate_id, created_at desc, id desc)
       select c.id, c.title, l.to_status as status, c.industry, l.created_at::text as "updatedAt",
              (select count(*)::int from public.customer_interviews i where i.candidate_id = c.id) as interviews,
              (select count(distinct lower(i.account_label))::int from public.customer_interviews i where i.candidate_id = c.id) as accounts,
              (select count(*)::int from public.validation_experiments e where e.candidate_id = c.id and e.status = 'running') as "experimentsRunning",
              (select count(*)::int from public.validation_experiments e where e.candidate_id = c.id and e.status = 'completed') as "experimentsCompleted",
              (select k.kind from public.commercial_evidence k where k.candidate_id = c.id order by array_position(array['survey_interest','interview_interest','stated_wtp','letter_of_intent','signed_agreement','deposit','revenue'], k.kind) desc limit 1) as "commercialTop",
              ((select count(*) from public.customer_interviews i where i.candidate_id = c.id) + (select count(*) from public.commercial_evidence k where k.candidate_id = c.id)
                + (select count(*) from public.validation_experiments e where e.candidate_id = c.id and e.status = 'completed'))::int as "firstHand"
         from latest l join public.research_candidates c on c.id = l.candidate_id
        where c.organization_id = $1 order by l.created_at desc limit 200`, [ctx.orgId]);
    const count = (s: ValidationStatus) => rows.filter((r) => r.status === s).length;
    const runs = await tx.query<{ id: string; outcome: string; status: string; createdAt: Date; title: string | null; compared: number }>(
      `select r.id, r.outcome, r.status, r.created_at as "createdAt", c.title, cardinality(r.candidate_ids) as compared
         from public.selection_runs r left join public.research_candidates c on c.id = r.recommended_candidate_id where r.organization_id = $1 order by r.created_at desc limit 10`, [ctx.orgId]);
    return {
      counts: {
        underValidation: count("under_validation"), awaitingEvidence: rows.filter((r) => r.status === "under_validation" && r.firstHand === 0).length,
        interviews: rows.reduce((t, r) => t + r.interviews, 0), experimentsRunning: rows.reduce((t, r) => t + r.experimentsRunning, 0),
        experimentsCompleted: rows.reduce((t, r) => t + r.experimentsCompleted, 0), readyForSelection: count("ready_for_selection"), rejected: count("rejected"),
        paused: count("paused"), selectedForPilot: count("selected_for_pilot"),
      },
      rows, runs,
    };
  });
}

/** Everything about one candidate's validation. Contact details are never included. */
export async function getCandidateValidation(ctx: AuthContext, candidateId: string) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    const v = await computeValidation(tx, ctx.orgId, c);
    const decisions = await tx.query<{ id: string; decision: string; fromStatus: string | null; toStatus: string; reason: string; createdAt: Date; by: string | null; selectionRunId: string | null }>(
      `select d.id, d.decision, d.from_status as "fromStatus", d.to_status as "toStatus", d.reason, d.created_at as "createdAt", coalesce(u.full_name, u.email) as by, d.selection_run_id as "selectionRunId"
         from public.validation_decisions d left join public.users u on u.id = d.decided_by where d.candidate_id = $1 and d.organization_id = $2 order by d.created_at desc`, [c.id, ctx.orgId]);
    const contacts = can(ctx.role, "approval.decide") ? new Set((await tx.query<{ id: string }>(`select interview_id as id from public.interview_contacts where organization_id = $1`, [ctx.orgId])).map((r) => r.id)) : null;
    const confirmed = new Set(v.interviews.filter((i) => i.problemConfirmed === "confirmed" || i.problemConfirmed === "partially").map((i) => i.accountLabel.toLowerCase())).size;
    const next = recommendedSequence({ interviews: v.interviews.length, problemConfirmedAccounts: confirmed, hasStatedWtp: v.commercial.some((k) => ["stated_wtp", ...COMMITMENT_KINDS].includes(k.kind)), hasLoi: v.commercial.some((k) => COMMITMENT_KINDS.includes(k.kind)) });
    return {
      candidate: { id: c.id, title: c.title, status: c.status, validationStatus: c.validationStatus, industry: c.intelligence?.industryLabel ?? null, problem: c.intelligence?.problemStatement ?? null, assessed: Boolean(c.assessment), assessmentVersion: c.assessmentVersion },
      ...v, subject: undefined, decisions, interviewsWithContact: contacts ? v.interviews.filter((i) => contacts.has(i.id)).map((i) => i.id) : null, nextExperiments: next,
    };
  });
}

// ---------------------------------------------------------------------------
// Selection: comparison, shortlist and pilot recommendation
// ---------------------------------------------------------------------------
/** Compares the candidates in validation (or the given ones) and stores the result as a proposal. Analyst+. */
export async function runSelection(ctx: AuthContext, input: unknown): Promise<{ id: string; selection: Selection }> {
  authorize(ctx, "research.write");
  const d = parse(z.object({ candidateIds: z.array(uuid).max(50).optional() }), input ?? {});
  return asUser(ctx, async (tx) => {
    const ids = d.candidateIds?.length ? d.candidateIds : (await tx.query<{ id: string }>(
      `select distinct on (candidate_id) candidate_id as id, to_status from public.validation_decisions where organization_id = $1 order by candidate_id, created_at desc, id desc`, [ctx.orgId]))
      .filter((r) => ["under_validation", "ready_for_selection"].includes((r as unknown as { to_status: string }).to_status)).map((r) => r.id);
    const subjects = [];
    let versions: Record<string, number> = {};
    for (const id of ids) {
      const c = await candidate(tx, ctx, id);
      if (!c.validationStatus) throw validationError(`"${c.title}" is not in validation.`);
      const v = await computeValidation(tx, ctx.orgId, c);
      versions = v.weights.versions;
      const profile = (c.profile ?? c.assessment?.profile ?? "b2b_saas") as ProfileKey;
      subjects.push({ ...v.subject, weights: v.weights.weights[profile] });
    }
    const sel = selectVenture(subjects, new Date().toISOString());
    await tx.query(`update public.selection_runs set status = 'superseded' where organization_id = $1 and status = 'proposed'`, [ctx.orgId]);
    const row = (await one<{ id: string }>(tx,
      `insert into public.selection_runs (organization_id, version, candidate_ids, outcome, recommended_candidate_id, result, weights_versions, created_by) values ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8) returning id`,
      [ctx.orgId, sel.version, ids, sel.outcome, sel.recommendation?.candidateId ?? null, JSON.stringify(sel), JSON.stringify(versions), ctx.userId]))!;
    await audit(tx, ctx, { action: "selection.run", entityType: "selection_run", entityId: row.id, summary: `Compared ${ids.length} candidate(s): ${sel.outcome === "pilot_recommended" ? `pilot recommended — "${sel.recommendation!.title}"` : "no candidate ready for a pilot"}`.slice(0, 1000) });
    return { id: row.id, selection: sel };
  });
}

export async function getSelectionRun(ctx: AuthContext, id?: string | null) {
  authorize(ctx, "workspace.read");
  if (id) parse(uuid, id);
  return asUser(ctx, (tx) => one<{ id: string; outcome: string; status: string; result: Selection; createdAt: Date; decidedAt: Date | null; decisionComment: string | null; createdBy: string | null; decidedBy: string | null }>(tx,
    `select r.id, r.outcome, r.status, r.result, r.created_at as "createdAt", r.decided_at as "decidedAt", r.decision_comment as "decisionComment",
            coalesce(u.full_name, u.email) as "createdBy", coalesce(d.full_name, d.email) as "decidedBy"
       from public.selection_runs r left join public.users u on u.id = r.created_by left join public.users d on d.id = r.decided_by
      where r.organization_id = $1 and ($2::uuid is null or r.id = $2) order by r.created_at desc limit 1`, [ctx.orgId, id ?? null]));
}

/** Admin: accept (select the recommended candidate for a pilot) or decline a selection run. Promotion to a venture stays approval-gated. */
export async function decideSelection(ctx: AuthContext, runId: string, input: unknown): Promise<void> {
  authorize(ctx, "approval.decide");
  parse(uuid, runId);
  const d = parse(z.object({ decision: z.enum(["accept", "decline"]), comment: reasonSchema }), input);
  return asUser(ctx, async (tx) => {
    const r = await one<{ status: string; outcome: string; candidateId: string | null }>(tx, `select status, outcome, recommended_candidate_id as "candidateId" from public.selection_runs where id = $1 and organization_id = $2`, [runId, ctx.orgId]);
    if (!r) throw notFound("Selection run");
    if (r.status !== "proposed") throw validationError("This selection run has already been decided or superseded.");
    if (d.decision === "accept" && r.outcome !== "pilot_recommended") throw validationError("Nothing to accept: this run recommends no pilot.");
    await tx.query(`update public.selection_runs set status = $3, decided_by = $4, decided_at = now(), decision_comment = $5 where id = $1 and organization_id = $2`,
      [runId, ctx.orgId, d.decision === "accept" ? "accepted" : "declined", ctx.userId, d.comment]);
    await audit(tx, ctx, { action: `selection.${d.decision === "accept" ? "accepted" : "declined"}`, entityType: "selection_run", entityId: runId, summary: `${d.decision === "accept" ? "Accepted" : "Declined"} the selection run: ${d.comment}`.slice(0, 1000) });
    if (d.decision === "accept" && r.candidateId) {
      const c = await candidate(tx, ctx, r.candidateId);
      await decide(tx, ctx, c, "select_for_pilot", "selected_for_pilot", d.comment, { selectionRunId: runId });
    }
  });
}

/** Admin: return a selected candidate to the pool. */
export async function declinePilot(ctx: AuthContext, candidateId: string, input: unknown): Promise<void> {
  authorize(ctx, "approval.decide");
  const { reason } = parse(z.object({ reason: reasonSchema }), input);
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (c.validationStatus !== "selected_for_pilot") throw validationError("This candidate is not selected for a pilot.");
    await decide(tx, ctx, c, "decline_pilot", "ready_for_selection", reason);
  });
}

/** The organisation's decision history (validation decisions and selection runs). */
export async function getDecisionHistory(ctx: AuthContext) {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => ({
    decisions: await tx.query<{ id: string; candidateId: string; title: string; decision: string; fromStatus: string | null; toStatus: string; reason: string; createdAt: Date; by: string | null }>(
      `select d.id, d.candidate_id as "candidateId", c.title, d.decision, d.from_status as "fromStatus", d.to_status as "toStatus", d.reason, d.created_at as "createdAt", coalesce(u.full_name, u.email) as by
         from public.validation_decisions d join public.research_candidates c on c.id = d.candidate_id left join public.users u on u.id = d.decided_by
        where d.organization_id = $1 order by d.created_at desc limit 200`, [ctx.orgId]),
    runs: await tx.query<{ id: string; outcome: string; status: string; createdAt: Date; decidedAt: Date | null; comment: string | null; title: string | null; compared: number }>(
      `select r.id, r.outcome, r.status, r.created_at as "createdAt", r.decided_at as "decidedAt", r.decision_comment as comment, c.title, cardinality(r.candidate_ids) as compared
         from public.selection_runs r left join public.research_candidates c on c.id = r.recommended_candidate_id where r.organization_id = $1 order by r.created_at desc limit 50`, [ctx.orgId]),
    weights: await tx.query<{ id: string; profile: string; version: number; status: string; createdAt: Date; note: string | null; outcomesCount: number }>(
      `select id, profile, version, status, created_at as "createdAt", note, outcomes_count as "outcomesCount" from public.selection_weights where organization_id = $1 order by created_at desc limit 50`, [ctx.orgId]),
  }));
}

// ---------------------------------------------------------------------------
// Learning: validation outcomes and versioned weights
// ---------------------------------------------------------------------------
/** Admin: records what validation showed. Keeps the selection scores as they stood (for learning). */
export async function recordValidationOutcome(ctx: AuthContext, candidateId: string, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "approval.decide");
  const d = parse(z.object({ outcome: enumOf(VALIDATION_OUTCOMES), reason: reasonSchema }), input);
  return asUser(ctx, async (tx) => {
    const c = await candidate(tx, ctx, candidateId);
    if (!c.validationStatus) throw validationError("Start validation first.");
    const v = await computeValidation(tx, ctx.orgId, c);
    const snapshot = {
      outcome: d.outcome, tier: c.assessment?.priority.tier ?? "insufficient_information", profile: v.score.profile,
      dimensions: Object.fromEntries((c.assessment?.commercial.dimensions ?? []).map((x) => [x.key, x.score])), connectors: [], demandPoints: c.assessment?.demand.score.points ?? 0, duplicateMerged: false, reason: d.reason,
      selection: Object.fromEntries(v.score.criteria.map((x) => [x.key, x.score])), readiness: v.score.readiness,
    };
    const row = (await one<{ id: string }>(tx,
      `insert into public.candidate_outcomes (organization_id, candidate_id, outcome, source, reason, snapshot, assessment_id, recorded_by) values ($1,$2,$3,'validation',$4,$5::jsonb,$6,$7) returning id`,
      [ctx.orgId, c.id, d.outcome, d.reason, JSON.stringify(snapshot), c.assessmentId, ctx.userId]))!;
    await audit(tx, ctx, { action: "validation.outcome_recorded", entityType: "research_candidate", entityId: c.id, summary: `Validation outcome for "${c.title}": ${d.outcome.replace(/_/g, " ")}`.slice(0, 1000) });
    return row;
  });
}

async function currentWeights(tx: Queryable, orgId: string, profile: ProfileKey) {
  const r = await one<{ weights: Record<SelectionCriterion, number>; version: number }>(tx, `select weights, version from public.selection_weights where organization_id = $1 and profile = $2 and status = 'applied'`, [orgId, profile]);
  return { weights: { ...SELECTION_WEIGHTS[profile], ...(r?.weights ?? {}) }, version: r?.version ?? 0 };
}

/** Admin: proposes a weight version for one profile from recorded validation outcomes (backtested; not applied). */
export async function proposeSelectionWeights(ctx: AuthContext, input: unknown) {
  authorize(ctx, "settings.manage");
  const { profile } = parse(z.object({ profile: enumOf(PROFILE_KEYS) }), input);
  return asUser(ctx, async (tx) => {
    const xs = (await tx.query<{ outcome: ValidationOutcome; createdAt: string; snapshot: { selection?: Partial<Record<SelectionCriterion, number | null>>; profile?: string } }>(
      `select outcome, created_at::text as "createdAt", snapshot from public.candidate_outcomes where organization_id = $1 and source = 'validation' order by created_at`, [ctx.orgId]))
      .filter((r) => r.snapshot.selection && (!r.snapshot.profile || r.snapshot.profile === profile))
      .map((r): ValidationSnapshot => ({ outcome: r.outcome, recordedAt: r.createdAt, scores: r.snapshot.selection! }));
    const cur = await currentWeights(tx, ctx.orgId, profile);
    const p = proposeSelectionCalibration(xs, cur.weights);
    if (!p.proposedWeights) return { stored: false as const, proposal: p };
    const v = (await one<{ v: number }>(tx, `select coalesce(max(version), 0)::int + 1 as v from public.selection_weights where organization_id = $1 and profile = $2`, [ctx.orgId, profile]))!.v;
    const row = (await one<{ id: string }>(tx,
      `insert into public.selection_weights (organization_id, profile, version, weights, proposal, outcomes_count, proposed_by) values ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7) returning id`,
      [ctx.orgId, profile, v, JSON.stringify(p.proposedWeights), JSON.stringify(p), xs.length, ctx.userId]))!;
    await audit(tx, ctx, { action: "selection.weights_proposed", entityType: "selection_weights", entityId: row.id, summary: `Proposed ${profile} selection weights v${v}: ${p.reason}`.slice(0, 1000) });
    return { stored: true as const, id: row.id, version: v, proposal: p };
  });
}

/** Admin: applies or rejects a proposed weight version. Applying supersedes the current one. */
export async function decideSelectionWeights(ctx: AuthContext, id: string, input: unknown): Promise<void> {
  authorize(ctx, "settings.manage");
  parse(uuid, id);
  const d = parse(z.object({ decision: z.enum(["apply", "reject"]), note: optText(2000) }), input);
  return asUser(ctx, async (tx) => {
    const w = await one<{ status: string; profile: string; version: number }>(tx, `select status, profile, version from public.selection_weights where id = $1 and organization_id = $2`, [id, ctx.orgId]);
    if (!w) throw notFound("Weight proposal");
    if (w.status !== "proposed") throw validationError("Only a proposal can be decided.");
    if (d.decision === "apply") await tx.query(`update public.selection_weights set status = 'superseded' where organization_id = $1 and profile = $2 and status = 'applied'`, [ctx.orgId, w.profile]);
    await tx.query(`update public.selection_weights set status = $3, decided_by = $4, decided_at = now(), note = coalesce($5, note) where id = $1 and organization_id = $2`,
      [id, ctx.orgId, d.decision === "apply" ? "applied" : "rejected", ctx.userId, d.note ?? null]);
    await audit(tx, ctx, { action: `selection.weights_${d.decision === "apply" ? "applied" : "rejected"}`, entityType: "selection_weights", entityId: id, summary: `${d.decision === "apply" ? "Applied" : "Rejected"} ${w.profile} selection weights v${w.version}` });
  });
}

export const isValidationProfile = (k: unknown): k is ProfileKey => isProfileKey(k);
export { SELECTION_KEYS };

// ---------------------------------------------------------------------------
// Agents: the Opportunity analyst in validation mode (seven specialists)
// ---------------------------------------------------------------------------
/** Queues the analyst's validation review: read and draft tools only; deterministic unless the person asks for model reasoning (gateway + preflight; $0 budget refuses paid calls). */
export async function requestValidationReview(ctx: AuthContext, candidateId: string, input: unknown = {}): Promise<{ missionId: string; created: boolean }> {
  authorize(ctx, "agent.run");
  const { reasoningMode } = parse(z.object({ reasoningMode: z.enum(["deterministic", "model"]).optional().or(z.literal("")).transform((v) => v || "deterministic") }), input ?? {});
  const c = await asUser(ctx, (tx) => candidate(tx, ctx, candidateId));
  if (!c.validationStatus) throw validationError("Start validation first.");
  const { startMission } = await import("./agent-missions");
  return startMission(ctx, { agentKey: "opportunity_analyst", objective: `${VALIDATION_OBJECTIVE_PREFIX} "${c.title}": evidence, customers, willingness to pay, competition, experiments, commercial case and selection`.slice(0, 2000), subject: `candidate:${c.id}`, reasoningMode });
}
