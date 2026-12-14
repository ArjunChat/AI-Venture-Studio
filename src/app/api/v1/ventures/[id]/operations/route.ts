import { handler, ok } from "@/lib/api/http";
import { generateOperations } from "@/lib/services/venture-execution";

/** Drafts the business operations documents (new versions) from the latest blueprint. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await generateOperations(ctx, id), 201));
