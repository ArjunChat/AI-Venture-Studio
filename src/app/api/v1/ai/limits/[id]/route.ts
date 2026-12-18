import { handler, ok } from "@/lib/api/http";
import { deleteUsageLimit } from "@/lib/services/ai-intelligence";

export const DELETE = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await deleteUsageLimit(ctx, id); return ok({ deleted: true }); });
