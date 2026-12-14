import { handler, ok, readJson } from "@/lib/api/http";
import { generateBlueprint } from "@/lib/services/venture-execution";

/** Generates a new blueprint version. Body (optional): blueprint inputs; omitted, the previous version's inputs are reused. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  const body = req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : undefined;
  return ok(await generateBlueprint(ctx, id, body), 201);
});
