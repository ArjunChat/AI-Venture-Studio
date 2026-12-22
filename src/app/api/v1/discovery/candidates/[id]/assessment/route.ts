import { handler, ok } from "@/lib/api/http";
import { getCandidateAssessment } from "@/lib/services/assessments";

/** The latest assessment (ten questions, market, demand, competition, sizing, score, tier, validation pack), its history and data requests. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getCandidateAssessment(ctx, id)));
