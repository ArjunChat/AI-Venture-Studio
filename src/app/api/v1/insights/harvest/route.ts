import { handler, ok } from "@/lib/api/http";
import { harvestExperimentLessons } from "@/lib/services/decisions";

/** Drafts lessons from finished experiments that have none yet. */
export const POST = handler(async (_req, { ctx }) => ok(await harvestExperimentLessons(ctx)));
