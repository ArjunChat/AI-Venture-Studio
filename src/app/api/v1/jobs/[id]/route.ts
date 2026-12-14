import { handler, ok } from "@/lib/api/http";
import { getJobDetail } from "@/lib/services/execution-infra";

/** Job detail: events, attempts, enforcement decisions and any build run. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getJobDetail(ctx, id)));
