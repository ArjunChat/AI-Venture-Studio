import { handler, ok } from "@/lib/api/http";
import { listInvocations } from "@/lib/services/ai-intelligence";

/** The AI call ledger (read-only). Filters: status, missionId, limit. */
export const GET = handler(async (req, { ctx }) => {
  const p = req.nextUrl.searchParams;
  return ok(await listInvocations(ctx, { status: p.get("status") ?? "", missionId: p.get("missionId") ?? "", limit: p.get("limit") ?? 50 }));
});
