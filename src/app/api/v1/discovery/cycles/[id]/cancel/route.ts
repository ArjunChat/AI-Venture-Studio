import { handler, ok } from "@/lib/api/http";
import { cancelCycle } from "@/lib/services/discovery";

export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await cancelCycle(ctx, id)));
