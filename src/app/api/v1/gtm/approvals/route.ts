import { z } from "zod";
import { handler, ok, readJson } from "@/lib/api/http";
import { parse } from "@/lib/services/base";
import { requestGtmApproval } from "@/lib/services/gtm";

const body = z.object({ kind: z.enum(["channel", "partner", "partner_agreement", "growth"]), id: z.string().uuid() });

/** Requests the approval needed to activate a channel, contact a partner, record a partner agreement or run a growth experiment. */
export const POST = handler(async (req, { ctx }) => {
  const d = parse(body, await readJson(req));
  return ok(await requestGtmApproval(ctx, d.kind, d.id), 201);
});
