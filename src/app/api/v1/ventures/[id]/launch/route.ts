import { handler, ok } from "@/lib/api/http";
import { assessLaunchReadiness } from "@/lib/services/venture-execution";

/** Assesses launch readiness and saves a new assessment version. Does not launch anything. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await assessLaunchReadiness(ctx, id), 201));
