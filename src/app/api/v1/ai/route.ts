import { handler, ok } from "@/lib/api/http";
import { aiOverview } from "@/lib/services/ai-intelligence";

/** Providers (configured or not, never keys), catalog, routing rules, limits, 30-day usage and cost, pending reviews, discovery readiness. */
export const GET = handler(async (_req, { ctx }) => ok(await aiOverview(ctx)));
