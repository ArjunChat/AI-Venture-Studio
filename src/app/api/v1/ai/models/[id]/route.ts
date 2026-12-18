import { handler, ok, readJson } from "@/lib/api/http";
import { deleteModel, saveModel } from "@/lib/services/ai-intelligence";

export const PUT = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveModel(ctx, await readJson(req), id)));
export const DELETE = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await deleteModel(ctx, id); return ok({ deleted: true }); });
