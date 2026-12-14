import { handler, ok } from "@/lib/api/http";
import { retryJob } from "@/lib/services/venture-execution";

/** Re-queues a failed (or scheduled) job. Call /pipelines/{id}/run to execute it. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await retryJob(ctx, id)));
