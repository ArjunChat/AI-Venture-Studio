import { handler, ok } from "@/lib/api/http";
import { proposeRankingCalibration } from "@/lib/services/assessments";

/**
 * Backtests weight changes on recorded outcomes and stores a proposal (admin): 201 with its id.
 * With too few outcomes nothing is stored: 200 with `sufficient: false` and the reason. Nothing changes until applied.
 */
export const POST = handler(async (_req, { ctx }) => {
  const r = await proposeRankingCalibration(ctx);
  return ok(r, r.id ? 201 : 200);
});
