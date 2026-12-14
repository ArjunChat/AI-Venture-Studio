import { handler, ok, readJson } from "@/lib/api/http";
import { discoverProblems } from "@/lib/services/intelligence";

/** Structures human-recorded observations into Inbox opportunities (hypotheses). */
export const POST = handler(async (req, { ctx }) => ok(await discoverProblems(ctx, await readJson(req)), 201));
