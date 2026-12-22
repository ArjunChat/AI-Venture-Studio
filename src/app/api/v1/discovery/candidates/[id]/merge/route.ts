import { handler, ok, readJson } from "@/lib/api/http";
import { mergeCandidate } from "@/lib/services/discovery";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await mergeCandidate(ctx, id, await readJson(req)), 200));
