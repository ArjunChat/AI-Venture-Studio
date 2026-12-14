import { handler, ok } from "@/lib/api/http";
import { getVentureExecution } from "@/lib/services/venture-execution";

/** The venture's execution workspace: eligibility, blueprint, deliverables, MVP project, checks, launch readiness and the latest pipeline. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getVentureExecution(ctx, id)));
