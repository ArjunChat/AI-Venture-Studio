import { handler, ok } from "@/lib/api/http";
import { getDiscoveryOverview } from "@/lib/services/discovery";

/** The command center state: worker, sources, cycles, signals, candidates. Reads only. */
export const GET = handler(async (_req, { ctx }) => ok(await getDiscoveryOverview(ctx)));
