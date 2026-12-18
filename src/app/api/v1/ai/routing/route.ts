import { handler, ok, readJson } from "@/lib/api/http";
import { routingPreview, saveRoutingRule } from "@/lib/services/ai-intelligence";

/** What the router would choose now for ?task= (no model call is made). */
export const GET = handler(async (req, { ctx }) => ok(await routingPreview(ctx, req.nextUrl.searchParams.get("task") ?? "")));

/** Save the routing rule for a task (admin). */
export const PUT = handler(async (req, { ctx }) => { await saveRoutingRule(ctx, await readJson(req)); return ok({ saved: true }); });
