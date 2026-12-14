import { handler, ok, readJson } from "@/lib/api/http";
import { getVentureGtm, saveRevenueModel } from "@/lib/services/gtm";

/** Revenue models with their deterministic analysis. Figures are projections from the stored inputs, not actual results. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok((await getVentureGtm(ctx, id)).revenueModels));

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveRevenueModel(ctx, id, await readJson(req)), 201));
