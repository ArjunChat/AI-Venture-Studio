import { handler, ok } from "@/lib/api/http";
import { draftOpportunityGtm } from "@/lib/services/gtm";

/** Rule-based GTM preview for an opportunity (not saved, no model call). */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await draftOpportunityGtm(ctx, id)));
