import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";
import {
  AGENT_IMPLEMENTATION_STATUSES, AGENT_RUN_STATUSES, APPROVAL_STATUSES, ASSUMPTION_STATUSES, CONFIDENCE_LEVELS, EVIDENCE_STATUSES,
  OPPORTUNITY_STAGES, RESEARCH_DOC_STATUSES, RISK_LEVELS, VENTURE_STATUSES, optionLabel, optionTone,
} from "@/lib/domain/constants";

type Opts = readonly { value: string; label: string; tone?: string }[];
const make = (opts: Opts, dot = true) =>
  function StatusBadge({ value, className }: { value: string | null | undefined; className?: string }) {
    return <Badge tone={optionTone(opts, value)} dot={dot} className={className}>{optionLabel(opts, value)}</Badge>;
  };

export const StageBadge = make(OPPORTUNITY_STAGES);
export const VentureStatusBadge = make(VENTURE_STATUSES);
export const ApprovalStatusBadge = make(APPROVAL_STATUSES);
export const EvidenceStatusBadge = make(EVIDENCE_STATUSES, false);
export const AssumptionStatusBadge = make(ASSUMPTION_STATUSES);
export const RunStatusBadge = make(AGENT_RUN_STATUSES);
export const DocStatusBadge = make(RESEARCH_DOC_STATUSES);
export const ImplementationBadge = make(AGENT_IMPLEMENTATION_STATUSES, false);

export function RiskBadge({ value }: { value: string }) {
  return <Badge tone={optionTone(RISK_LEVELS, value)}>{optionLabel(RISK_LEVELS, value)} risk</Badge>;
}

export function ConfidenceBadge({ value }: { value: string }) {
  return <Badge tone={optionTone(CONFIDENCE_LEVELS, value)}>{optionLabel(CONFIDENCE_LEVELS, value)} confidence</Badge>;
}

/** Score display: always shows the scale and marks provisional (incomplete) scores. */
export function ScorePill({ score, scored, total, className }: { score: number | null; scored?: number; total?: number; className?: string }) {
  if (score == null) return <span className={cn("text-xs text-ink-subtle", className)}>Not scored</span>;
  const provisional = scored != null && total != null && scored < total;
  const color = score >= 7 ? "text-positive" : score >= 5 ? "text-gold" : "text-danger";
  return (
    <span className={cn("inline-flex items-baseline gap-1 tabular", className)} title={provisional ? `Provisional: ${scored}/${total} dimensions scored` : "All dimensions scored"}>
      <span className={cn("text-sm font-semibold", color)}>{score.toFixed(1)}</span>
      <span className="text-[10px] text-ink-subtle">/10{provisional ? ` · ${scored}/${total}` : ""}</span>
    </span>
  );
}
