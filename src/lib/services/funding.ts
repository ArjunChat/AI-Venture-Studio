/**
 * Funding Intelligence: applicant legal entities, funding programs (as stated
 * by their official sources) and per-venture/applicant eligibility
 * assessments.
 *
 * Rules (also enforced by the database, migration 20261213000300):
 *  - A program is only "verified" when a person checked its official https
 *    source; that person and time are recorded.
 *  - "Verified eligible" needs a verified program source, the ACTUAL
 *    applicant entity with verified details, and a written basis. Nothing is
 *    inferred from a future or planned corporate structure.
 *  - VentureOS never submits applications. "Submitted externally" records a
 *    human's submission and requires an approved funding_application approval.
 */
import type { AuthContext } from "@/lib/auth/types";
import { notFound, validationError } from "@/lib/errors";
import { ELIGIBILITY_STATUSES, FUNDING_APPLICATION_STATUSES, optionLabel } from "@/lib/domain/constants";
import { fundingAssessmentSchema, fundingProgramSchema, legalEntitySchema, uuid } from "@/lib/validation/schemas";
import { asUser, audit, authorize, diff, one, parse, type Queryable } from "./base";

// ---------------------------------------------------------------------------
// Legal entities
// ---------------------------------------------------------------------------
export interface LegalEntity {
  id: string;
  name: string;
  entityType: string;
  status: string;
  jurisdictionCountry: string | null;
  jurisdictionRegion: string | null;
  principalLocation: string | null;
  formationDate: string | null;
  isForProfit: boolean | null;
  usOwnershipPct: number | null;
  employeeCount: number | null;
  ownershipNotes: string | null;
  controlNotes: string | null;
  notes: string | null;
  detailsVerifiedAt: Date | null;
  detailsVerifiedByName: string | null;
  verificationBasis: string | null;
  ventureCount: number;
  updatedAt: Date;
}

const ENTITY_COLUMNS = `
  e.id, e.name, e.entity_type as "entityType", e.status, e.jurisdiction_country as "jurisdictionCountry",
  e.jurisdiction_region as "jurisdictionRegion", e.principal_location as "principalLocation",
  to_char(e.formation_date, 'YYYY-MM-DD') as "formationDate", e.is_for_profit as "isForProfit",
  e.us_ownership_pct::float8 as "usOwnershipPct", e.employee_count as "employeeCount",
  e.ownership_notes as "ownershipNotes", e.control_notes as "controlNotes", e.notes,
  e.details_verified_at as "detailsVerifiedAt", coalesce(u.full_name, u.email) as "detailsVerifiedByName",
  e.verification_basis as "verificationBasis",
  (select count(*)::int from public.ventures v where v.legal_entity_id = e.id) as "ventureCount", e.updated_at as "updatedAt"`;
const ENTITY_FROM = `from public.legal_entities e left join public.users u on u.id = e.details_verified_by`;

export async function listLegalEntities(ctx: AuthContext): Promise<LegalEntity[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) => tx.query<LegalEntity>(`select ${ENTITY_COLUMNS} ${ENTITY_FROM} where e.organization_id = $1 order by e.name`, [ctx.orgId]));
}

const ENTITY_FIELDS = [
  "name", "entityType", "status", "jurisdictionCountry", "jurisdictionRegion", "principalLocation", "formationDate",
  "isForProfit", "usOwnershipPct", "employeeCount", "ownershipNotes", "controlNotes", "notes",
] as const;

/**
 * Create or update an applicant entity. Records facts only — it never forms,
 * registers or represents an entity. Editing any material detail of a
 * verified entity clears its verification.
 */
export async function saveLegalEntity(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "entity.manage");
  if (id) parse(uuid, id);
  const d = parse(legalEntitySchema, input);
  if (d.markVerified && !d.verificationBasis) {
    throw validationError("Record how the details were verified.", { verificationBasis: ["Required to mark details verified"] });
  }
  return asUser(ctx, async (tx) => {
    const before = id ? await one<LegalEntity>(tx, `select ${ENTITY_COLUMNS} ${ENTITY_FROM} where e.id = $1 and e.organization_id = $2`, [id, ctx.orgId]) : null;
    if (id && !before) throw notFound("Legal entity");
    const changes = before ? diff(before as unknown as Record<string, unknown>, d as unknown as Record<string, unknown>, [...ENTITY_FIELDS]) : {};
    const keepVerification = !!before?.detailsVerifiedAt && Object.keys(changes).length === 0;
    const verify = d.markVerified;
    const vals = [
      d.name, d.entityType, d.status, d.jurisdictionCountry, d.jurisdictionRegion, d.principalLocation, d.formationDate,
      d.isForProfit, d.usOwnershipPct, d.employeeCount, d.ownershipNotes, d.controlNotes, d.notes,
    ];
    let entityId = id;
    if (before) {
      await tx.query(
        `update public.legal_entities set name=$3, entity_type=$4, status=$5, jurisdiction_country=$6, jurisdiction_region=$7,
            principal_location=$8, formation_date=$9::date, is_for_profit=$10, us_ownership_pct=$11, employee_count=$12,
            ownership_notes=$13, control_notes=$14, notes=$15,
            details_verified_by = case when $16 then $18::uuid when $17 then details_verified_by else null end,
            details_verified_at = case when $16 then now() when $17 then details_verified_at else null end,
            verification_basis = case when $16 then $19 when $17 then verification_basis else null end
          where id = $1 and organization_id = $2`,
        [id, ctx.orgId, ...vals, verify, keepVerification, ctx.userId, d.verificationBasis],
      );
    } else {
      const row = await one<{ id: string }>(
        tx,
        `insert into public.legal_entities (organization_id, name, entity_type, status, jurisdiction_country, jurisdiction_region,
            principal_location, formation_date, is_for_profit, us_ownership_pct, employee_count, ownership_notes, control_notes, notes,
            details_verified_by, details_verified_at, verification_basis, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,$12,$13,$14,
            case when $15 then $16::uuid end, case when $15 then now() end, case when $15 then $17 end, $16)
         returning id`,
        [ctx.orgId, ...vals, verify, ctx.userId, d.verificationBasis],
      );
      entityId = row!.id;
    }
    if (before?.detailsVerifiedAt && !keepVerification && !verify) await downgradeVerifiedAssessments(tx, ctx, "legal_entity_id", entityId!, "the applicant entity's details changed and are no longer verified");
    await audit(tx, ctx, {
      action: before ? "entity.updated" : "entity.created", entityType: "legal_entity", entityId,
      summary: `${before ? "Updated" : "Recorded"} applicant entity "${d.name}"${verify ? " (details verified)" : before?.detailsVerifiedAt && !keepVerification ? " (verification cleared)" : ""}`,
      changes: before ? changes : null,
      metadata: verify ? { verificationBasis: d.verificationBasis } : {},
    });
    return { id: entityId! };
  });
}

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------
export interface FundingProgram {
  id: string;
  name: string;
  sponsor: string | null;
  programType: string;
  officialUrl: string | null;
  benefitDescription: string | null;
  amountMinUsd: number | null;
  amountMaxUsd: number | null;
  takesEquity: boolean;
  deadline: string | null;
  deadlineNote: string | null;
  eligibilityRules: string | null;
  entityRequirements: string | null;
  ownershipRequirements: string | null;
  geographicRestrictions: string | null;
  permittedUseOfFunds: string | null;
  matchingRequirements: string | null;
  reportingRequirements: string | null;
  sourceStatus: "unverified" | "verified" | "outdated";
  sourceVerifiedAt: Date | null;
  sourceVerifiedByName: string | null;
  sourceNote: string | null;
  notes: string | null;
  assessmentCount: number;
  updatedAt: Date;
}

const PROGRAM_COLUMNS = `
  p.id, p.name, p.sponsor, p.program_type as "programType", p.official_url as "officialUrl",
  p.benefit_description as "benefitDescription", p.amount_min_usd::float8 as "amountMinUsd", p.amount_max_usd::float8 as "amountMaxUsd",
  p.takes_equity as "takesEquity", to_char(p.deadline, 'YYYY-MM-DD') as deadline, p.deadline_note as "deadlineNote",
  p.eligibility_rules as "eligibilityRules", p.entity_requirements as "entityRequirements",
  p.ownership_requirements as "ownershipRequirements", p.geographic_restrictions as "geographicRestrictions",
  p.permitted_use_of_funds as "permittedUseOfFunds", p.matching_requirements as "matchingRequirements",
  p.reporting_requirements as "reportingRequirements", p.source_status as "sourceStatus",
  p.source_verified_at as "sourceVerifiedAt", coalesce(u.full_name, u.email) as "sourceVerifiedByName",
  p.source_note as "sourceNote", p.notes,
  (select count(*)::int from public.funding_assessments a where a.program_id = p.id) as "assessmentCount", p.updated_at as "updatedAt"`;
const PROGRAM_FROM = `from public.funding_programs p left join public.users u on u.id = p.source_verified_by`;

export async function listFundingPrograms(ctx: AuthContext): Promise<FundingProgram[]> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, (tx) =>
    tx.query<FundingProgram>(
      `select ${PROGRAM_COLUMNS} ${PROGRAM_FROM} where p.organization_id = $1
        order by (p.deadline is null), p.deadline, p.name`,
      [ctx.orgId],
    ),
  );
}

async function fetchProgram(tx: Queryable, ctx: AuthContext, id: string) {
  return one<FundingProgram>(tx, `select ${PROGRAM_COLUMNS} ${PROGRAM_FROM} where p.id = $1 and p.organization_id = $2`, [id, ctx.orgId]);
}

const PROGRAM_FIELDS = [
  "name", "sponsor", "programType", "officialUrl", "benefitDescription", "amountMinUsd", "amountMaxUsd", "takesEquity", "deadline",
  "deadlineNote", "eligibilityRules", "entityRequirements", "ownershipRequirements", "geographicRestrictions",
  "permittedUseOfFunds", "matchingRequirements", "reportingRequirements", "sourceStatus", "sourceNote", "notes",
] as const;

/**
 * Create or update a program. Choosing "verified" stamps the signed-in user
 * and the current time (re-verification refreshes them). Editing program
 * terms of a verified program without re-verifying marks it "outdated".
 */
export async function saveFundingProgram(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "funding.write");
  if (id) parse(uuid, id);
  const d = parse(fundingProgramSchema, input);
  return asUser(ctx, async (tx) => {
    const before = id ? await fetchProgram(tx, ctx, id) : null;
    if (id && !before) throw notFound("Funding program");
    const termChanges = before ? diff(before as unknown as Record<string, unknown>, d as unknown as Record<string, unknown>, PROGRAM_FIELDS.filter((f) => f !== "sourceStatus" && f !== "sourceNote" && f !== "notes")) : {};
    let status = d.sourceStatus;
    if (before?.sourceStatus === "verified" && status === "verified" && Object.keys(termChanges).length && (!d.sourceNote || d.sourceNote === before.sourceNote)) {
      // Terms changed but nobody re-confirmed them against the source (a new verification note is required).
      status = "outdated";
    }
    const verifyNow = status === "verified" && (before?.sourceStatus !== "verified" || Object.keys(termChanges).length > 0);
    const vals = [
      d.name, d.sponsor, d.programType, d.officialUrl, d.benefitDescription, d.amountMinUsd, d.amountMaxUsd, d.takesEquity, d.deadline,
      d.deadlineNote, d.eligibilityRules, d.entityRequirements, d.ownershipRequirements, d.geographicRestrictions,
      d.permittedUseOfFunds, d.matchingRequirements, d.reportingRequirements, status, d.sourceNote, d.notes,
    ];
    let programId = id;
    if (before) {
      await tx.query(
        `update public.funding_programs set name=$3, sponsor=$4, program_type=$5, official_url=$6, benefit_description=$7,
            amount_min_usd=$8, amount_max_usd=$9, takes_equity=$10, deadline=$11::date, deadline_note=$12, eligibility_rules=$13,
            entity_requirements=$14, ownership_requirements=$15, geographic_restrictions=$16, permitted_use_of_funds=$17,
            matching_requirements=$18, reporting_requirements=$19, source_status=$20, source_note=$21, notes=$22,
            source_verified_by = case when $23 then $24::uuid else source_verified_by end,
            source_verified_at = case when $23 then now() else source_verified_at end
          where id = $1 and organization_id = $2`,
        [id, ctx.orgId, ...vals, verifyNow, ctx.userId],
      );
    } else {
      const row = await one<{ id: string }>(
        tx,
        `insert into public.funding_programs (organization_id, name, sponsor, program_type, official_url, benefit_description,
            amount_min_usd, amount_max_usd, takes_equity, deadline, deadline_note, eligibility_rules, entity_requirements,
            ownership_requirements, geographic_restrictions, permitted_use_of_funds, matching_requirements, reporting_requirements,
            source_status, source_note, notes, source_verified_by, source_verified_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,
            case when $22 then $23::uuid end, case when $22 then now() end, $23)
         returning id`,
        [ctx.orgId, ...vals, verifyNow, ctx.userId],
      );
      programId = row!.id;
    }
    if (before?.sourceStatus === "verified" && status !== "verified") await downgradeVerifiedAssessments(tx, ctx, "program_id", programId!, "the program's official source is no longer verified");
    await audit(tx, ctx, {
      action: before ? "funding.program_updated" : "funding.program_created", entityType: "funding_program", entityId: programId,
      summary: `${before ? "Updated" : "Added"} funding program "${d.name}"${verifyNow ? " — official source verified" : status === "outdated" && before?.sourceStatus === "verified" ? " — marked as needing re-check" : ""}`,
      changes: before ? diff(before as unknown as Record<string, unknown>, { ...d, sourceStatus: status } as unknown as Record<string, unknown>, [...PROGRAM_FIELDS]) : null,
      metadata: verifyNow ? { officialUrl: d.officialUrl, sourceNote: d.sourceNote } : {},
    });
    return { id: programId! };
  });
}

export async function deleteFundingProgram(ctx: AuthContext, id: string): Promise<void> {
  authorize(ctx, "funding.delete");
  parse(uuid, id);
  await asUser(ctx, async (tx) => {
    const rows = await tx.query<{ name: string }>(`delete from public.funding_programs where id = $1 and organization_id = $2 returning name`, [id, ctx.orgId]);
    if (!rows.length) throw notFound("Funding program");
    await audit(tx, ctx, { action: "funding.program_deleted", entityType: "funding_program", entityId: id, summary: `Removed funding program "${rows[0].name}"` });
  });
}

// ---------------------------------------------------------------------------
// Assessments
// ---------------------------------------------------------------------------
export interface FundingAssessment {
  id: string;
  programId: string;
  programName: string;
  programSourceStatus: string;
  programDeadline: string | null;
  ventureId: string | null;
  ventureName: string | null;
  legalEntityId: string | null;
  legalEntityName: string | null;
  legalEntityVerified: boolean;
  eligibilityStatus: string;
  eligibilityRationale: string | null;
  openQuestions: string | null;
  eligibilityBasis: string | null;
  eligibilityVerifiedAt: Date | null;
  eligibilityVerifiedByName: string | null;
  fitNotes: string | null;
  priority: string;
  applicationStatus: string;
  approvalId: string | null;
  approvalStatus: string | null;
  nextAction: string | null;
  nextActionDue: string | null;
  updatedAt: Date;
}

const ASSESSMENT_COLUMNS = `
  a.id, a.program_id as "programId", p.name as "programName", p.source_status as "programSourceStatus",
  to_char(p.deadline, 'YYYY-MM-DD') as "programDeadline", a.venture_id as "ventureId", v.name as "ventureName",
  a.legal_entity_id as "legalEntityId", e.name as "legalEntityName", (e.details_verified_at is not null) as "legalEntityVerified",
  a.eligibility_status as "eligibilityStatus", a.eligibility_rationale as "eligibilityRationale", a.open_questions as "openQuestions",
  a.eligibility_basis as "eligibilityBasis", a.eligibility_verified_at as "eligibilityVerifiedAt",
  coalesce(u.full_name, u.email) as "eligibilityVerifiedByName", a.fit_notes as "fitNotes", a.priority,
  a.application_status as "applicationStatus", a.approval_id as "approvalId", ap.status as "approvalStatus",
  a.next_action as "nextAction", to_char(a.next_action_due, 'YYYY-MM-DD') as "nextActionDue", a.updated_at as "updatedAt"`;
const ASSESSMENT_FROM = `from public.funding_assessments a
  join public.funding_programs p on p.id = a.program_id
  left join public.ventures v on v.id = a.venture_id
  left join public.legal_entities e on e.id = a.legal_entity_id
  left join public.users u on u.id = a.eligibility_verified_by
  left join public.approvals ap on ap.id = a.approval_id`;

export async function listFundingAssessments(ctx: AuthContext, filter: { programId?: string; ventureId?: string } = {}): Promise<FundingAssessment[]> {
  authorize(ctx, "workspace.read");
  const programId = filter.programId && uuid.safeParse(filter.programId).success ? filter.programId : null;
  const ventureId = filter.ventureId && uuid.safeParse(filter.ventureId).success ? filter.ventureId : null;
  return asUser(ctx, (tx) =>
    tx.query<FundingAssessment>(
      `select ${ASSESSMENT_COLUMNS} ${ASSESSMENT_FROM}
        where a.organization_id = $1 and ($2::uuid is null or a.program_id = $2) and ($3::uuid is null or a.venture_id = $3)
        order by case a.priority when 'high' then 0 when 'medium' then 1 else 2 end, (p.deadline is null), p.deadline, a.updated_at desc`,
      [ctx.orgId, programId, ventureId],
    ),
  );
}

async function fetchAssessment(tx: Queryable, ctx: AuthContext, id: string) {
  return one<FundingAssessment>(tx, `select ${ASSESSMENT_COLUMNS} ${ASSESSMENT_FROM} where a.id = $1 and a.organization_id = $2`, [id, ctx.orgId]);
}

/**
 * Create or update an assessment. "Verified eligible" is stamped with the
 * signed-in user; any later edit to the applicant, program or basis drops it
 * back to "requires confirmation" unless re-verified in the same edit.
 */
export async function saveFundingAssessment(ctx: AuthContext, id: string | null, input: unknown): Promise<{ id: string }> {
  authorize(ctx, "funding.write");
  if (id) parse(uuid, id);
  const d = parse(fundingAssessmentSchema, input);
  return asUser(ctx, async (tx) => {
    const before = id ? await fetchAssessment(tx, ctx, id) : null;
    if (id && !before) throw notFound("Funding assessment");
    const program = await fetchProgram(tx, ctx, d.programId);
    if (!program) throw notFound("Funding program");
    if (d.eligibilityStatus === "verified_eligible" && program.sourceStatus !== "verified") {
      throw validationError("Verify the program's official source before recording verified eligibility.", { eligibilityStatus: ["Program source is not verified"] });
    }
    if (d.legalEntityId) {
      const e = await one<{ verified: boolean }>(tx, `select details_verified_at is not null as verified from public.legal_entities where id = $1 and organization_id = $2`, [d.legalEntityId, ctx.orgId]);
      if (!e) throw notFound("Legal entity");
      if (d.eligibilityStatus === "verified_eligible" && !e.verified) {
        throw validationError("The applicant entity's details must be verified first.", { legalEntityId: ["Applicant details are not verified"] });
      }
    }
    if (["submitted_externally", "awarded"].includes(d.applicationStatus) && before?.applicationStatus !== d.applicationStatus && before?.approvalStatus !== "approved") {
      throw validationError("Request and obtain a funding application approval before recording a submission.", { applicationStatus: ["Requires an approved funding application approval"] });
    }
    const verifyNow = d.eligibilityStatus === "verified_eligible" && (
      before?.eligibilityStatus !== "verified_eligible" || before.legalEntityId !== d.legalEntityId || before.eligibilityBasis !== d.eligibilityBasis
    );
    const vals = [
      d.ventureId, d.legalEntityId, d.eligibilityStatus, d.eligibilityRationale, d.openQuestions, d.eligibilityBasis, d.fitNotes,
      d.priority, d.applicationStatus, d.nextAction, d.nextActionDue,
    ];
    let assessmentId = id;
    if (before) {
      await tx.query(
        `update public.funding_assessments set program_id=$3, venture_id=$4, legal_entity_id=$5, eligibility_status=$6,
            eligibility_rationale=$7, open_questions=$8, eligibility_basis=$9, fit_notes=$10, priority=$11, application_status=$12,
            next_action=$13, next_action_due=$14::date,
            eligibility_verified_by = case when $6 <> 'verified_eligible' then null when $15 then $16::uuid else eligibility_verified_by end,
            eligibility_verified_at = case when $6 <> 'verified_eligible' then null when $15 then now() else eligibility_verified_at end
          where id = $1 and organization_id = $2`,
        [id, ctx.orgId, d.programId, ...vals, verifyNow, ctx.userId],
      );
    } else {
      const row = await one<{ id: string }>(
        tx,
        `insert into public.funding_assessments (organization_id, program_id, venture_id, legal_entity_id, eligibility_status,
            eligibility_rationale, open_questions, eligibility_basis, fit_notes, priority, application_status, next_action,
            next_action_due, eligibility_verified_by, eligibility_verified_at, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date, case when $14 then $15::uuid end, case when $14 then now() end, $15)
         returning id`,
        [ctx.orgId, d.programId, ...vals, verifyNow, ctx.userId],
      );
      assessmentId = row!.id;
    }
    const after = (await fetchAssessment(tx, ctx, assessmentId!))!;
    const changes = before ? diff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>, [
      "programId", "ventureId", "legalEntityId", "eligibilityStatus", "eligibilityRationale", "openQuestions", "eligibilityBasis",
      "fitNotes", "priority", "applicationStatus", "nextAction", "nextActionDue",
    ]) : null;
    await audit(tx, ctx, {
      action: before ? (changes?.eligibilityStatus ? "funding.eligibility_changed" : "funding.assessment_updated") : "funding.assessment_created",
      entityType: "funding_assessment", entityId: assessmentId,
      summary: `${before ? "Updated" : "Assessed"} ${program.name} for ${after.ventureName ?? after.legalEntityName}: ${optionLabel(ELIGIBILITY_STATUSES, d.eligibilityStatus)} · ${optionLabel(FUNDING_APPLICATION_STATUSES, d.applicationStatus)}`,
      changes,
    });
    return { id: assessmentId! };
  });
}

/**
 * Ask a human decision-maker to approve preparing/submitting an application.
 * Approval authorizes a PERSON to submit outside VentureOS; nothing is sent.
 */
export async function requestFundingApplicationApproval(ctx: AuthContext, assessmentId: string, input: { rationale?: string } = {}): Promise<{ approvalId: string }> {
  authorize(ctx, "approval.request");
  parse(uuid, assessmentId);
  return asUser(ctx, async (tx) => {
    const a = await fetchAssessment(tx, ctx, assessmentId);
    if (!a) throw notFound("Funding assessment");
    if (a.approvalId && a.approvalStatus && ["pending", "approved"].includes(a.approvalStatus)) {
      throw validationError(`An approval request already exists (${a.approvalStatus}).`);
    }
    if (a.eligibilityStatus === "ineligible") throw validationError("This assessment is marked ineligible.");
    const program = (await fetchProgram(tx, ctx, a.programId))!;
    const applicant = a.legalEntityName ?? "(no applicant entity recorded)";
    const caveats = [
      program.sourceStatus !== "verified" ? "Program source NOT verified." : null,
      a.eligibilityStatus !== "verified_eligible" ? `Eligibility: ${optionLabel(ELIGIBILITY_STATUSES, a.eligibilityStatus)}.` : null,
      program.takesEquity ? "Program takes equity." : null,
    ].filter(Boolean).join(" ");
    const row = await one<{ id: string }>(
      tx,
      `insert into public.approvals (organization_id, approval_type, title, proposed_action, rationale, risk_level, venture_id, requested_by)
       values ($1, 'funding_application', $2, $3, $4, $5, $6, $7) returning id`,
      [
        ctx.orgId, `Funding application: ${program.name}`.slice(0, 200),
        `Authorize a person to prepare and submit an application to "${program.name}"${program.sponsor ? ` (${program.sponsor})` : ""} on behalf of ${applicant}${a.ventureName ? ` for venture "${a.ventureName}"` : ""}. VentureOS will not submit anything, sign, or make legal representations.`,
        [input.rationale?.slice(0, 5000), caveats].filter(Boolean).join("\n\n") || null,
        program.takesEquity || a.eligibilityStatus !== "verified_eligible" ? "high" : "medium",
        a.ventureId, ctx.userId,
      ],
    );
    await tx.query(
      `insert into public.approval_history (organization_id, approval_id, action, from_status, to_status, comment, actor_id) values ($1,$2,'submitted',null,'pending',null,$3)`,
      [ctx.orgId, row!.id, ctx.userId],
    );
    await tx.query(`update public.funding_assessments set approval_id = $3 where id = $1 and organization_id = $2`, [assessmentId, ctx.orgId, row!.id]);
    await audit(tx, ctx, {
      action: "funding.application_approval_requested", entityType: "funding_assessment", entityId: assessmentId,
      summary: `Requested approval to apply to "${program.name}"`, metadata: { approvalId: row!.id },
    });
    return { approvalId: row!.id };
  });
}

/** Counts for the funding overview. */
export function summarizeAssessments(rows: FundingAssessment[]) {
  const by = (k: keyof FundingAssessment, v: string) => rows.filter((r) => r[k] === v).length;
  return {
    total: rows.length,
    verifiedEligible: by("eligibilityStatus", "verified_eligible"),
    potentiallyEligible: by("eligibilityStatus", "potentially_eligible"),
    needsConfirmation: by("eligibilityStatus", "needs_confirmation"),
    active: rows.filter((r) => ["identified", "researching", "preparing"].includes(r.applicationStatus)).length,
  };
}

/**
 * When the facts behind a "verified eligible" assessment stop being verified,
 * it drops to "requires professional or sponsor confirmation" (audited).
 */
async function downgradeVerifiedAssessments(tx: Queryable, ctx: AuthContext, column: "program_id" | "legal_entity_id", id: string, reason: string) {
  const rows = await tx.query<{ id: string }>(
    `update public.funding_assessments set eligibility_status = 'needs_confirmation', eligibility_verified_by = null, eligibility_verified_at = null
      where organization_id = $1 and ${column} = $2 and eligibility_status = 'verified_eligible' returning id`,
    [ctx.orgId, id],
  );
  for (const r of rows) {
    await audit(tx, ctx, {
      action: "funding.eligibility_changed", entityType: "funding_assessment", entityId: r.id,
      summary: `Verified eligibility withdrawn: ${reason}`,
      changes: { eligibilityStatus: { from: "verified_eligible", to: "needs_confirmation" } },
    });
  }
}
