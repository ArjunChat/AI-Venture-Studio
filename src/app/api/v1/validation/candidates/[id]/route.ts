import { handler, ok } from "@/lib/api/http";
import { getCandidateValidation } from "@/lib/services/validation";

/** Programme, evidence review, interviews (no contact details), commercial evidence, competition, experiments, selection score and decisions. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getCandidateValidation(ctx, id)));
