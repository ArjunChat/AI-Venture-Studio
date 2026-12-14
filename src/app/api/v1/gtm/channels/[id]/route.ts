import { handler, ok, readJson } from "@/lib/api/http";
import { updateChannelStatus } from "@/lib/services/gtm";

/** Moves a channel assessment through its lifecycle. approved/active require an approved approval for the same venture (enforced in the database). */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  await updateChannelStatus(ctx, id, await readJson(req));
  return ok({ id });
});
