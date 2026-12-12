import { handler, ok, readJson } from "@/lib/api/http";
import { getApproval, listApprovals, requestApproval } from "@/lib/services/approvals";

export const GET = handler(async (req, { ctx }) => {
  const sp = req.nextUrl.searchParams;
  return ok(await listApprovals(ctx, { status: sp.get("status") ?? undefined, opportunityId: sp.get("opportunityId") ?? undefined, ventureId: sp.get("ventureId") ?? undefined }));
});

export const POST = handler(async (req, { ctx }) => {
  const { id } = await requestApproval(ctx, await readJson(req));
  return ok(await getApproval(ctx, id), 201);
});
