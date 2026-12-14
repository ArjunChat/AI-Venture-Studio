import { z } from "zod";
import { handler, ok, readJson } from "@/lib/api/http";
import { validationError } from "@/lib/errors";
import { getResearchSettings, setWebRetrieval } from "@/lib/services/research";

export const GET = handler(async (_req, { ctx }) => ok(await getResearchSettings(ctx)));

/** Admin only: enable or disable fetching of person-listed URLs (robots.txt, rate and size limits; no search API). */
export const PUT = handler(async (req, { ctx }) => {
  const body = z.object({ webRetrieval: z.boolean() }).safeParse(await readJson(req));
  if (!body.success) throw validationError("webRetrieval must be true or false.", { webRetrieval: ["Required boolean"] });
  await setWebRetrieval(ctx, body.data.webRetrieval);
  return ok(await getResearchSettings(ctx));
});
