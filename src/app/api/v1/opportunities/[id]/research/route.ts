import { handler, ok } from "@/lib/api/http";
import { runMarketResearch } from "@/lib/services/intelligence";

/**
 * Runs the Market Research Agent in its deterministic, rule-based mode.
 * No model call, no web research, $0. `?persist=0` returns the analysis
 * without saving proposed experiments or hypotheses (the run is still logged).
 */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  const persist = req.nextUrl.searchParams.get("persist") !== "0";
  return ok(await runMarketResearch(ctx, id, { persist }), 201);
});
