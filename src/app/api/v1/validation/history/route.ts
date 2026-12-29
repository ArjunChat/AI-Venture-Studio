import { handler, ok } from "@/lib/api/http";
import { getDecisionHistory } from "@/lib/services/validation";

export const GET = handler(async (_req, { ctx }) => ok(await getDecisionHistory(ctx)));
