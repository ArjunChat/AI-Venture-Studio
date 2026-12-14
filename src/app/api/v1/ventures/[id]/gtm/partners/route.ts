import { handler, ok, readJson } from "@/lib/api/http";
import { createPartner, getVentureGtm } from "@/lib/services/gtm";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok((await getVentureGtm(ctx, id)).partners));

/** Records a potential partner. Nobody is contacted; compensation is a draft for review. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await createPartner(ctx, id, await readJson(req)), 201));
