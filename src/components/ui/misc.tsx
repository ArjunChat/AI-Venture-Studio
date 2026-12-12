import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils/cn";
import { AlertTriangle, Info, CheckCircle2, XCircle } from "lucide-react";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1.5 text-[11px] font-medium uppercase tracking-[0.18em] text-gold-muted">{eyebrow}</p> : null}
        <h1 className="font-display text-[28px] leading-tight tracking-tight text-ink md:text-[32px]">{title}</h1>
        {description ? <p className="mt-1.5 max-w-3xl text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = "default", href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; tone?: "default" | "gold" | "blue" | "violet" | "warning"; href?: string }) {
  const accent = { default: "text-ink-subtle", gold: "text-gold", blue: "text-blue", violet: "text-violet", warning: "text-warning" }[tone];
  const body = (
    <div className={cn("group h-full rounded-[var(--radius-card)] border border-line bg-surface/80 p-4 transition-colors", href && "hover:border-line-strong hover:bg-surface-2/60")}>
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        {icon ? <span className={cn("[&_svg]:size-4", accent)}>{icon}</span> : null}
      </div>
      <p className="tabular mt-3 text-2xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-1 text-xs text-ink-subtle">{hint}</p> : null}
    </div>
  );
  return href ? <Link href={href} className="block h-full">{body}</Link> : body;
}

export function EmptyState({ icon, title, description, action, className }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-dashed border-line-strong px-6 py-12 text-center", className)}>
      {icon ? <div className="mb-3 rounded-xl border border-line bg-surface-2 p-3 text-ink-subtle [&_svg]:size-5">{icon}</div> : null}
      <p className="text-sm font-medium text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-subtle">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Callout({ tone = "info", title, children, className }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children?: React.ReactNode; className?: string }) {
  const styles = {
    info: ["border-blue/25 bg-blue/[0.06]", "text-blue", Info],
    warning: ["border-warning/25 bg-warning/[0.06]", "text-warning", AlertTriangle],
    danger: ["border-danger/25 bg-danger/[0.06]", "text-danger", XCircle],
    success: ["border-positive/25 bg-positive/[0.06]", "text-positive", CheckCircle2],
  } as const;
  const [box, iconColor, Icon] = styles[tone];
  return (
    <div className={cn("flex gap-3 rounded-xl border px-4 py-3 text-sm", box, className)} role={tone === "danger" ? "alert" : undefined}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconColor)} />
      <div className="min-w-0 text-ink-muted">
        {title ? <p className="font-medium text-ink">{title}</p> : null}
        {children ? <div className={cn(title && "mt-0.5", "text-xs leading-relaxed")}>{children}</div> : null}
      </div>
    </div>
  );
}

export function Progress({ value, tone = "blue", className }: { value: number; tone?: "blue" | "gold" | "warning" | "danger" | "positive" | "violet"; className?: string }) {
  const color = { blue: "bg-blue", gold: "bg-gold", warning: "bg-warning", danger: "bg-danger", positive: "bg-positive", violet: "bg-violet" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function KeyValue({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-ink-subtle">{label}</dt>
      <dd className="mt-1 text-sm text-ink break-words">{children}</dd>
    </div>
  );
}

export function TextBlock({ text, empty = "Not recorded." }: { text: string | null | undefined; empty?: string }) {
  if (!text) return <span className="text-ink-subtle italic">{empty}</span>;
  return <span className="whitespace-pre-wrap leading-relaxed text-ink-muted">{text}</span>;
}

export function TabNav({ tabs, active }: { tabs: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <nav className="-mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-line px-1" aria-label="Sections">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          scroll={false}
          className={cn(
            "relative whitespace-nowrap px-3 py-2.5 text-sm transition-colors",
            t.key === active ? "text-ink after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:rounded-full after:bg-blue" : "text-ink-subtle hover:text-ink-muted",
          )}
          aria-current={t.key === active ? "page" : undefined}
        >
          {t.label}
          {t.count != null ? <span className="tabular ml-1.5 rounded bg-surface-2 px-1.5 py-px text-[10px] text-ink-subtle">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
