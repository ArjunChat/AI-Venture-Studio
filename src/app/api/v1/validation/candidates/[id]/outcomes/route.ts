import { handler, ok, readJson } from "@/lib/api/http";
import { recordValidationOutcome } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok((await recordValidationOutcome(ctx, id, await readJson(req))) ?? { ok: true }, 201));
