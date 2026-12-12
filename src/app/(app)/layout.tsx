import { requireAuth, getSessionUser, listMemberships } from "@/lib/auth/current";
import { asUser } from "@/lib/services/base";
import { Sidebar } from "@/components/shell/sidebar";
import { UserPanel } from "@/components/shell/user-panel";
import { getEnv } from "@/lib/config/env";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAuth();
  const user = (await getSessionUser())!;
  const memberships = await listMemberships(user);
  const pending = await asUser(ctx, (tx) =>
    tx.query<{ n: number }>(`select count(*)::int as n from public.approvals where organization_id = $1 and status = 'pending'`, [ctx.orgId]),
  );
  const env = getEnv();
  return (
    <div className="app-backdrop min-h-screen">
      <Sidebar badges={{ pendingApprovals: pending[0]?.n ?? 0 }} footer={<UserPanel ctx={ctx} memberships={memberships} />} />
      <div className="lg:pl-64">
        {env.databaseMode === "pglite" ? (
          <div className="border-b border-line bg-surface/60 px-4 py-1.5 text-center text-[11px] text-ink-subtle lg:px-8">
            Local development mode — embedded database, local authentication. Not connected to Supabase.
          </div>
        ) : null}
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
