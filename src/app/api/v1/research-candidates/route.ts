import { handler, ok } from "@/lib/api/http";
import { listCandidates } from "@/lib/services/research";

export const GET = handler(async (req, { ctx }) => {
  const s = req.nextUrl.searchParams.get("status");
  return ok(await listCandidates(ctx, s === "all" ? null : (s ?? "pending_review")));
});
