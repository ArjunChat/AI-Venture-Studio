/**
 * Business models the Venture Evaluation Engine can judge fairly. Each model
 * has its own weight profile (see evaluation.ts): a services business is not
 * penalised for SaaS-style margins, a marketplace is judged on liquidity and
 * acquisition, a micro-SaaS on capital efficiency and distribution.
 *
 * The studio is not limited to AI businesses: "ai_enabled_service" is one
 * option among many, never a default.
 */
export const BUSINESS_MODELS = [
  { value: "micro_saas", label: "Micro-SaaS", description: "Small, focused subscription software for a niche; bootstrappable by a tiny team." },
  { value: "b2b_saas", label: "B2B software", description: "Subscription software sold to businesses, typically with a sales or product-led motion." },
  { value: "workflow_automation", label: "Workflow automation", description: "Replaces an expensive manual or spreadsheet workflow with software or automation." },
  { value: "vertical_software", label: "Vertical software", description: "Industry-specific system of record or operations software." },
  { value: "ai_enabled_service", label: "AI-enabled service", description: "A service whose delivery is made cheaper or better by AI; outcome sold, not software." },
  { value: "service_business", label: "Service business", description: "Done-for-you service; revenue from delivery capacity." },
  { value: "marketplace", label: "Marketplace", description: "Matches two sides; revenue from take rate or listings." },
  { value: "other", label: "Other", description: "Any other model; evaluated with neutral weights." },
] as const;

export type BusinessModel = (typeof BUSINESS_MODELS)[number]["value"];

export function isBusinessModel(v: unknown): v is BusinessModel {
  return typeof v === "string" && BUSINESS_MODELS.some((m) => m.value === v);
}

export function businessModelLabel(v: string | null | undefined): string {
  return BUSINESS_MODELS.find((m) => m.value === v)?.label ?? "Not chosen";
}
