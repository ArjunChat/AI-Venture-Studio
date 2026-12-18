import { handler, ok } from "@/lib/api/http";
import { listEvaluations } from "@/lib/services/ai-intelligence";

/** Quality evaluations of model-backed results. Filter: status (pending_review, accepted, rejected). */
export const GET = handler(async (req, { ctx }) => {
  const p = req.nextUrl.searchParams;
  return ok(await listEvaluations(ctx, { status: p.get("status") ?? "", limit: p.get("limit") ?? 50 }));
});
