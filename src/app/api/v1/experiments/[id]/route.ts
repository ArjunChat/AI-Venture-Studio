import { handler, ok, readJson } from "@/lib/api/http";
import { updateExperiment } from "@/lib/services/intelligence";

/** Moves an experiment through its lifecycle; results are attributed to the caller. */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  await updateExperiment(ctx, id, await readJson(req));
  return ok({ id });
});
