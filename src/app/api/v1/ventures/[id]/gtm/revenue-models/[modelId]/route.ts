import { handler, ok, readJson } from "@/lib/api/http";
import { saveRevenueModel } from "@/lib/services/gtm";

export const PUT = handler<{ id: string; modelId: string }>(async (req, { ctx }, { id, modelId }) => ok(await saveRevenueModel(ctx, id, await readJson(req), modelId)));
