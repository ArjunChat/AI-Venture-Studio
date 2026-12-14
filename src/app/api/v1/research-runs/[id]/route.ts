import { handler, ok } from "@/lib/api/http";
import { getResearchRun } from "@/lib/services/research";

/** Full research report: sources, findings with provenance, candidates, jobs, recommendation, 12-step status. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getResearchRun(ctx, id)));
