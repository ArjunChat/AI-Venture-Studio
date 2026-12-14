import { handler, ok, readJson } from "@/lib/api/http";
import { recordExternalTestRun } from "@/lib/services/venture-execution";

/** Records the result of a test run executed outside VentureOS: { status: "passed" | "failed", externalRef?, notes? }. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await recordExternalTestRun(ctx, id, await readJson(req)), 201));
