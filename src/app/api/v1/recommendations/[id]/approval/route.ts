import { handler, ok } from "@/lib/api/http";
import { requestRecommendationApproval } from "@/lib/services/decisions";

/** Opens the approval that advance / build MVP / pivot / abandon need before acceptance. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestRecommendationApproval(ctx, id), 201));
