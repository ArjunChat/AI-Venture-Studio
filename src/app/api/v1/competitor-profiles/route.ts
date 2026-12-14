import { handler, ok, readJson } from "@/lib/api/http";
import { listCompetitorProfiles, saveCompetitorProfile } from "@/lib/services/market-intel";

export const GET = handler(async (_req, { ctx }) => ok(await listCompetitorProfiles(ctx)));
export const POST = handler(async (req, { ctx }) => ok(await saveCompetitorProfile(ctx, null, await readJson(req)), 201));
