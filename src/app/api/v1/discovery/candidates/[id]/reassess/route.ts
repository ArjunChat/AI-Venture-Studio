import { handler, ok } from "@/lib/api/http";
import { reassessCandidate } from "@/lib/services/assessments";

/** Queues a re-assessment on the background worker (analyst+). Public data only; $0. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await reassessCandidate(ctx, id), 202));
