import { handler, ok } from "@/lib/api/http";
import { retryJob } from "@/lib/services/venture-execution";

/** Re-queues a failed or dead-lettered job. Request pipelines: call /pipelines/{id}/run; worker pipelines are picked up by a worker. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await retryJob(ctx, id)));
