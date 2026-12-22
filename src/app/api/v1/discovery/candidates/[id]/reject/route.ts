import { handler, ok, readJson } from "@/lib/api/http";
import { rejectCandidate } from "@/lib/services/discovery";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await rejectCandidate(ctx, id, (req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {})), 200));
