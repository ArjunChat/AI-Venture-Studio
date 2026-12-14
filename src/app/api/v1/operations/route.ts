import { handler, ok } from "@/lib/api/http";
import { getExecutionOverview } from "@/lib/services/execution-infra";

/** Organization execution overview: queue, failures, workers (admins), agent metrics, build runs, decisions. */
export const GET = handler(async (_req, { ctx }) => ok(await getExecutionOverview(ctx)));
