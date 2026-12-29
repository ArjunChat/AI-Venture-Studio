import { handler, ok, readJson } from "@/lib/api/http";
import { recordCommercialEvidence } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok((await recordCommercialEvidence(ctx, id, await readJson(req))) ?? { ok: true }, 201));
