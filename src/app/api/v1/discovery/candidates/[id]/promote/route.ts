import { handler, ok } from "@/lib/api/http";
import { promoteCandidate } from "@/lib/services/discovery";

/** Admin only, and only after the promotion request was approved. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await promoteCandidate(ctx, id), 201));
