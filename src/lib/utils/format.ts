const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const usdCompact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 });
const num = new Intl.NumberFormat("en-US");

export function formatUsd(v: number | null | undefined, opts: { compact?: boolean; precise?: boolean } = {}): string {
  if (v == null || Number.isNaN(v)) return "—";
  if (opts.compact && Math.abs(v) >= 10_000) return usdCompact.format(v);
  if (opts.precise && Math.abs(v) < 1 && v !== 0) return `$${v.toFixed(4)}`;
  return usd.format(v);
}

export function formatNumber(v: number | null | undefined): string {
  if (v == null || Number.isNaN(v)) return "—";
  return num.format(v);
}

export function formatPct(v: number | null | undefined, digits = 0): string {
  if (v == null || Number.isNaN(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

function toDate(d: Date | string | null | undefined): Date | null {
  if (!d) return null;
  const x = d instanceof Date ? d : new Date(d);
  return Number.isNaN(x.getTime()) ? null : x;
}

/** For timestamps. */
export function formatDateTime(d: Date | string | null | undefined): string {
  const x = toDate(d);
  if (!x) return "—";
  return x.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
}

/** For timestamps and YYYY-MM-DD dates (rendered in UTC to avoid day shifts). */
export function formatDate(d: Date | string | null | undefined): string {
  const x = typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00Z`) : toDate(d);
  if (!x) return "—";
  return x.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function timeAgo(d: Date | string | null | undefined, now = Date.now()): string {
  const x = toDate(d);
  if (!x) return "—";
  const s = Math.round((now - x.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(x);
}

export function truncate(s: string | null | undefined, n: number): string {
  if (!s) return "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
