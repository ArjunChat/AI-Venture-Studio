import { handler, ok } from "@/lib/api/http";
import { cancelJob } from "@/lib/services/venture-execution";

/** Cancels a job and every job that depends on it. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await cancelJob(ctx, id)));
