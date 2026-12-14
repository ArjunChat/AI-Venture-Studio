import { z } from "zod";
import { handler, ok, readJson } from "@/lib/api/http";
import { parse } from "@/lib/services/base";
import { runGtmAgent } from "@/lib/services/gtm";

const body = z.object({ persist: z.boolean().optional() }).default({});

/** Runs a GTM agent in rule-based mode: no model call, no web research, $0. persist:false returns the draft without saving. */
export const POST = handler<{ id: string; key: string }>(async (req, { ctx }, { id, key }) => {
  const hasBody = (req.headers.get("content-length") ?? "0") !== "0";
  const opts = parse(body, hasBody ? await readJson(req) : {});
  return ok(await runGtmAgent(ctx, id, key, opts), 201);
});
