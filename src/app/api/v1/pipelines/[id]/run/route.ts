import { handler, ok } from "@/lib/api/http";
import { runPipeline } from "@/lib/services/venture-execution";

/** Advances a pipeline: runs every ready job and every due retry in dependency order. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await runPipeline(ctx, id)));
