import { handler, ok, readJson } from "@/lib/api/http";
import { saveUsageLimit } from "@/lib/services/ai-intelligence";

/** Set a usage limit (calls, tokens, USD) per organization, venture, agent or mission and period (admin). */
export const POST = handler(async (req, { ctx }) => ok(await saveUsageLimit(ctx, await readJson(req))));
