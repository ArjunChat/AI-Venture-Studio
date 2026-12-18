import { handler, ok } from "@/lib/api/http";
import { agentOsOverview } from "@/lib/services/agent-missions";

/** Tool registry, capability registry, execution contract and per-agent health. */
export const GET = handler(async (_req, { ctx }) => ok(await agentOsOverview(ctx)));
