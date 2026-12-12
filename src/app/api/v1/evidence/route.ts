import { handler, ok, readJson } from "@/lib/api/http";
import { createEvidence, getEvidence, listEvidence } from "@/lib/services/evidence";

export const GET = handler(async (req, { ctx }) => {
  const sp = req.nextUrl.searchParams;
  const pick = (k: string) => sp.get(k) || undefined;
  return ok(await listEvidence(ctx, { q: pick("q"), category: pick("category"), status: pick("status"), opportunityId: pick("opportunityId") }));
});

export const POST = handler(async (req, { ctx }) => {
  const { id } = await createEvidence(ctx, await readJson(req));
  return ok(await getEvidence(ctx, id), 201);
});
