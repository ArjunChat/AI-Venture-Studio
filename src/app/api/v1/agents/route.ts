import { handler, ok } from "@/lib/api/http";
import { listAgents, liveExecutionBlockers } from "@/lib/services/agents";

export const GET = handler(async (_req, { ctx }) => {
  const agents = await listAgents(ctx);
  // systemPrompt is omitted from the list representation.
  return ok(agents.map(({ systemPrompt: _omit, ...a }) => ({ ...a, liveBlockers: liveExecutionBlockers(a) })));
});
