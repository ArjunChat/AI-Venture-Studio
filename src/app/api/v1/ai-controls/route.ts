import { handler, ok } from "@/lib/api/http";
import { getAiUsageSummary } from "@/lib/services/ai-controls";

/** Current AI execution policy (emergency stop, paid budget, limits) and usage. */
export const GET = handler(async (_req, { ctx }) => ok(await getAiUsageSummary(ctx)));
