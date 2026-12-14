import { handler, ok, readJson } from "@/lib/api/http";
import { generateRecommendation, listRecommendations } from "@/lib/services/decisions";

export const GET = handler(async (req, { ctx }) => {
  const q = req.nextUrl.searchParams;
  return ok(await listRecommendations(ctx, { status: q.get("status") ?? undefined, subjectId: q.get("subjectId") ?? undefined }));
});
/** { type: "opportunity"|"venture", id } → a pending, explained, rule-based recommendation. Executes nothing. */
export const POST = handler(async (req, { ctx }) => ok(await generateRecommendation(ctx, await readJson(req)), 201));
