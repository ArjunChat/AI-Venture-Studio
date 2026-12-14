import { handler, ok, readJson } from "@/lib/api/http";
import { reviewRecommendation } from "@/lib/services/decisions";

/** Admin: { decision: "accepted"|"rejected", note? }. Records a decision; executes nothing. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await reviewRecommendation(ctx, id, await readJson(req)); return ok({ id }); });
