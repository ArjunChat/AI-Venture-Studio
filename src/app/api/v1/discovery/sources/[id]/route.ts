import { handler, ok, readJson } from "@/lib/api/http";
import { deleteSource, updateSource } from "@/lib/services/discovery";

export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await updateSource(ctx, id, await readJson(req))));
export const DELETE = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await deleteSource(ctx, id)));
