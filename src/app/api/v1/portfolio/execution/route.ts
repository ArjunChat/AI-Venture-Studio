import { handler, ok } from "@/lib/api/http";
import { getExecutionPortfolio } from "@/lib/services/venture-execution";

/** Portfolio execution dashboard: stage, blockers, approvals and budget requirements per venture. Never allocates capital. */
export const GET = handler(async (_req, { ctx }) => ok(await getExecutionPortfolio(ctx)));
