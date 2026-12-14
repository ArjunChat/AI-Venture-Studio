import { handler, ok, readJson } from "@/lib/api/http";
import { getCompetitorProfile, saveCompetitorProfile } from "@/lib/services/market-intel";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getCompetitorProfile(ctx, id)));
/** Replaces the profile's ANALYSIS fields (send the full profile). Observed facts go to /observations. */
export const PUT = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveCompetitorProfile(ctx, id, await readJson(req))));
