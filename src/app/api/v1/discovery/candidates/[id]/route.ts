import { handler, ok } from "@/lib/api/http";
import { getDiscoveryCandidate } from "@/lib/services/discovery";

export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getDiscoveryCandidate(ctx, id)));
