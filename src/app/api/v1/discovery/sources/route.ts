import { handler, ok, readJson } from "@/lib/api/http";
import { createSource, listSources } from "@/lib/services/discovery";

export const GET = handler(async (_req, { ctx }) => ok(await listSources(ctx)));
/** Admins add a scheduled public source. Only operational connectors are accepted. */
export const POST = handler(async (req, { ctx }) => ok(await createSource(ctx, await readJson(req)), 201));
