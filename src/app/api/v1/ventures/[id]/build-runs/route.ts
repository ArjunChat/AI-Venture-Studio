import { handler, ok } from "@/lib/api/http";
import { listBuildRuns, requestBuildRun } from "@/lib/services/execution-infra";

/** Sandbox build runs for this venture. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await listBuildRuns(ctx, id)));

/** Queues a sandbox build run of the current build for a background worker. Nothing runs inside this request. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestBuildRun(ctx, id), 202));
