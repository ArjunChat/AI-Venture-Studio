import { handler, ok, readJson } from "@/lib/api/http";
import { getVentureGtm, saveChannelAssessment } from "@/lib/services/gtm";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok((await getVentureGtm(ctx, id)).channels));

/** Creates or updates the assessment for one channel. Approved/active statuses are set only through PATCH /gtm/channels/{id} with an approval. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveChannelAssessment(ctx, id, await readJson(req)), 201));
