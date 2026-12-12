import type { z } from "zod";
import { getDb, type Queryable } from "@/lib/db";
import type { AuthContext } from "@/lib/auth/types";
import { can, type Permission } from "@/lib/auth/permissions";
import { forbidden, validationError } from "@/lib/errors";
import { fieldErrorsOf } from "@/lib/validation/schemas";

export type { Queryable };

/** Run fn in an RLS-scoped transaction as the context user. */
export async function asUser<T>(ctx: Pick<AuthContext, "userId" | "email">, fn: (tx: Queryable) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.withUser({ userId: ctx.userId, email: ctx.email }, fn);
}

/** Application-level authorization (RLS remains the backstop). */
export function authorize(ctx: AuthContext, permission: Permission) {
  if (!can(ctx.role, permission)) throw forbidden();
}

export function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw validationError("Please correct the highlighted fields.", fieldErrorsOf(r.error));
  return r.data;
}

export interface AuditEntry {
  action: string; // "<entity>.<verb>", e.g. opportunity.created
  entityType: string;
  entityId?: string | null;
  summary: string;
  changes?: Record<string, { from: unknown; to: unknown }> | null;
  metadata?: Record<string, unknown>;
  actorType?: "user" | "agent" | "system";
}

/** Append an audit record inside the caller's transaction (atomic with the change). */
export async function audit(tx: Queryable, ctx: AuthContext, e: AuditEntry) {
  await tx.query(
    `insert into public.audit_logs (organization_id, actor_id, actor_type, action, entity_type, entity_id, summary, changes, metadata)
     values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb)`,
    [
      ctx.orgId,
      ctx.userId,
      e.actorType ?? "user",
      e.action,
      e.entityType,
      e.entityId ?? null,
      e.summary.slice(0, 1000),
      e.changes ? JSON.stringify(e.changes) : null,
      JSON.stringify(e.metadata ?? {}),
    ],
  );
}

/** Field-level diff for audit records. Long text values are truncated. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>, keys?: string[]) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  const norm = (v: unknown) => {
    if (v instanceof Date) return v.toISOString();
    if (typeof v === "number") return v;
    if (v === undefined) return null;
    if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v)) return Number(v);
    return v;
  };
  const clip = (v: unknown) => (typeof v === "string" && v.length > 300 ? `${v.slice(0, 300)}…` : v);
  for (const k of keys ?? Object.keys(after)) {
    const a = norm(before[k]);
    const b = norm(after[k]);
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = { from: clip(a), to: clip(b) };
  }
  return out;
}

export async function one<T>(tx: Queryable, sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await tx.query<T>(sql, params);
  return rows[0] ?? null;
}

/** Start of the current UTC month (budget periods are calendar months, UTC). */
export function monthStartUtc(d = new Date()): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}
