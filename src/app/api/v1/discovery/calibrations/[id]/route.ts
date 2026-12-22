import { handler, ok, readJson } from "@/lib/api/http";
import { decideRankingCalibration } from "@/lib/services/assessments";

/** Applies or rejects a proposed calibration (admin); applying records its impact. Body: { decision: "apply" | "reject", note? }. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => { await decideRankingCalibration(ctx, id, await readJson(req)); return ok({ ok: true }); });
