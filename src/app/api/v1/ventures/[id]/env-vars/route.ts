import { handler, ok, readJson } from "@/lib/api/http";
import { listEnvVars, upsertEnvVar } from "@/lib/services/execution-infra";

/** Environment variable NAMES for the venture's project. Values are never accepted or returned. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await listEnvVars(ctx, id)));

/** { name, description?, required?, isSecret? }. A body containing "value" is rejected. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await upsertEnvVar(ctx, id, await readJson(req)), 201));
