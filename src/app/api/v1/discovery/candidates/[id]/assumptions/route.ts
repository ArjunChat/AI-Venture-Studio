import { handler, ok, readJson } from "@/lib/api/http";
import { setCandidateAssumptions } from "@/lib/services/assessments";

/** A person's assumptions (profile, contract value, company size, share scenarios), labelled as theirs in every output; re-assesses. */
export const PUT = handler<{ id: string }>(async (req, { ctx }, { id }) => ok(await setCandidateAssumptions(ctx, id, await readJson(req))));
