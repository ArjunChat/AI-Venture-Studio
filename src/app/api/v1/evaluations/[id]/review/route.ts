import { handler, ok, readJson } from "@/lib/api/http";
import { reviewEvaluation } from "@/lib/services/execution-infra";

/** { decision: "accepted" | "needs_revision" | "rejected", note? }. Only a signed-in person can review. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await reviewEvaluation(ctx, id, await readJson(req)); return ok({ reviewed: true }); });
