import { handler, ok, readJson } from "@/lib/api/http";
import { createGrowthExperiment, getVentureGtm } from "@/lib/services/gtm";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok((await getVentureGtm(ctx, id)).growth));

/** Plans a growth experiment. External execution and spending need an approved approval before it may start. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await createGrowthExperiment(ctx, id, await readJson(req)), 201));
