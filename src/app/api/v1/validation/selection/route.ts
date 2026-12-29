import { handler, ok, readJson } from "@/lib/api/http";
import { getSelectionRun, runSelection } from "@/lib/services/validation";

/** The latest comparison: shortlist, side-by-side scores and a pilot recommendation or "none ready". */
export const GET = handler(async (req, { ctx }) => ok(await getSelectionRun(ctx, req.nextUrl.searchParams.get("id"))));
/** Runs a comparison and stores it as a proposal. */
export const POST = handler(async (req, { ctx }) => ok(await runSelection(ctx, req.headers.get("content-type")?.includes("application/json") ? await readJson(req) : {}), 201));
