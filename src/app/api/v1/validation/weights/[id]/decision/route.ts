import { handler, ok, readJson } from "@/lib/api/http";
import { decideSelectionWeights } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await decideSelectionWeights(ctx, id, await readJson(req)); return ok({ ok: true }); });
