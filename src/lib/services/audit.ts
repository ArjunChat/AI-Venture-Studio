import type { AuthContext } from "@/lib/auth/types";
import { asUser, authorize } from "./base";

export interface AuditLog {
  id: string;
  actorName: string | null;
  actorType: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export const AUDIT_ENTITY_TYPES = [
  "opportunity", "evidence", "research_document", "approval", "venture", "agent", "agent_run",
  "cost_event", "spending_limit", "model_pricing", "scoring_framework", "user", "organization", "settings",
];

/** Read-only access. Audit logs cannot be edited or deleted from the application. */
export async function listAuditLogs(
  ctx: AuthContext,
  f: { entityType?: string; entityId?: string; action?: string; q?: string; page?: number; pageSize?: number } = {},
): Promise<{ rows: AuditLog[]; total: number; page: number; pageSize: number }> {
  authorize(ctx, "workspace.read");
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 200);
  const page = Math.max(f.page ?? 1, 1);
  const params: unknown[] = [ctx.orgId];
  const where = ["l.organization_id = $1"];
  const p = (v: unknown) => (params.push(v), `$${params.length}`);
  if (f.entityType && AUDIT_ENTITY_TYPES.includes(f.entityType)) where.push(`l.entity_type = ${p(f.entityType)}`);
  if (f.entityId && /^[0-9a-f-]{36}$/i.test(f.entityId)) where.push(`l.entity_id = ${p(f.entityId)}`);
  if (f.action && /^[a-z_.]{1,60}$/.test(f.action)) where.push(`l.action like ${p(`${f.action}%`)}`);
  if (f.q) where.push(`l.summary ilike ${p(`%${f.q.slice(0, 200).replace(/[\\%_]/g, (m) => `\\${m}`)}%`)}`);
  return asUser(ctx, async (tx) => {
    const total = (await tx.query<{ n: number }>(`select count(*)::int as n from public.audit_logs l where ${where.join(" and ")}`, params))[0].n;
    const rows = await tx.query<AuditLog>(
      `select l.id, coalesce(u.full_name, u.email) as "actorName", l.actor_type as "actorType", l.action, l.entity_type as "entityType",
              l.entity_id as "entityId", l.summary, l.changes, l.metadata, l.created_at as "createdAt"
         from public.audit_logs l left join public.users u on u.id = l.actor_id
        where ${where.join(" and ")} order by l.created_at desc, l.id desc limit ${pageSize} offset ${(page - 1) * pageSize}`,
      params,
    );
    return { rows, total, page, pageSize };
  });
}
