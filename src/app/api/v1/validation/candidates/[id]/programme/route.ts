import { handler, ok } from "@/lib/api/http";
import { regenerateProgramme } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await regenerateProgramme(ctx, id), 201));
