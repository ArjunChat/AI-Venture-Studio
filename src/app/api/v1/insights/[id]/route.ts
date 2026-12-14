import { handler, ok, readJson } from "@/lib/api/http";
import { updateInsight } from "@/lib/services/decisions";

/** Admin: { status?, scope?, cases? }. "general" scope needs a validated lesson with at least two cases. */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => { await updateInsight(ctx, id, await readJson(req)); return ok({ id }); });
