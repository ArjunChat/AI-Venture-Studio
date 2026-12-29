import { z } from "zod";
import { BUSINESS_MODELS, type BusinessModel } from "./business-models";
import { CRITERION_KEYS, type CriterionKey } from "./evaluation";
import { EXPERIMENT_OUTCOMES, EXPERIMENT_STATUSES, EXPERIMENT_TYPES, type ExperimentOutcome, type ExperimentStatus, type ExperimentType } from "./validation";

const enumOf = <T extends string>(values: readonly T[]) => z.enum(values as [T, ...T[]]);
const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), z.string().trim().max(max).nullable().optional());
const money = z.coerce.number().min(0).max(100_000_000);
const optMoney = z.preprocess((v) => (v === "" || v == null ? null : v), money.nullable().optional());

export const businessModelSchema = enumOf(BUSINESS_MODELS.map((m) => m.value) as BusinessModel[]);

export const criterionInputSchema = z.object({
  criterion: enumOf(CRITERION_KEYS as CriterionKey[]),
  score: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(10).nullable()),
  rationale: optText(2000),
});

export const costEstimateSchema = z
  .object({ buildUsdMin: optMoney, buildUsdMax: optMoney, monthlyUsd: optMoney, notes: optText(2000) })
  .refine((c) => c.buildUsdMin == null || c.buildUsdMax == null || c.buildUsdMin <= c.buildUsdMax, {
    message: "Minimum must not exceed maximum", path: ["buildUsdMax"],
  });
export type CostEstimate = z.infer<typeof costEstimateSchema>;

export const evaluationInputSchema = z.object({
  businessModel: businessModelSchema,
  criteria: z.array(criterionInputSchema).max(CRITERION_KEYS.length)
    .refine((c) => new Set(c.map((x) => x.criterion)).size === c.length, "Each criterion may appear once"),
  costEstimate: costEstimateSchema.nullable().optional(),
  notes: optText(10_000),
});
export type EvaluationInput = z.infer<typeof evaluationInputSchema>;

const lines = (maxItems: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? v.split(/\r?\n/).map((s) => s.trim()).filter(Boolean) : v),
    z.array(z.string().trim().min(1).max(500)).max(maxItems),
  );

export const experimentInputSchema = z
  .object({
    type: enumOf(EXPERIMENT_TYPES.map((t) => t.value) as ExperimentType[]),
    title: z.string().trim().min(3).max(200),
    hypothesis: z.string().trim().min(5).max(2000),
    targetAudience: z.string().trim().min(1).max(1000),
    method: lines(20),
    resources: lines(20),
    estCostMinUsd: money.default(0),
    estCostMaxUsd: money.default(0),
    durationDays: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().int().min(1).max(365).nullable()).optional(),
    successCriteria: z.string().trim().min(3).max(2000),
    failureCriteria: z.string().trim().min(3).max(2000),
    expectedLearning: optText(2000),
    nextDecision: optText(2000),
    targetsCriteria: z.array(enumOf(CRITERION_KEYS as CriterionKey[])).max(14).default([]),
    needsExternalContact: z.coerce.boolean().default(false),
    needsSpending: z.coerce.boolean().default(false),
  })
  .refine((e) => e.estCostMinUsd <= e.estCostMaxUsd, { message: "Minimum must not exceed maximum", path: ["estCostMaxUsd"] })
  .refine((e) => e.needsSpending || e.estCostMaxUsd === 0, { message: "An experiment that may cost money must be marked as spending", path: ["needsSpending"] });
export type ExperimentInput = z.infer<typeof experimentInputSchema>;

export const experimentUpdateSchema = z.object({
  status: enumOf(EXPERIMENT_STATUSES.map((s) => s.value) as ExperimentStatus[]),
  approvalId: z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional()),
  outcome: z.preprocess((v) => (v === "" ? null : v), enumOf(EXPERIMENT_OUTCOMES.map((o) => o.value) as ExperimentOutcome[]).nullable().optional()),
  results: optText(10_000),
  conclusion: optText(5000),
});
export type ExperimentUpdate = z.infer<typeof experimentUpdateSchema>;
