import { handler, ok, readJson } from "@/lib/api/http";
import { createOpportunity, getOpportunity, listOpportunities } from "@/lib/services/opportunities";

export const GET = handler(async (req, { ctx }) => {
  const sp = req.nextUrl.searchParams;
  const sort = (["updated", "created", "title", "score"] as const).find((s) => s === sp.get("sort"));
  return ok(await listOpportunities(ctx, {
    q: sp.get("q") ?? undefined, stage: (sp.get("stage") ?? undefined) as never, tag: sp.get("tag") ?? undefined,
    categoryId: sp.get("categoryId") ?? undefined, includeArchived: sp.get("includeArchived") === "true", sort,
  }));
});

export const POST = handler(async (req, { ctx }) => {
  const body = (await readJson(req)) as Record<string, unknown>;
  // Accept tags as an array for API callers; the form schema takes a comma list.
  if (Array.isArray(body.tags)) body.tags = body.tags.join(",");
  const { id } = await createOpportunity(ctx, body);
  return ok(await getOpportunity(ctx, id), 201);
});
