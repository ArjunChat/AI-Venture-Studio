import { handler, ok } from "@/lib/api/http";
import { getOpportunity, listAssumptions, listCompetitors } from "@/lib/services/opportunities";
import { listEvidence } from "@/lib/services/evidence";
import { getScoreSheet } from "@/lib/services/scoring";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => {
  const opportunity = await getOpportunity(ctx, id);
  const [evidence, assumptions, competitors, scoring] = await Promise.all([
    listEvidence(ctx, { opportunityId: id }), listAssumptions(ctx, id), listCompetitors(ctx, id), getScoreSheet(ctx, id),
  ]);
  return ok({ opportunity, evidence, assumptions, competitors, scoring: { summary: scoring.summary, scores: scoring.scores, dimensions: scoring.dimensions } });
});
