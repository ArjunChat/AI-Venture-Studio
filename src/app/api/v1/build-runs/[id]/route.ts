import { handler, ok } from "@/lib/api/http";
import { getBuildRun } from "@/lib/services/execution-infra";

/** One sandbox build run: commands, exit codes, capped and redacted output, test summary, quality evaluation. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getBuildRun(ctx, id)));
