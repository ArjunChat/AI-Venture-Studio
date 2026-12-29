import { handler, ok, readJson } from "@/lib/api/http";
import { getValidationWorkspace, startValidation } from "@/lib/services/validation";

/** Dashboard counts and the candidates in validation. */
export const GET = handler(async (_req, { ctx }) => ok(await getValidationWorkspace(ctx)));
/** Start validation: { candidateId, reason }. Prepares the programme; contacts no one. */
export const POST = handler(async (req, { ctx }) => { const b = (await readJson(req)) as { candidateId?: string }; return ok(await startValidation(ctx, String(b?.candidateId ?? ""), b), 201); });
