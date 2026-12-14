/**
 * Institutional learning (pure). Insights come from experiments, pricing,
 * channels, objections, competitor movements, MVP lessons and actual
 * economics. A validated insight informs similar future work, but it is
 * never applied universally by default: its scope decides where it shows,
 * and "general" scope needs a validated status and at least two cases.
 */
export const INSIGHT_KINDS = ["experiment", "failed_hypothesis", "pricing", "channel", "objection", "competitor_movement", "mvp_lesson", "economics"] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];
export const INSIGHT_KIND_LABELS: Record<InsightKind, string> = {
  experiment: "Experiment result", failed_hypothesis: "Failed hypothesis", pricing: "Pricing model", channel: "Channel performance",
  objection: "Customer objection", competitor_movement: "Competitor movement", mvp_lesson: "MVP lesson", economics: "Actual economics",
};
export type InsightScope = "this_venture_only" | "similar_context" | "general";
export type InsightStatus = "draft" | "validated" | "retired";

export interface Insight {
  id: string; kind: InsightKind; title: string; scope: InsightScope; status: InsightStatus; cases: number;
  tags: string[]; ventureId: string | null; opportunityId: string | null; effect: "supports" | "warns";
}
export interface LearningContext { ventureId: string | null; opportunityId: string | null; tags: string[] }

export function canGeneralise(i: Pick<Insight, "status" | "cases">): { ok: boolean; reason: string } {
  if (i.status !== "validated") return { ok: false, reason: "Only validated insights can be general." };
  if (i.cases < 2) return { ok: false, reason: "A general insight needs at least two independent cases." };
  return { ok: true, reason: "" };
}

/** Insights relevant to a context, with why. Drafts and retired insights are never applied. */
export function applicableInsights(all: Insight[], ctx: LearningContext): (Insight & { why: string })[] {
  const tags = new Set(ctx.tags.map((t) => t.toLowerCase()));
  const out: (Insight & { why: string })[] = [];
  for (const i of all) {
    if (i.status !== "validated") continue;
    const own = (ctx.ventureId && i.ventureId === ctx.ventureId) || (ctx.opportunityId && i.opportunityId === ctx.opportunityId);
    if (own) { out.push({ ...i, why: "Recorded for this work" }); continue; }
    if (i.scope === "this_venture_only") continue;
    const shared = i.tags.filter((t) => tags.has(t.toLowerCase()));
    if (i.scope === "similar_context" && shared.length) out.push({ ...i, why: `Similar context: ${shared.join(", ")}` });
    else if (i.scope === "general" && canGeneralise(i).ok) out.push({ ...i, why: "General lesson (validated across cases)" });
  }
  return out;
}

/** Draft insights proposed from a finished experiment; a person reviews before validating. */
export function insightFromExperiment(x: { id: string; title: string; hypothesis: string; outcome: "validated" | "invalidated" | "inconclusive"; learnings: string | null }): { kind: InsightKind; title: string; body: string; effect: "supports" | "warns" } | null {
  if (x.outcome === "inconclusive") return null;
  const failed = x.outcome === "invalidated";
  return {
    kind: failed ? "failed_hypothesis" : "experiment",
    title: `${failed ? "Invalidated" : "Validated"}: ${x.hypothesis}`.slice(0, 200),
    body: [`Experiment: ${x.title}`, x.learnings ? `Learnings: ${x.learnings}` : null].filter(Boolean).join("\n"),
    effect: failed ? "warns" : "supports",
  };
}
