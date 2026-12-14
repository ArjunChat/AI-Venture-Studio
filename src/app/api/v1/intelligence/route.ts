import { handler, ok } from "@/lib/api/http";
import { getIntelligenceDashboard } from "@/lib/services/research";

/** Intelligence engine overview: counts, recent research runs, candidates awaiting review, provider status. */
export const GET = handler(async (_req, { ctx }) => ok(await getIntelligenceDashboard(ctx)));
