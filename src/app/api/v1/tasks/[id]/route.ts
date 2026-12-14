import { handler, ok, readJson } from "@/lib/api/http";
import { updateTaskStatus } from "@/lib/services/venture-execution";

/** Updates an implementation task: { status, blockedReason? }. "done" requires its dependencies to be done. */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => { await updateTaskStatus(ctx, id, await readJson(req)); return ok({ updated: true }); });
