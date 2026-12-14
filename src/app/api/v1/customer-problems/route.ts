import { handler, ok, readJson } from "@/lib/api/http";
import { listProblems, saveProblem } from "@/lib/services/market-intel";

export const GET = handler(async (req, { ctx }) => ok(await listProblems(ctx, { subjectId: req.nextUrl.searchParams.get("subjectId") ?? undefined })));
export const POST = handler(async (req, { ctx }) => ok(await saveProblem(ctx, null, await readJson(req)), 201));
