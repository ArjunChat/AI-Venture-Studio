import { handler, ok, readJson } from "@/lib/api/http";
import { reviewCandidate } from "@/lib/services/research";

/** A person accepts (creates an opportunity at the first stage) or rejects a candidate. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await reviewCandidate(ctx, id, await readJson(req))));
