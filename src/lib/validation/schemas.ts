import { z } from "zod";
import {
  APPROVAL_TYPES, ASSUMPTION_KINDS, ASSUMPTION_STATUSES, ASSUMPTION_TOPICS, AGENT_CATEGORIES,
  COMPETITOR_TYPES, CONFIDENCE_LEVELS, COST_CATEGORIES, DOCUMENT_TYPES, EVIDENCE_CATEGORIES,
  EVIDENCE_STATUSES, MODEL_PROVIDERS, OPPORTUNITY_SOURCES, PRODUCT_STAGES, RESEARCH_DOC_STATUSES,
  RESEARCH_DOC_TYPES, RESEARCH_STAGES, RISK_LEVELS, ROLES, USAGE_TYPES, VENTURE_STATUSES, values,
  ELIGIBILITY_STATUSES, FUNDING_APPLICATION_STATUSES, FUNDING_PRIORITIES, FUNDING_PROGRAM_TYPES,
  LEGAL_ENTITY_STATUSES, LEGAL_ENTITY_TYPES,
} from "@/lib/domain/constants";

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------
const text = (max: number) => z.string().trim().max(max, `Must be at most ${max} characters`);
const optText = (max: number) => text(max).optional().transform((v) => (v ? v : null));
const required = (min: number, max: number, label: string) =>
  z.string().trim().min(min, `${label} must be at least ${min} characters`).max(max, `${label} must be at most ${max} characters`);
export const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid identifier");
const optUuid = uuid.optional().transform((v) => v ?? null);
const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "http:" || u.protocol === "https:";
    } catch {
      return false;
    }
  }, "Must be a valid http(s) URL");
const optUrl = httpUrl.optional().transform((v) => v ?? null);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((v) => !Number.isNaN(Date.parse(v)), "Invalid date");
const optDate = isoDate.optional().transform((v) => v ?? null);
const money = z.coerce.number({ message: "Must be a number" }).min(0, "Cannot be negative").max(1e13, "Too large");
const optMoney = money.optional().transform((v) => (v === undefined ? null : v));
const optInt = z.coerce.number().int("Must be a whole number").min(0).max(2_000_000_000).optional().transform((v) => (v === undefined ? null : v));
const checkbox = z.union([z.literal("on"), z.literal("true"), z.literal(true), z.literal("false"), z.literal(false)]).optional()
  .transform((v) => v === "on" || v === "true" || v === true);

// ---------------------------------------------------------------------------
// Auth & organizations
// ---------------------------------------------------------------------------
export const emailSchema = z.string().trim().toLowerCase().max(254).email("Enter a valid email address");
export const passwordSchema = z.string().min(10, "Password must be at least 10 characters").max(200);

export const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, "Password is required").max(200) });
export const signUpSchema = z.object({
  fullName: required(2, 120, "Name"),
  email: emailSchema,
  password: passwordSchema,
});
export const organizationSchema = z.object({
  name: required(2, 120, "Organization name"),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,62}$/, "Use 2–63 lowercase letters, numbers or hyphens").optional(),
});
export const memberSchema = z.object({
  email: emailSchema,
  fullName: required(2, 120, "Name"),
  role: z.enum(values(ROLES)),
  password: passwordSchema,
});
export const existingMemberSchema = z.object({ email: emailSchema, role: z.enum(values(ROLES)) });
export const roleChangeSchema = z.object({ userId: uuid, role: z.enum(values(ROLES)) });

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------
export const tagListSchema = z
  .string()
  .optional()
  .transform((v) =>
    Array.from(new Set((v ?? "").split(",").map((t) => t.trim()).filter(Boolean))).slice(0, 20),
  )
  .pipe(z.array(z.string().max(40, "Tags must be at most 40 characters")));

export const opportunitySchema = z.object({
  title: required(3, 160, "Title"),
  summary: optText(2000),
  problemStatement: optText(5000),
  targetCustomer: optText(2000),
  customerSegments: optText(2000),
  painPoints: optText(5000),
  proposedSolution: optText(5000),
  monetizationModel: optText(2000),
  marketSizeAssumptions: optText(5000),
  estimatedTamUsd: optMoney,
  researchNotes: optText(20000),
  categoryName: optText(80),
  tags: tagListSchema,
  stage: z.enum(RESEARCH_STAGES as [string, ...string[]]).default("inbox"),
  source: z.enum(values(OPPORTUNITY_SOURCES)).default("manual"),
  discoveredAt: optDate,
});
export type OpportunityInput = z.infer<typeof opportunitySchema>;

export const stageChangeSchema = z.object({
  stage: z.enum(["inbox", "initial_research", "problem_validation", "market_validation", "opportunity_scored", "rejected"]),
});

export const opportunityFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  stage: z.string().max(40).optional(),
  categoryId: uuid.optional(),
  tag: z.string().max(40).optional(),
  includeArchived: z.boolean().optional(),
  sort: z.enum(["updated", "created", "title", "score"]).optional(),
});
export type OpportunityFilters = z.infer<typeof opportunityFiltersSchema>;

export const noteSchema = z.object({ body: required(1, 10000, "Note") });

export const assumptionSchema = z.object({
  statement: required(3, 2000, "Statement"),
  kind: z.enum(values(ASSUMPTION_KINDS)).default("assumption"),
  topic: z.enum(values(ASSUMPTION_TOPICS)).default("other"),
  status: z.enum(values(ASSUMPTION_STATUSES)).default("untested"),
  validationMethod: optText(2000),
  resultNotes: optText(5000),
});

export const competitorSchema = z.object({
  name: required(1, 160, "Name"),
  website: optUrl,
  competitorType: z.enum(values(COMPETITOR_TYPES)).default("direct"),
  description: optText(5000),
  pricingNotes: optText(2000),
  strengths: optText(2000),
  weaknesses: optText(2000),
});

// ---------------------------------------------------------------------------
// Evidence & research
// ---------------------------------------------------------------------------
export const evidenceSchema = z
  .object({
    opportunityId: uuid,
    title: required(3, 200, "Title"),
    description: optText(5000),
    sourceUrl: optUrl,
    sourceName: optText(200),
    category: z.enum(values(EVIDENCE_CATEGORIES)),
    evidenceStatus: z.enum(values(EVIDENCE_STATUSES)).default("unverified_claim"),
    collectedAt: optDate,
    customerSegment: optText(500),
    painPoint: optText(2000),
    observation: optText(5000),
    confidence: z.enum(values(CONFIDENCE_LEVELS)).default("medium"),
    notes: optText(10000),
  })
  .superRefine((v, ctx) => {
    if (v.evidenceStatus === "verified_fact" && !v.sourceUrl) {
      ctx.addIssue({ code: "custom", path: ["sourceUrl"], message: "A verified fact must cite a source URL" });
    }
  });
export type EvidenceInput = z.infer<typeof evidenceSchema>;

export const evidenceFiltersSchema = z.object({
  q: z.string().trim().max(200).optional(),
  category: z.enum(values(EVIDENCE_CATEGORIES)).optional(),
  status: z.enum(values(EVIDENCE_STATUSES)).optional(),
  opportunityId: uuid.optional(),
});

export const researchDocumentSchema = z.object({
  title: required(3, 200, "Title"),
  opportunityId: optUuid,
  docType: z.enum(values(RESEARCH_DOC_TYPES)).default("memo"),
  status: z.enum(values(RESEARCH_DOC_STATUSES)).default("draft"),
  content: text(100000).default(""),
});

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------
export const scoreEntrySchema = z.object({
  dimensionId: uuid,
  score: z.coerce.number().int().min(1, "Score must be 1–10").max(10, "Score must be 1–10"),
  rationale: optText(5000),
  confidence: z.enum(values(CONFIDENCE_LEVELS)).default("medium"),
  evidenceIds: z.array(uuid).max(50).default([]),
});
export const scoreSheetSchema = z.object({ entries: z.array(scoreEntrySchema).max(50) });

export const dimensionUpdateSchema = z.object({
  id: uuid,
  weight: z.coerce.number().min(0, "Weight cannot be negative").max(100),
  isActive: z.boolean(),
});
export const dimensionCreateSchema = z.object({
  name: required(2, 80, "Name"),
  description: optText(1000),
  scoringGuidance: optText(2000),
  weight: z.coerce.number().min(0).max(100).default(1),
});

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------
export const approvalRequestSchema = z.object({
  approvalType: z.enum(values(APPROVAL_TYPES)),
  title: required(3, 200, "Title"),
  proposedAction: required(3, 10000, "Proposed action"),
  rationale: optText(10000),
  riskLevel: z.enum(values(RISK_LEVELS)).default("medium"),
  estimatedFinancialImpactUsd: z.coerce.number().min(-1e13).max(1e13).optional().transform((v) => (v === undefined ? null : v)),
  opportunityId: optUuid,
  ventureId: optUuid,
  evidenceIds: z.array(uuid).max(50).default([]),
  dueAt: optDate,
});
export type ApprovalRequestInput = z.infer<typeof approvalRequestSchema>;

export const approvalDecisionSchema = z
  .object({
    decision: z.enum(["approved", "rejected", "changes_requested"]),
    comment: optText(5000),
  })
  .superRefine((v, ctx) => {
    if (v.decision !== "approved" && !v.comment) {
      ctx.addIssue({ code: "custom", path: ["comment"], message: "A comment is required when rejecting or requesting changes" });
    }
  });

export const approvalCommentSchema = z.object({ comment: required(1, 5000, "Comment") });

// ---------------------------------------------------------------------------
// Ventures & documents
// ---------------------------------------------------------------------------
export const ventureSchema = z.object({
  name: required(2, 120, "Name"),
  description: optText(5000),
  opportunityId: optUuid,
  businessModel: optText(2000),
  targetCustomer: optText(2000),
  industry: optText(120),
  status: z.enum(values(VENTURE_STATUSES)).default("proposed"),
  productStage: z.enum(values(PRODUCT_STAGES)).default("idea"),
  website: optUrl,
  monthlyRevenueUsd: optMoney,
  monthlyOperatingCostUsd: optMoney,
  customerCount: optInt,
  metricsAsOf: optDate,
  launchedAt: optDate,
  notes: optText(20000),
  legalEntityId: optUuid,
  ownershipNotes: optText(5000),
});
export type VentureInput = z.infer<typeof ventureSchema>;

export const documentSchema = z.object({
  title: required(2, 200, "Title"),
  docType: z.enum(values(DOCUMENT_TYPES)).default("other"),
  url: optUrl,
  description: optText(2000),
  ventureId: optUuid,
  opportunityId: optUuid,
});

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------
export const agentConfigSchema = z.object({
  name: required(2, 120, "Name"),
  description: optText(2000),
  category: z.enum(values(AGENT_CATEGORIES)),
  responsibilities: optText(5000),
  enabled: checkbox,
  provider: z.enum(values(MODEL_PROVIDERS)).optional().transform((v) => v ?? null),
  model: optText(120),
  temperature: z.coerce.number().min(0).max(2).optional().transform((v) => (v === undefined ? null : v)),
  maxOutputTokens: z.coerce.number().int().min(1).max(200000).optional().transform((v) => (v === undefined ? null : v)),
  systemPrompt: optText(50000),
  monthlyBudgetUsd: optMoney,
  requiresApproval: checkbox,
  maxRunsPerDay: z.coerce.number().int().min(0).max(100000).optional().transform((v) => (v === undefined ? null : v)),
  maxTokensPerRun: z.coerce.number().int().min(1).max(2000000).optional().transform((v) => (v === undefined ? null : v)),
});
export type AgentConfigInput = z.infer<typeof agentConfigSchema>;

export const executionPolicySchema = z.object({
  paidMonthlyBudgetUsd: z.coerce.number().min(0, "Cannot be negative").max(1_000_000),
  requireApprovalForPaidCalls: checkbox,
  approvalThresholdUsd: z.coerce.number().min(0).max(100_000).default(0),
  dailyRunLimit: z.coerce.number().int().min(0).max(100000),
  maxTokensPerRun: z.coerce.number().int().min(1).max(2000000),
});
export const emergencyStopSchema = z.object({
  engaged: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]),
  reason: optText(500),
});
export const preflightRequestSchema = z.object({
  inputTokens: z.coerce.number().int().min(0).max(2000000),
  maxOutputTokens: z.coerce.number().int().min(1).max(2000000).optional(),
  runId: optUuid,
});

export const agentRunRequestSchema = z.object({
  mode: z.enum(["dry_run", "live"]).default("dry_run"),
  opportunityId: optUuid,
  ventureId: optUuid,
  instructions: optText(5000),
});

/** Payload an external agent runtime (e.g. the Python LangGraph service) reports. */
export const agentRunReportSchema = z.object({
  agentKey: z.string().regex(/^[a-z][a-z0-9_]{1,62}$/),
  status: z.enum(["succeeded", "failed", "cancelled"]),
  mode: z.enum(["dry_run", "live"]).default("live"),
  provider: z.string().max(60).optional(),
  model: z.string().max(120).optional(),
  inputTokens: z.number().int().min(0).optional(),
  outputTokens: z.number().int().min(0).optional(),
  estimatedCostUsd: z.number().min(0).optional(),
  startedAt: z.string().datetime().optional(),
  completedAt: z.string().datetime().optional(),
  errorMessage: z.string().max(5000).optional(),
  output: z.record(z.string(), z.unknown()).optional(),
  opportunityId: uuid.optional(),
  ventureId: uuid.optional(),
});

// ---------------------------------------------------------------------------
// Finance
// ---------------------------------------------------------------------------
export const costEventSchema = z.object({
  occurredAt: optDate,
  costCategory: z.enum(values(COST_CATEGORIES)).default("ai_model"),
  provider: required(1, 60, "Provider"),
  model: optText(120),
  usageType: z.enum(values(USAGE_TYPES)).default("completion"),
  inputTokens: optInt,
  outputTokens: optInt,
  costUsd: money,
  isEstimate: checkbox,
  description: optText(1000),
  agentId: optUuid,
  ventureId: optUuid,
  opportunityId: optUuid,
});
export type CostEventInput = z.infer<typeof costEventSchema>;

export const spendingLimitSchema = z
  .object({
    scope: z.enum(["organization", "provider", "cost_category"]).default("organization"),
    scopeValue: optText(60),
    limitUsd: z.coerce.number().positive("Limit must be greater than zero").max(1e10),
    alertThresholdPct: z.coerce.number().int().min(1).max(100).default(80),
    isHardLimit: checkbox,
  })
  .superRefine((v, ctx) => {
    if (v.scope !== "organization" && !v.scopeValue) ctx.addIssue({ code: "custom", path: ["scopeValue"], message: "Specify the provider or category" });
  })
  .transform((v) => ({ ...v, scopeValue: v.scope === "organization" ? null : v.scopeValue }));

export const modelPricingSchema = z.object({
  provider: required(2, 60, "Provider"),
  model: required(1, 120, "Model"),
  inputUsdPerMillion: z.coerce.number().min(0).max(100000),
  outputUsdPerMillion: z.coerce.number().min(0).max(100000),
  sourceNote: optText(500),
  effectiveFrom: optDate,
});

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
export const orgSettingsSchema = z.object({
  name: required(2, 120, "Organization name"),
  allowSelfApproval: checkbox,
});

/**
 * Convert FormData to a plain object: blank strings become undefined so that
 * optional fields validate as "not provided". Repeated keys become arrays.
 */
export function formDataToObject(fd: FormData, arrayKeys: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(fd.keys())) {
    if (key.startsWith("$ACTION")) continue;
    const all = fd.getAll(key).filter((v): v is string => typeof v === "string");
    if (arrayKeys.includes(key)) out[key] = all.filter((v) => v.trim() !== "");
    else {
      const v = all[0];
      out[key] = v === undefined || v.trim() === "" ? undefined : v;
    }
  }
  for (const k of arrayKeys) out[k] ??= [];
  return out;
}

export function fieldErrorsOf(err: z.ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const k = issue.path.join(".") || "_form";
    (out[k] ??= []).push(issue.message);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Legal entities & Funding Intelligence
// ---------------------------------------------------------------------------
const optPct = z.coerce.number().min(0, "0–100").max(100, "0–100").optional().transform((v) => (v === undefined ? null : v));
const triState = z.enum(["yes", "no", "unknown"]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));
const optHttpsUrl = httpUrl.refine((v) => v.startsWith("https://"), "Use the official https:// URL").optional().transform((v) => v ?? null);

export const legalEntitySchema = z.object({
  name: required(2, 200, "Name"),
  entityType: z.enum(values(LEGAL_ENTITY_TYPES)).default("unincorporated_individual"),
  status: z.enum(values(LEGAL_ENTITY_STATUSES)).default("unincorporated"),
  jurisdictionCountry: optText(80),
  jurisdictionRegion: optText(120),
  principalLocation: optText(200),
  formationDate: optDate,
  isForProfit: triState,
  usOwnershipPct: optPct,
  employeeCount: optInt,
  ownershipNotes: optText(5000),
  controlNotes: optText(5000),
  notes: optText(10000),
  /** Marks the details as verified by the signed-in user (requires a basis). */
  markVerified: checkbox,
  verificationBasis: optText(2000),
});

export const fundingProgramSchema = z.object({
  name: required(2, 200, "Name"),
  sponsor: optText(200),
  programType: z.enum(values(FUNDING_PROGRAM_TYPES)),
  officialUrl: optHttpsUrl,
  benefitDescription: optText(2000),
  amountMinUsd: optMoney,
  amountMaxUsd: optMoney,
  takesEquity: checkbox,
  deadline: optDate,
  deadlineNote: optText(300),
  eligibilityRules: optText(10000),
  entityRequirements: optText(5000),
  ownershipRequirements: optText(5000),
  geographicRestrictions: optText(2000),
  permittedUseOfFunds: optText(5000),
  matchingRequirements: optText(2000),
  reportingRequirements: optText(5000),
  /** "verified" records that the signed-in user checked the official source now. */
  sourceStatus: z.enum(["unverified", "verified", "outdated"]).default("unverified"),
  sourceNote: optText(1000),
  notes: optText(10000),
}).refine((d) => d.amountMinUsd == null || d.amountMaxUsd == null || d.amountMinUsd <= d.amountMaxUsd, {
  message: "Minimum cannot exceed maximum", path: ["amountMaxUsd"],
}).refine((d) => d.sourceStatus !== "verified" || !!d.officialUrl, {
  message: "An official https URL is required to mark the source verified", path: ["officialUrl"],
});

export const fundingAssessmentSchema = z.object({
  programId: uuid,
  ventureId: optUuid,
  legalEntityId: optUuid,
  eligibilityStatus: z.enum(values(ELIGIBILITY_STATUSES)).default("not_assessed"),
  eligibilityRationale: optText(10000),
  openQuestions: optText(5000),
  eligibilityBasis: optText(5000),
  fitNotes: optText(5000),
  priority: z.enum(values(FUNDING_PRIORITIES)).default("medium"),
  applicationStatus: z.enum(values(FUNDING_APPLICATION_STATUSES)).default("identified"),
  nextAction: optText(500),
  nextActionDue: optDate,
}).refine((d) => d.ventureId || d.legalEntityId, { message: "Select a venture or an applicant entity", path: ["legalEntityId"] })
  .refine((d) => d.eligibilityStatus !== "verified_eligible" || !!d.legalEntityId, {
    message: "Verified eligibility needs the actual applicant entity", path: ["legalEntityId"],
  })
  .refine((d) => d.eligibilityStatus !== "verified_eligible" || !!d.eligibilityBasis, {
    message: "Record how eligibility was verified (official source, sponsor or professional confirmation)", path: ["eligibilityBasis"],
  });
