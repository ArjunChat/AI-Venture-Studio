import { handler, ok, readJson } from "@/lib/api/http";
import { reviewEvaluation } from "@/lib/services/ai-intelligence";

/** A person (admin) accepts or rejects a model-backed result: { decision, note }. Final and audited. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await reviewEvaluation(ctx, id, await readJson(req)); return ok({ id, reviewed: true }); });
