import { handler, ok } from "@/lib/api/http";
import { cancelResearch } from "@/lib/services/research";

export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await cancelResearch(ctx, id); return ok({ id, status: "cancelled" }); });
