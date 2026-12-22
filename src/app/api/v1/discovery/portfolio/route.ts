import { handler, ok } from "@/lib/api/http";
import { getPortfolio } from "@/lib/services/assessments";

/** The ranked portfolio of open discovery candidates. Duplicates are hidden; weak and rejected tiers only with ?includeWeak=1. Reads only. */
export const GET = handler(async (req, { ctx }) => ok(await getPortfolio(ctx, { includeWeak: new URL(req.url).searchParams.get("includeWeak") === "1" })));
