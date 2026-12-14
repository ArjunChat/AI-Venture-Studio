import { handler, ok, readJson } from "@/lib/api/http";
import { getOpportunityIntelligence, saveEvaluation } from "@/lib/services/intelligence";

/** Saves a new evaluation version (human judgement). */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  const saved = await saveEvaluation(ctx, id, await readJson(req));
  const intel = await getOpportunityIntelligence(ctx, id);
  return ok({ ...saved, evaluation: intel.evaluation }, 201);
});
