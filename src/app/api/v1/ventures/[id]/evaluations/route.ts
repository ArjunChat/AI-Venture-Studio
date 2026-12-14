import { handler, ok, readJson } from "@/lib/api/http";
import { evaluateSubject, listEvaluations } from "@/lib/services/execution-infra";

/** Quality evaluations for this venture. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await listEvaluations(ctx, id)));

/** { subjectType: "deliverable" | "blueprint", subjectId }. Rule-based; starts pending human review. */
export const POST = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await evaluateSubject(ctx, id, await readJson(req)), 201));
