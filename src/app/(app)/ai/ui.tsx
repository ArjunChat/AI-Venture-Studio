import { Badge } from "@/components/ui/badge";
import { formatUsd } from "@/lib/utils/format";

const STATUS_TONE = { succeeded: "green", failed: "red", refused: "neutral", invalid_output: "amber", reserved: "blue" } as const;

export function InvocationStatus({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status as keyof typeof STATUS_TONE] ?? "neutral"}>{status.replace(/_/g, " ")}</Badge>;
}

/** Estimated, computed and provider-reported costs. Unknown is shown as unknown, never as $0. */
export function CostCell({ row }: { row: { costStatus: string; estimatedCostUsd: number | null; computedCostUsd: number | null; actualCostUsd: number | null } }) {
  const p = (n: number | null) => (n == null ? "—" : formatUsd(n, { precise: true }));
  if (row.costStatus === "none") return <span className="text-xs text-ink-subtle">no call</span>;
  if (row.costStatus === "unknown") return <span className="text-xs text-warning">unknown <span className="text-ink-subtle">(est. {p(row.estimatedCostUsd)})</span></span>;
  return (
    <span className="text-xs text-ink-muted">
      {row.costStatus === "actual" ? `${p(row.actualCostUsd)} reported` : row.costStatus === "computed" ? `${p(row.computedCostUsd)} computed` : `est. ${p(row.estimatedCostUsd)}`}
      {row.costStatus !== "estimated" ? <span className="text-ink-subtle"> · est. {p(row.estimatedCostUsd)}</span> : null}
    </span>
  );
}
