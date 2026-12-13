import type { FundingProgram } from "@/lib/services/funding";
import { formatUsd } from "@/lib/utils/format";

export function amountLabel(p: Pick<FundingProgram, "amountMinUsd" | "amountMaxUsd">) {
  if (p.amountMinUsd == null && p.amountMaxUsd == null) return "—";
  if (p.amountMinUsd != null && p.amountMaxUsd != null && p.amountMinUsd !== p.amountMaxUsd) {
    return `${formatUsd(p.amountMinUsd, { compact: true })}–${formatUsd(p.amountMaxUsd, { compact: true })}`;
  }
  return `${p.amountMinUsd == null ? "up to " : ""}${formatUsd(p.amountMaxUsd ?? p.amountMinUsd, { compact: true })}`;
}
