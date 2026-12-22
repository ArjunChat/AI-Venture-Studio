import { handler, ok, readJson } from "@/lib/api/http";
import { recordCandidateOutcome } from "@/lib/services/assessments";

/** Records a real outcome a person supplies (approved, validated, rejected, abandoned). Admin; append-only. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await recordCandidateOutcome(ctx, id, await readJson(req)), 201));
