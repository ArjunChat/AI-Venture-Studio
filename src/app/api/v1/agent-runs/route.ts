import { handler, ok, readJson } from "@/lib/api/http";
import { getRun, listRuns, reportExternalRun } from "@/lib/services/agents";

export const GET = handler(async (req, { ctx }) => {
  const sp = req.nextUrl.searchParams;
  return ok(await listRuns(ctx, { agentId: sp.get("agentId") ?? undefined, status: sp.get("status") ?? undefined, limit: Number(sp.get("limit")) || undefined }));
});

/** An external runtime reports a completed run (and its token usage/cost). */
export const POST = handler(async (req, { ctx }) => {
  const { id } = await reportExternalRun(ctx, await readJson(req));
  return ok((await getRun(ctx, id)).run, 201);
});
