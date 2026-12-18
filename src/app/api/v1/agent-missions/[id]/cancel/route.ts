import { handler, ok } from "@/lib/api/http";
import { cancelMission } from "@/lib/services/agent-missions";

/** Cancels a root mission, every mission it delegated and their queued jobs. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok({ id, ...(await cancelMission(ctx, id)) }));
