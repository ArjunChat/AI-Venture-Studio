import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/domain/constants";

const JOB_TONES: Record<string, Tone> = {
  pending: "slate", ready: "blue", running: "blue", retry_scheduled: "amber", awaiting_approval: "violet", blocked: "red",
  succeeded: "green", failed: "red", dead_letter: "red", cancelled: "neutral", skipped: "neutral",
  queued: "slate", passed: "green", timed_out: "red", error: "red", refused: "amber",
  allowed: "green", pending_review: "amber", accepted: "green", needs_revision: "amber", rejected: "red",
  active: "green", draining: "amber", stopped: "neutral", lost: "red",
};
export const label = (s: string) => s.replace(/_/g, " ");
export function StateBadge({ s }: { s: string }) {
  return <Badge tone={JOB_TONES[s] ?? "slate"} dot>{label(s)}</Badge>;
}
export const ms = (n: number | null | undefined) => (n == null ? "—" : n < 1000 ? `${n} ms` : `${(n / 1000).toFixed(1)} s`);
export const pctOf = (n: number | null | undefined) => (n == null ? "—" : `${Math.round(n * 100)}%`);
