import { handler, ok, readJson } from "@/lib/api/http";
import { proposeSelectionWeights } from "@/lib/services/validation";

/** Settings managers: { profile } proposes new selection weights from validation outcomes (≥ 12, backtested). Nothing applies without an admin. */
export const POST = handler(async (req, { ctx }) => ok(await proposeSelectionWeights(ctx, await readJson(req)), 201));
