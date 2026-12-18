import { handler, ok } from "@/lib/api/http";
import { getMission } from "@/lib/services/agent-missions";

/** A mission with its step trace, delegated missions and worker jobs. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getMission(ctx, id)));
