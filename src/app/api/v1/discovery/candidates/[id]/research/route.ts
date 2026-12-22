import { handler, ok, readJson } from "@/lib/api/http";
import { requestCandidateResearch } from "@/lib/services/discovery";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await requestCandidateResearch(ctx, id, (req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {})), 202));
