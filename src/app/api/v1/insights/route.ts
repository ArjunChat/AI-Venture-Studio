import { handler, ok, readJson } from "@/lib/api/http";
import { createInsight, listInsights } from "@/lib/services/decisions";

export const GET = handler(async (_req, { ctx }) => ok(await listInsights(ctx)));
/** Records a DRAFT lesson; it informs nothing until an admin validates it. */
export const POST = handler(async (req, { ctx }) => ok(await createInsight(ctx, await readJson(req)), 201));
