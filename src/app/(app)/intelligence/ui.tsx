import type { AuthContext } from "@/lib/auth/types";
import { listOpportunities } from "@/lib/services/opportunities";
import { listVentures } from "@/lib/services/ventures";
import { Badge } from "@/components/ui/badge";
import { TabNav } from "@/components/ui/misc";
import type { Tone } from "@/lib/domain/constants";
import type { SubjectOption } from "./forms";

export const INTEL_TABS = [
  { key: "overview", label: "Dashboard", href: "/intelligence" },
  { key: "competitors", label: "Competitors", href: "/intelligence/competitors" },
  { key: "problems", label: "Customer problems", href: "/intelligence/problems" },
  { key: "decisions", label: "Recommendations", href: "/intelligence/decisions" },
  { key: "portfolio", label: "Portfolio intelligence", href: "/intelligence/portfolio" },
  { key: "knowledge", label: "Knowledge", href: "/intelligence/knowledge" },
] as const;

export function IntelTabs({ active }: { active: (typeof INTEL_TABS)[number]["key"] }) {
  return <TabNav tabs={INTEL_TABS.map((t) => ({ ...t }))} active={active} />;
}

export async function subjectOptions(ctx: AuthContext): Promise<{ opportunities: SubjectOption[]; ventures: SubjectOption[]; all: SubjectOption[] }> {
  const opps = await listOpportunities(ctx, {});
  const vens = await listVentures(ctx);
  const opportunities = opps.map((o) => ({ value: `opportunity:${o.id}`, label: o.title }));
  const ventures = vens.map((x) => ({ value: `venture:${x.id}`, label: x.name }));
  return { opportunities, ventures, all: [...opportunities, ...ventures] };
}

const STATUS_TONES: Record<string, Tone> = {
  queued: "slate", running: "blue", completed: "green", partial: "amber", failed: "red", cancelled: "neutral",
  pending_review: "gold", accepted: "green", rejected: "red", superseded: "neutral",
  retrieved: "green", skipped: "amber", error: "red",
  done: "green", todo: "neutral", blocked: "amber",
  validated: "green", invalidated: "red", partially_validated: "amber", unvalidated: "neutral", draft: "slate", retired: "neutral",
};
export const human = (s: string) => s.replace(/_/g, " ");
export function StatusBadge({ s }: { s: string }) {
  return <Badge tone={STATUS_TONES[s] ?? "neutral"}>{human(s)}</Badge>;
}
export function ModeBadge({ mode }: { mode: string }) {
  if (mode === "simulated") return <Badge tone="amber">SIMULATED — not real research</Badge>;
  if (mode === "web") return <Badge tone="blue">listed URLs</Badge>;
  return <Badge tone="violet">internal evidence</Badge>;
}
export function StanceBadge({ s }: { s: string }) {
  return <Badge tone={s === "supporting" ? "green" : s === "contradicting" ? "red" : "neutral"}>{s}</Badge>;
}
