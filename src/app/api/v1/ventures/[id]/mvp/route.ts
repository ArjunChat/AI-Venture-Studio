import { handler, ok } from "@/lib/api/http";
import { buildMvp } from "@/lib/services/venture-execution";

/** Generates the implementation package (artifacts, tasks, static checks). Nothing is compiled, run or deployed. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await buildMvp(ctx, id), 201));
