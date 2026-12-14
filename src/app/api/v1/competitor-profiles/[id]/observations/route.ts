import { handler, ok, readJson } from "@/lib/api/http";
import { addCompetitorObservation } from "@/lib/services/market-intel";

/** kind "observed" requires sourceUrl; "analysis" is the team's interpretation. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await addCompetitorObservation(ctx, id, await readJson(req)), 201));
