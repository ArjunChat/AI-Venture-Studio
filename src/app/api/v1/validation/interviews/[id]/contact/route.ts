import { handler, ok } from "@/lib/api/http";
import { deleteInterviewContact, getInterviewContact } from "@/lib/services/validation";

/** Admin only: an interviewee's contact details (stored separately, with consent). Reads are audited. */
export const GET = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await getInterviewContact(ctx, id)));
export const DELETE = handler<{ id: string }>(async (_req, { ctx }, { id }) => { await deleteInterviewContact(ctx, id); return ok({ deleted: true }); });
