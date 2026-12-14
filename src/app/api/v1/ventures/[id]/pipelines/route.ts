import { handler, ok, readJson } from "@/lib/api/http";
import { runPipeline, startPipeline } from "@/lib/services/venture-execution";

/**
 * Queues the execution pipeline: { executor?: "rule_based" | "live_model", approvalSteps?: string[], dispatch?: "request" | "worker", run?: boolean }.
 * With run (default true) a request-dispatched pipeline is advanced immediately; a worker-dispatched one waits for a
 * background worker. Live model execution is always refused under the $0 limit.
 */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => {
  const body = (req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {}) as Record<string, unknown> | null;
  const { run = true, ...rest } = body ?? {};
  const { pipelineId } = await startPipeline(ctx, id, rest);
  return ok(run === false || rest.dispatch === "worker" ? { pipelineId } : { pipelineId, ...(await runPipeline(ctx, pipelineId)) }, 201);
});
