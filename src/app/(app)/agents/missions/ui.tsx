import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/domain/constants";

const TONES: Record<string, Tone> = {
  queued: "slate", running: "blue", awaiting_children: "violet", succeeded: "green", escalated: "gold", failed: "red", cancelled: "neutral",
  ok: "green", skipped: "neutral", refused: "amber",
};
export function MissionStatus({ status }: { status: string }) {
  return <Badge tone={TONES[status] ?? "neutral"} dot>{status.replace(/_/g, " ")}</Badge>;
}
