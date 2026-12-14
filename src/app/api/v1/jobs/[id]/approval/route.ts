import { handler, ok } from "@/lib/api/http";
import { requestJobApproval } from "@/lib/services/venture-execution";

/** Requests the approval a gated job waits for. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestJobApproval(ctx, id), 201));
