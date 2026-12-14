import { handler, ok } from "@/lib/api/http";
import { getDeliverable } from "@/lib/services/venture-execution";

/** One deliverable version, with its structured content and Markdown body. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getDeliverable(ctx, id)));
