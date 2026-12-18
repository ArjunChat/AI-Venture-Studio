import { handler, ok } from "@/lib/api/http";
import { getInvocation } from "@/lib/services/ai-intelligence";

/** One AI call with routing, pre-flight, validated output, its attempt chain and its evaluation. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getInvocation(ctx, id)));
