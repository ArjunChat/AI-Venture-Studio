/** Application errors with safe, user-presentable messages. */
export class AppError extends Error {
  constructor(
    message: string,
    readonly code: "forbidden" | "not_found" | "validation" | "conflict" | "unauthenticated" | "rate_limited" | "internal",
    readonly status: number,
    readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const forbidden = (msg = "You do not have permission to perform this action.") => new AppError(msg, "forbidden", 403);
export const notFound = (what = "Record") => new AppError(`${what} not found.`, "not_found", 404);
export const conflict = (msg: string) => new AppError(msg, "conflict", 409);
export const unauthenticated = () => new AppError("Authentication required.", "unauthenticated", 401);
export const validationError = (msg: string, fieldErrors?: Record<string, string[]>) =>
  new AppError(msg, "validation", 422, fieldErrors);

interface PgLikeError {
  code?: string;
  message?: string;
}

/**
 * Normalise any thrown value into an AppError without leaking internals.
 * Database permission/constraint violations raised by our own triggers carry
 * deliberate, safe messages; everything else becomes a generic error.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const pg = err as PgLikeError;
  const msg = typeof pg?.message === "string" ? pg.message : "";
  switch (pg?.code) {
    case "42501": {
      const safe = /append-only|only admins|only an owner|self-approval|requires an approved|approvals must|approvals can only|decision fields|authentication required|verified by the signed-in user|funding application|eligibility|funding source|entity details/.test(msg);
      return forbidden(safe ? capitalise(msg) : undefined);
    }
    case "23505":
      return conflict("A record with these details already exists.");
    case "23503":
      return validationError("A referenced record does not exist or belongs to another organization.");
    case "23514":
      return validationError(/owner|pending/.test(msg) ? capitalise(msg) : "The submitted values violate a data rule.");
    case "22P02":
    case "22007":
    case "22003":
      return validationError("One or more values are malformed.");
  }
  return new AppError("Something went wrong. The error has been logged.", "internal", 500);
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1) + (s.endsWith(".") ? "" : ".");
}
