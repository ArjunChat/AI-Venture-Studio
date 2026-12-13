import type { AuthContext } from "@/lib/auth/types";
import { getEnv } from "@/lib/config/env";
import { orgSettingsSchema } from "@/lib/validation/schemas";
import { asUser, audit, authorize, one, parse } from "./base";

export interface OrgSettings {
  name: string;
  slug: string;
  allowSelfApproval: boolean;
}

export async function getOrgSettings(ctx: AuthContext): Promise<OrgSettings> {
  authorize(ctx, "workspace.read");
  return asUser(ctx, async (tx) => {
    const o = await one<{ name: string; slug: string }>(tx, `select name, slug from public.organizations where id = $1`, [ctx.orgId]);
    const s = await one<{ value: unknown }>(tx, `select value from public.system_settings where organization_id = $1 and key = 'approvals.allow_self_approval'`, [ctx.orgId]);
    return { name: o!.name, slug: o!.slug, allowSelfApproval: s ? s.value !== false : true };
  });
}

export async function updateOrgSettings(ctx: AuthContext, input: unknown) {
  authorize(ctx, "settings.manage");
  const d = parse(orgSettingsSchema, input);
  await asUser(ctx, async (tx) => {
    const before = await getOrgSettingsTx(tx, ctx.orgId);
    await tx.query(`update public.organizations set name = $2 where id = $1`, [ctx.orgId, d.name]);
    await tx.query(
      `insert into public.system_settings (organization_id, key, value, updated_by) values ($1, 'approvals.allow_self_approval', $2::jsonb, $3)
       on conflict (organization_id, key) do update set value = excluded.value, updated_by = excluded.updated_by`,
      [ctx.orgId, JSON.stringify(d.allowSelfApproval), ctx.userId],
    );
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (before.name !== d.name) changes.name = { from: before.name, to: d.name };
    if (before.allowSelfApproval !== d.allowSelfApproval) changes.allowSelfApproval = { from: before.allowSelfApproval, to: d.allowSelfApproval };
    if (Object.keys(changes).length) await audit(tx, ctx, { action: "settings.updated", entityType: "settings", entityId: ctx.orgId, summary: `Updated organization settings (${Object.keys(changes).join(", ")})`, changes });
  });
}

async function getOrgSettingsTx(tx: import("./base").Queryable, orgId: string) {
  const o = await one<{ name: string }>(tx, `select name from public.organizations where id = $1`, [orgId]);
  const s = await one<{ value: unknown }>(tx, `select value from public.system_settings where organization_id = $1 and key = 'approvals.allow_self_approval'`, [orgId]);
  return { name: o!.name, allowSelfApproval: s ? s.value !== false : true };
}

export interface IntegrationStatus {
  provider: string;
  label: string;
  purpose: string;
  status: "connected" | "configured" | "not_configured" | "planned";
  detail: string;
}

/**
 * Integration status derived from server configuration. Reports only whether
 * variables are present — never their values. "configured" means credentials
 * exist; it does not claim the integration is exercised by any feature.
 */
export function getIntegrationStatuses(dbKind: "pglite" | "postgres"): IntegrationStatus[] {
  const env = getEnv();
  return [
    {
      provider: "database", label: "Database", purpose: "System of record",
      status: "connected",
      detail: dbKind === "pglite" ? `Local embedded PostgreSQL (PGlite) at ${env.PGLITE_DATA_DIR}. Development only.` : "PostgreSQL via DATABASE_URL (Supabase or compatible).",
    },
    {
      provider: "supabase", label: "Supabase Auth", purpose: "Authentication",
      status: env.authMode === "supabase" ? "configured" : "not_configured",
      detail: env.authMode === "supabase" ? "Supabase Auth active (NEXT_PUBLIC_SUPABASE_URL and the publishable key set)." : "Using local email/password auth. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and DATABASE_URL to switch.",
    },
    { provider: "openai", label: "OpenAI", purpose: "Model provider", status: env.OPENAI_API_KEY ? "configured" : "not_configured", detail: env.OPENAI_API_KEY ? "API key present. No agent calls it yet (Phase 1)." : "OPENAI_API_KEY not set." },
    { provider: "anthropic", label: "Anthropic", purpose: "Model provider", status: env.ANTHROPIC_API_KEY ? "configured" : "not_configured", detail: env.ANTHROPIC_API_KEY ? "API key present. No agent calls it yet (Phase 1)." : "ANTHROPIC_API_KEY not set." },
    { provider: "langgraph", label: "LangGraph runtime", purpose: "Agent orchestration", status: env.LANGGRAPH_SERVICE_URL ? "configured" : "planned", detail: env.LANGGRAPH_SERVICE_URL ? "Service URL set. Runs are reported via POST /api/v1/agent-runs." : "Python service scaffold in services/agent-runtime. Not deployed." },
    { provider: "n8n", label: "n8n", purpose: "External workflows", status: env.N8N_WEBHOOK_BASE_URL ? "configured" : "planned", detail: env.N8N_WEBHOOK_BASE_URL ? "Webhook base URL set. No workflows are triggered in Phase 1." : "Planned for Phase 2." },
    { provider: "langfuse", label: "Langfuse", purpose: "LLM observability", status: env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY ? "configured" : "planned", detail: env.LANGFUSE_PUBLIC_KEY ? "Keys present. Tracing not yet emitted." : "Planned alongside live agent execution." },
  ];
}
