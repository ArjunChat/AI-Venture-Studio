import { handler, ok } from "@/lib/api/http";
import { getRecommendation } from "@/lib/services/decisions";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getRecommendation(ctx, id)));
