import { handler, ok, readJson } from "@/lib/api/http";
import { listMissions, startMission } from "@/lib/services/agent-missions";

export const GET = handler(async (req, { ctx }) => {
  const p = req.nextUrl.searchParams;
  return ok(await listMissions(ctx, { status: p.get("status") ?? undefined, rootsOnly: p.get("all") !== "1", limit: Number(p.get("limit") ?? 50) || 50 }));
});

/** Queues a root agent mission for the background worker. Idempotent per idempotencyKey; 202 when newly queued. */
export const POST = handler(async (req, { ctx }) => {
  const r = await startMission(ctx, await readJson(req));
  return ok(r, r.created ? 202 : 200);
});
