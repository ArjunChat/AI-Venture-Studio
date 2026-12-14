import { handler, ok, readJson } from "@/lib/api/http";
import { listResearchRuns, startResearch } from "@/lib/services/research";

export const GET = handler(async (req, { ctx }) => ok(await listResearchRuns(ctx, Number(req.nextUrl.searchParams.get("limit") ?? 50) || 50)));

/** Queues a research run (three worker jobs). Idempotent per idempotencyKey; 202 when newly queued. */
export const POST = handler(async (req, { ctx }) => {
  const r = await startResearch(ctx, await readJson(req));
  return ok(r, r.created ? 202 : 200);
});
