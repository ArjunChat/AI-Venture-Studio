import { handler, ok, readJson } from "@/lib/api/http";
import { decideSelection } from "@/lib/services/validation";

/** Admin: { decision: "accept" | "decline", comment }. Accepting selects for a pilot; it creates no venture. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await decideSelection(ctx, id, await readJson(req)); return ok({ ok: true }); });
