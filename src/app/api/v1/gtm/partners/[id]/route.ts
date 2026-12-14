import { handler, ok, readJson } from "@/lib/api/http";
import { updatePartnerStatus } from "@/lib/services/gtm";

/** Partner status. Contact and agreement statuses require approved approvals (enforced in the database). */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  await updatePartnerStatus(ctx, id, await readJson(req));
  return ok({ id });
});
