import { handler, ok, readJson } from "@/lib/api/http";
import { updateGrowthExperiment } from "@/lib/services/gtm";

/** Lifecycle and results of a growth experiment; results are attributed to the caller. */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  await updateGrowthExperiment(ctx, id, await readJson(req));
  return ok({ id });
});
