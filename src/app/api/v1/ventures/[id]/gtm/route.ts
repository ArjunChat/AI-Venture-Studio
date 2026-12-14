import { handler, ok, readJson } from "@/lib/api/http";
import { getVentureGtm, saveGtmPlan } from "@/lib/services/gtm";

/** The venture's GTM & revenue workspace: plan, reviews, channels, partners, revenue models (projections), growth experiments. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getVentureGtm(ctx, id)));

/** Saves any subset of the GTM plan: businessModel, customer, strategy, funnel, kpis. */
export const PATCH = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await saveGtmPlan(ctx, id, await readJson(req))));
