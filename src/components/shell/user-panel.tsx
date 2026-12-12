import { LogOut } from "lucide-react";
import { signOutAction, switchOrganizationAction } from "@/app/(auth)/actions";
import { optionLabel, ROLES } from "@/lib/domain/constants";
import type { AuthContext, Membership } from "@/lib/auth/types";

export function UserPanel({ ctx, memberships }: { ctx: AuthContext; memberships: Membership[] }) {
  const initials = (ctx.fullName ?? ctx.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <div className="space-y-2">
      {memberships.length > 1 ? (
        <form action={switchOrganizationAction} className="flex gap-2">
          <select name="orgId" defaultValue={ctx.orgId} className="h-8 flex-1 rounded-md border border-line-strong bg-canvas px-2 text-xs text-ink" aria-label="Switch organization">
            {memberships.map((m) => <option key={m.orgId} value={m.orgId}>{m.orgName}</option>)}
          </select>
          <button className="rounded-md border border-line-strong px-2 text-xs text-ink-muted hover:text-ink">Switch</button>
        </form>
      ) : null}
      <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
        <div className="flex size-8 shrink-0 items-center justify-center rounded-full border border-gold/30 bg-gold/10 text-[11px] font-semibold text-gold">{initials || "U"}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink">{ctx.fullName ?? ctx.email}</p>
          <p className="truncate text-[11px] text-ink-subtle">{ctx.orgName} · {optionLabel(ROLES, ctx.role)}</p>
        </div>
        <form action={signOutAction}>
          <button className="rounded-md p-1.5 text-ink-subtle hover:bg-surface-2 hover:text-ink" aria-label="Sign out" title="Sign out">
            <LogOut className="size-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
