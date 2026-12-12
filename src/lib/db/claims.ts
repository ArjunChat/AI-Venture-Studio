import type { Queryable, UserClaims } from "./types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Applies Supabase-compatible JWT claims and drops to the `authenticated` role. */
export async function applyUserClaims(tx: Queryable, claims: UserClaims) {
  if (!UUID_RE.test(claims.userId)) throw new Error("Invalid user id for database context");
  const payload = JSON.stringify({ sub: claims.userId, role: "authenticated", email: claims.email ?? null });
  await tx.query("select set_config('request.jwt.claims', $1, true)", [payload]);
  await tx.query("set local role authenticated");
}
