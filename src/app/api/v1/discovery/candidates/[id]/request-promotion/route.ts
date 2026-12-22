import { handler, ok } from "@/lib/api/http";
import { requestCandidatePromotion } from "@/lib/services/discovery";

/** Opens an approval request; nothing is promoted here. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestCandidatePromotion(ctx, id), 201));
