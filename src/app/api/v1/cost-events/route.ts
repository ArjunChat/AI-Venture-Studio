import { handler, ok, readJson } from "@/lib/api/http";
import { listCostEvents, recordCostEvent } from "@/lib/services/finance";

export const GET = handler(async (req, { ctx }) => {
  const sp = req.nextUrl.searchParams;
  return ok(await listCostEvents(ctx, { limit: Number(sp.get("limit")) || 200, ventureId: sp.get("ventureId") ?? undefined, category: sp.get("category") ?? undefined }));
});

export const POST = handler(async (req, { ctx }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  const { id } = await recordCostEvent(ctx, body);
  return ok({ id }, 201);
});
