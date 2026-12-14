import { handler, ok } from "@/lib/api/http";
import { acceptDeliverable } from "@/lib/services/venture-execution";

/** Accepts a draft deliverable in the caller's name. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await acceptDeliverable(ctx, id); return ok({ accepted: true }); });
