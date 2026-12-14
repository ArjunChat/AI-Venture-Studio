import { handler, ok } from "@/lib/api/http";
import { runChecks } from "@/lib/services/venture-execution";

/** Re-runs the static checks on the current build's artifacts. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await runChecks(ctx, id), 201));
