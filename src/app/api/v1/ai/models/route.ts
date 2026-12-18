import { handler, ok, readJson } from "@/lib/api/http";
import { saveModel } from "@/lib/services/ai-intelligence";

/** Add a catalog model (admin). Spends nothing: calls still need a price, the budget and pre-flight. */
export const POST = handler(async (req, { ctx }) => ok(await saveModel(ctx, await readJson(req)), 201));
