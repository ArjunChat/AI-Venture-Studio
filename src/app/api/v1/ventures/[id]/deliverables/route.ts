import { handler, ok } from "@/lib/api/http";
import { generateProductDeliverables } from "@/lib/services/venture-execution";

/** Generates the product development deliverables (new versions) from the latest blueprint. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await generateProductDeliverables(ctx, id), 201));
