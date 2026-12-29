"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Activity, Bot, Radar, ClipboardCheck, FileSearch, Gauge, History, LayoutDashboard, Library, Menu, Settings, Briefcase,
  KanbanSquare, Wallet, X, type LucideIcon,
  Landmark, ServerCog, BrainCircuit, Telescope, FlaskConical,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Wordmark } from "@/components/brand/logo";
import { NAV_GROUPS, type NavIcon } from "./nav";

const ICONS: Record<NavIcon, LucideIcon> = {
  overview: LayoutDashboard, pipeline: KanbanSquare, research: FileSearch, evidence: Library, scoring: Gauge,
  portfolio: Briefcase, agents: Bot, runs: History, operations: ServerCog, approvals: ClipboardCheck, finance: Wallet, funding: Landmark, audit: Activity, settings: Settings, intelligence: Radar, ai: BrainCircuit, discovery: Telescope, validation: FlaskConical,
};

function NavList({ badges, onNavigate }: { badges: Record<string, number>; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <nav className="space-y-6" aria-label="Main">
      {NAV_GROUPS.map((g) => (
        <div key={g.label}>
          <p className="mb-2 px-3 text-[10px] font-medium uppercase tracking-[0.16em] text-ink-subtle/80">{g.label}</p>
          <ul className="space-y-0.5">
            {g.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = isActive(item.href);
              const badge = item.badgeKey ? badges[item.badgeKey] : 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors",
                      active ? "bg-surface-2 text-ink shadow-[inset_2px_0_0_0_var(--color-blue)]" : "text-ink-muted hover:bg-surface-2/60 hover:text-ink",
                    )}
                  >
                    <Icon className={cn("size-4 shrink-0", active ? "text-blue" : "text-ink-subtle group-hover:text-ink-muted")} />
                    <span className="flex-1 truncate">{item.label}</span>
                    {badge > 0 ? <span className="tabular rounded-md bg-gold/15 px-1.5 py-px text-[10px] font-semibold text-gold">{badge}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Sidebar({ badges, footer }: { badges: Record<string, number>; footer: React.ReactNode }) {
  // The drawer is open only for the path it was opened on, so navigating closes it.
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (v: boolean) => setOpenOn(v ? pathname : null);

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface/70 backdrop-blur lg:flex">
        <div className="flex h-16 items-center px-5"><Link href="/"><Wordmark /></Link></div>
        <div className="flex-1 overflow-y-auto px-3 pb-6 pt-2"><NavList badges={badges} /></div>
        <div className="border-t border-line p-3">{footer}</div>
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
        <Link href="/"><Wordmark /></Link>
        <button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 text-ink-muted hover:bg-surface-2" aria-label="Open navigation">
          <Menu className="size-5" />
        </button>
      </div>

      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col border-r border-line bg-surface">
            <div className="flex h-14 items-center justify-between px-4">
              <Wordmark />
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg p-2 text-ink-muted hover:bg-surface-2" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-6"><NavList badges={badges} onNavigate={() => setOpen(false)} /></div>
            <div className="border-t border-line p-3">{footer}</div>
          </div>
        </div>
      ) : null}
    </>
  );
}
