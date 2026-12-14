import { handler, ok, readJson } from "@/lib/api/http";
import { getPortfolioIntelligence, setStrategicFit } from "@/lib/services/decisions";

/** Comparison across opportunities and ventures; missing data stays null; suggestions are advisory. */
export const GET = handler(async (_req, { ctx }) => ok(await getPortfolioIntelligence(ctx)));
/** Admin: { type, id, strategicFit: 1–10|null, rationale? } */
export const PUT = handler(async (req, { ctx }) => { await setStrategicFit(ctx, await readJson(req)); return ok({ saved: true }); });
