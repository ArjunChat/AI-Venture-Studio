import { handler, ok } from "@/lib/api/http";
import { requestValidationExperimentApproval } from "@/lib/services/validation";

/** Sends the experiment's gates (contact, publishing, spending, commitments, personal data) to Human Approvals. */
export const POST = handler<{ id: string }>(async (_req, { ctx }, { id }) => ok(await requestValidationExperimentApproval(ctx, id), 201));
