import { handler, ok, readJson } from "@/lib/api/http";
import { preflightAgentRun } from "@/lib/services/ai-controls";

/**
 * Pre-flight check for a live model call: { inputTokens, maxOutputTokens?, runId? }.
 * The agent runtime MUST call this immediately before every model call and
 * proceed only when `decision` is "allowed". Every check is audited.
 * `key` may be the agent's key or id.
 */
export const POST = handler<{ key: string }>(async (req, { ctx }, { key }) => {
  return ok(await preflightAgentRun(ctx, key, await readJson(req)));
});
