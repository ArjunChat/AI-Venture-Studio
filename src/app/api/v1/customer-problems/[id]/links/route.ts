import { handler, ok, readJson } from "@/lib/api/http";
import { linkProblem } from "@/lib/services/market-intel";

/** { kind: opportunity|venture|experiment|evidence|finding, id } */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await linkProblem(ctx, id, await readJson(req)); return ok({ id }, 201); });
