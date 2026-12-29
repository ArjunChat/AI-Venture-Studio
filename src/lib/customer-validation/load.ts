/**
 * Stage E — loads everything the validation engines read for one candidate.
 * Shared by the services (under the user's RLS) and the agent tools (worker).
 * Contact details (interview_contacts) are never read here.
 */
import type { Queryable } from "@/lib/services/base";
import type { Assessment } from "@/lib/market/assessment";
import type { CandidateIntelligence } from "@/lib/discovery/candidates";
import { buildEvidenceReview, type PublicEvidenceInput } from "./evidence-register";
import { buildProgramme, type ValidationProgramme } from "./programme";
import { evaluateWtp } from "./wtp";
import { buildCompetitiveValidation } from "./competitive";
import { scoreSubject, SELECTION_WEIGHTS, type SelectionCriterion, type SubjectInput } from "./selection";
import type { CommercialRecord, CompetitorEntry, ExperimentRecord, InterviewRecord } from "./types";
import type { ProfileKey } from "@/lib/market/profiles";

export type ValidationStatus = "under_validation" | "paused" | "ready_for_selection" | "rejected" | "selected_for_pilot";

export interface CandidateCore {
  id: string; title: string; status: string; intelligence: CandidateIntelligence | null; signalId: string | null; profile: string | null;
  assessment: Assessment | null; assessmentId: string | null; assessmentVersion: number | null; validationStatus: ValidationStatus | null;
}

export async function loadCore(tx: Queryable, orgId: string, id: string): Promise<CandidateCore | null> {
  return (await tx.query<CandidateCore>(
    `select c.id, c.title, c.status, c.intelligence, c.discovery_signal_id as "signalId", c.assumptions ->> 'profile' as profile,
            a.assessment, a.id as "assessmentId", a.version as "assessmentVersion",
            (select d.to_status from public.validation_decisions d where d.candidate_id = c.id order by d.created_at desc, d.id desc limit 1) as "validationStatus"
       from public.research_candidates c left join public.opportunity_assessments a on a.id = c.latest_assessment_id
      where c.id = $1 and c.organization_id = $2`, [id, orgId]))[0] ?? null;
}

export async function loadInterviews(tx: Queryable, orgId: string, id: string): Promise<InterviewRecord[]> {
  // A correction replaces the row it corrects.
  return tx.query<InterviewRecord>(
    `select i.id, i.interview_date::text as "interviewDate", i.segment, i.interviewee_role as "intervieweeRole", i.account_label as "accountLabel", i.company_size as "companySize",
            i.problem_confirmed as "problemConfirmed", i.frequency, i.current_solution as "currentSolution", i.existing_spend_usd_per_year::float8 as "existingSpendUsdPerYear",
            i.problem_cost_usd_per_year::float8 as "problemCostUsdPerYear", i.urgency, i.budget, i.authority, i.objections, i.statements, i.follow_up as "followUp", i.attachments,
            i.created_at::text as "createdAt"
       from public.customer_interviews i
      where i.organization_id = $1 and i.candidate_id = $2 and not exists (select 1 from public.customer_interviews x where x.corrects_id = i.id)
      order by i.interview_date desc, i.created_at desc limit 500`, [orgId, id]);
}

export async function loadCommercial(tx: Queryable, orgId: string, id: string): Promise<CommercialRecord[]> {
  return tx.query<CommercialRecord>(
    `select id, kind, account_label as "accountLabel", segment, amount_usd::float8 as "amountUsd", period, description, reference, verified, interview_id as "interviewId", created_at::text as "createdAt"
       from public.commercial_evidence where organization_id = $1 and candidate_id = $2 order by created_at desc limit 500`, [orgId, id]);
}

export async function loadCompetitorEntries(tx: Queryable, orgId: string, id: string): Promise<CompetitorEntry[]> {
  return tx.query<CompetitorEntry>(
    `select id, name, category, product, target_customer as "targetCustomer", pricing, pricing_source_url as "pricingSourceUrl", positioning, distribution,
            strengths, weaknesses, complaints, sources, researched_at::text as "researchedAt"
       from public.competitor_entries where organization_id = $1 and candidate_id = $2 order by name limit 100`, [orgId, id]);
}

export async function loadExperiments(tx: Queryable, orgId: string, id: string): Promise<(ExperimentRecord & Record<string, unknown>)[]> {
  return tx.query(
    `select id, experiment_type as type, title, hypothesis, status, outcome, results, completed_at::text as "completedAt", objective, segment, sample_size as "sampleSize",
            sample_rationale as "sampleRationale", success_criteria as "successCriteria", failure_criteria as "failureCriteria", evidence_requirements as "evidenceRequirements",
            risks, pricing, conclusion, method, resources, est_cost_max_usd::float8 as "estCostMaxUsd", duration_days as "durationDays", approval_id as "approvalId",
            needs_external_contact as "needsExternalContact", needs_spending as "needsSpending", needs_publishing as "needsPublishing", needs_commitment as "needsCommitment",
            needs_personal_data as "needsPersonalData", (select a.status from public.approvals a where a.id = e.approval_id) as "approvalStatus", created_at::text as "createdAt"
       from public.validation_experiments e where organization_id = $1 and candidate_id = $2 order by created_at desc limit 100`, [orgId, id]);
}

export async function loadPublicEvidence(tx: Queryable, orgId: string, c: CandidateCore): Promise<PublicEvidenceInput[]> {
  const intel = c.intelligence;
  if (!intel) return [];
  const signal = c.signalId ? (await tx.query<{ ids: string[] }>(`select item_ids as ids from public.discovery_signals where id = $1 and organization_id = $2`, [c.signalId, orgId]))[0]?.ids ?? [] : [];
  const ids = [...new Set([...intel.supportingEvidence.map((e) => e.itemId), ...signal])].slice(0, 300);
  const rows = await tx.query<{ id: string; connectorId: string; url: string; title: string; text: string; origin: string; publishedAt: string | null; retrievedAt: string; contentHash: string; flags: string[] }>(
    `select id, connector_id as "connectorId", url, title, text, origin, published_at::text as "publishedAt", last_seen_at::text as "retrievedAt", content_hash as "contentHash", flags
       from public.discovery_items where organization_id = $1 and id = any($2::uuid[])`, [orgId, ids]);
  const quote = new Map(intel.supportingEvidence.map((e) => [e.itemId, e]));
  return rows.filter((r) => !r.flags.includes("possible_prompt_injection")).map((r) => ({
    id: r.id, connectorId: r.connectorId, url: r.url, title: r.title, quote: quote.get(r.id)?.quote ?? r.text.slice(0, 400), origin: r.origin,
    publishedAt: r.publishedAt, retrievedAt: r.retrievedAt, contentHash: r.contentHash, verified: false, signals: (quote.get(r.id)?.signals ?? []) as string[],
  }));
}

export async function loadWeights(tx: Queryable, orgId: string): Promise<{ weights: Partial<Record<ProfileKey, Record<SelectionCriterion, number>>>; versions: Record<string, number> }> {
  const rows = await tx.query<{ profile: ProfileKey; weights: Record<SelectionCriterion, number>; version: number }>(
    `select profile, weights, version from public.selection_weights where organization_id = $1 and status = 'applied'`, [orgId]);
  return { weights: Object.fromEntries(rows.map((r) => [r.profile, { ...SELECTION_WEIGHTS[r.profile], ...r.weights }])), versions: Object.fromEntries(rows.map((r) => [r.profile, r.version])) };
}

export async function latestProgramme(tx: Queryable, orgId: string, id: string): Promise<{ id: string; version: number; programme: ValidationProgramme; createdAt: string } | null> {
  return (await tx.query<{ id: string; version: number; programme: ValidationProgramme; createdAt: string }>(
    `select id, version, programme, created_at::text as "createdAt" from public.validation_programmes where organization_id = $1 and candidate_id = $2 order by version desc limit 1`, [orgId, id]))[0] ?? null;
}

/** Everything computed for one candidate. Deterministic; reads only. */
export async function computeValidation(tx: Queryable, orgId: string, c: CandidateCore, now = new Date().toISOString()) {
  const [interviews, commercial, entries, experiments, pub, w, prog] = await Promise.all([
    loadInterviews(tx, orgId, c.id), loadCommercial(tx, orgId, c.id), loadCompetitorEntries(tx, orgId, c.id), loadExperiments(tx, orgId, c.id),
    loadPublicEvidence(tx, orgId, c), loadWeights(tx, orgId), latestProgramme(tx, orgId, c.id),
  ]);
  const a = c.assessment;
  const programme = prog?.programme ?? (c.intelligence ? buildProgramme(c.intelligence, a, now) : null);
  const review = buildEvidenceReview({
    now, problemStatement: c.intelligence?.problemStatement ?? c.title, targetCustomer: c.intelligence?.targetCustomer ?? null, keyAssumptions: c.intelligence?.keyAssumptions ?? [],
    hypotheses: [], assessment: a, publicEvidence: pub, competitorEntries: entries, interviews, commercial, experiments,
  });
  const wtp = evaluateWtp(interviews, commercial, a);
  const competition = buildCompetitiveValidation(a, entries, c.intelligence?.alternatives ?? []);
  const subject: SubjectInput = { candidateId: c.id, title: c.title, status: c.status, profile: c.profile, assessment: a, review, wtp, competition, interviews, experiments };
  const profile = (c.profile ?? a?.profile ?? "b2b_saas") as ProfileKey;
  const score = scoreSubject({ ...subject, weights: w.weights[profile] });
  return { interviews, commercial, entries, experiments, programme, programmeMeta: prog ? { id: prog.id, version: prog.version, createdAt: prog.createdAt } : null, review, wtp, competition, score, subject, weights: w };
}
