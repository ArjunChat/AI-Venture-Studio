import { handler, ok, readJson } from "@/lib/api/http";
import { promoteFinding } from "@/lib/services/research";

/** Records a real, sourced finding as UNVERIFIED evidence. Simulated findings are refused. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  const body = req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {};
  return ok(await promoteFinding(ctx, id, body), 201);
});
