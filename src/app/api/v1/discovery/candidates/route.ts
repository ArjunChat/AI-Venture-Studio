import { handler, ok } from "@/lib/api/http";
import { listDiscoveryCandidates } from "@/lib/services/discovery";

export const GET = handler(async (req, { ctx }) => {
  const s = req.nextUrl.searchParams.get("status");
  return ok(await listDiscoveryCandidates(ctx, s && s !== "all" ? s : null));
});
