import { handler, ok } from "@/lib/api/http";
import { verifyCommercialEvidence } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await verifyCommercialEvidence(ctx, id); return ok({ verified: true }); });
