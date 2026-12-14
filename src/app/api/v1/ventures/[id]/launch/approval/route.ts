import { handler, ok } from "@/lib/api/http";
import { requestLaunchApproval } from "@/lib/services/venture-execution";

/** Requests a product_launch approval for the venture. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestLaunchApproval(ctx, id), 201));
