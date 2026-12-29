import { handler, ok, readJson } from "@/lib/api/http";
import { decideValidation } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok((await decideValidation(ctx, id, await readJson(req))) ?? { ok: true }, 200));
