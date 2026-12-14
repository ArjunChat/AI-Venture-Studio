import { handler, ok } from "@/lib/api/http";
import { deleteEnvVar } from "@/lib/services/execution-infra";

export const DELETE = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await deleteEnvVar(ctx, id); return ok({ deleted: true }); });
