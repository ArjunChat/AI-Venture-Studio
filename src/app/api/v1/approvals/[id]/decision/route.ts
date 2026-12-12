import { handler, ok, readJson } from "@/lib/api/http";
import { decideApproval, getApproval } from "@/lib/services/approvals";

/** Record a human decision: { decision: "approved" | "rejected" | "changes_requested", comment?: string }. Admin+ only. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  await decideApproval(ctx, id, await readJson(req));
  return ok(await getApproval(ctx, id));
});
