import { handler, ok, readJson } from "@/lib/api/http";
import { requestValidationReview } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await requestValidationReview(ctx, id, req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {}), 202));
