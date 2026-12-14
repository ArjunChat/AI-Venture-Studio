import { handler, ok } from "@/lib/api/http";
import { getOpportunityIntelligence } from "@/lib/services/intelligence";

/** Workflow progress, latest venture evaluation (with caveat), evidence quality and experiments. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getOpportunityIntelligence(ctx, id)));
