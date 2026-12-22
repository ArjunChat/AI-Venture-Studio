import { handler, ok } from "@/lib/api/http";
import { getLearning } from "@/lib/services/assessments";

/** Recorded outcomes by tier and source, and ranking calibrations with their measured impact. Reads only. */
export const GET = handler(async (_req, { ctx }) => ok(await getLearning(ctx)));
