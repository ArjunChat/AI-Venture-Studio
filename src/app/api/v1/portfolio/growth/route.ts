import { handler, ok } from "@/lib/api/http";
import { getPortfolioGrowth } from "@/lib/services/gtm";
import { PORTFOLIO_CAVEAT, PORTFOLIO_DIMENSIONS } from "@/lib/gtm/portfolio";

/** Transparent portfolio growth comparison. Does not allocate capital. */
export const GET = handler(async (_req, { ctx }) => ok({ caveat: PORTFOLIO_CAVEAT, dimensions: PORTFOLIO_DIMENSIONS, ventures: await getPortfolioGrowth(ctx) }));
