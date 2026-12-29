import { handler, ok, readJson } from "@/lib/api/http";
import { createValidationExperiment } from "@/lib/services/validation";

export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok((await createValidationExperiment(ctx, id, await readJson(req))) ?? { ok: true }, 201));
