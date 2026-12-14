import { handler, ok, readJson } from "@/lib/api/http";
import { createExperiment, getOpportunityIntelligence } from "@/lib/services/intelligence";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok((await getOpportunityIntelligence(ctx, id)).experiments));

/** Plans an experiment (status "planned"). Running it is recorded separately, by a person. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await createExperiment(ctx, id, await readJson(req)), 201));
