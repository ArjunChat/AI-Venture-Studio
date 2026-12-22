import { handler, ok } from "@/lib/api/http";
import { runSourceNow } from "@/lib/services/discovery";

/** Queues a cycle for the background worker. Nothing is fetched in this request. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await runSourceNow(ctx, id), 202));
