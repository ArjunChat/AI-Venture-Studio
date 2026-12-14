import { handler, ok, readJson } from "@/lib/api/http";
import { attestLaunchItem } from "@/lib/services/venture-execution";

/** Records an attestation in the caller's name: { itemKey, status: "completed" | "not_applicable", note, evidenceUrl? }. Admin and above. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await attestLaunchItem(ctx, id, await readJson(req)), 201));
