import { handler, ok, readJson } from "@/lib/api/http";
import { linkCompetitor } from "@/lib/services/market-intel";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await linkCompetitor(ctx, id, await readJson(req)); return ok({ id }, 201); });
