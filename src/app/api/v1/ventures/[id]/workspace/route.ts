import { handler, ok } from "@/lib/api/http";
import { getWorkspaceStatus } from "@/lib/services/execution-infra";

/** Project workspace status: builds, tasks, environment variable names, build runs, evaluations and execution history. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getWorkspaceStatus(ctx, id)));
