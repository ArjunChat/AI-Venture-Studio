import "server-only";
import { toAppError } from "@/lib/errors";

export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
  fieldErrors?: Record<string, string[]>;
  /** Submitted values echoed back so forms keep user input after an error. */
  values?: Record<string, unknown>;
  /** Changes on every submission so forms can remount with echoed values. */
  nonce?: number;
}

/**
 * Runs a mutation and converts failures into a serialisable ActionState.
 * Never leaks internal error details; unexpected errors are logged server-side
 * (without request payloads, which may contain sensitive data).
 */
export async function attempt(fn: () => Promise<unknown>, values?: Record<string, unknown>): Promise<ActionState> {
  try {
    await fn();
    return { ok: true, nonce: Date.now() };
  } catch (err) {
    const e = toAppError(err);
    if (e.code === "internal") console.error("[action] unexpected error:", err instanceof Error ? err.message : err);
    return { ok: false, error: e.message, fieldErrors: e.fieldErrors, values, nonce: Date.now() };
  }
}
