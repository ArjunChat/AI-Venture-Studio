import { handler, ok } from "@/lib/api/http";
import { getFinanceSummary } from "@/lib/services/finance";

export const GET = handler(async (_req, { ctx }) => ok(await getFinanceSummary(ctx)));
