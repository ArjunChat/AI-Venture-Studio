import { handler, ok, readJson } from "@/lib/api/http";
import { saveProblem } from "@/lib/services/market-intel";

/** Replaces the problem (send the full record). Setting validated/invalidated records the caller as decider. */
export const PUT = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveProblem(ctx, id, await readJson(req))));
