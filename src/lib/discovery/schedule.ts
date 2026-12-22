/**
 * Discovery scheduling rules (pure). The worker applies them; nothing here
 * runs on its own. A source is only "continuously" monitored while a worker
 * process is running and heartbeating — the UI says so from the heartbeat,
 * never from these rules.
 */
import { connector } from "./connectors";

export type SourceHealth = "unknown" | "healthy" | "degraded" | "failing" | "paused";

export interface SourceScheduleState {
  enabled: boolean;
  cadenceMinutes: number;
  nextRunAt: Date | null;
  consecutiveFailures: number;
  health: SourceHealth;
}

/** Failures before a source is paused automatically (a person re-enables it). */
export const PAUSE_AFTER_FAILURES = 5;
/** Backoff after a failed cycle: 15 min, 30, 60, 120, … capped at 24 h, never sooner than the cadence would allow on success. */
export function backoffMinutes(failures: number): number {
  return Math.min(1440, 15 * 2 ** Math.max(0, failures - 1));
}

export function clampCadence(connectorId: string, minutes: number): number {
  const c = connector(connectorId);
  const min = c?.minCadenceMinutes ?? 60;
  if (!Number.isFinite(minutes)) return c?.defaultCadenceMinutes ?? 1440;
  return Math.max(min, Math.min(43200, Math.round(minutes)));
}

export function isDue(s: SourceScheduleState, now: Date): boolean {
  return s.enabled && s.health !== "paused" && (s.nextRunAt == null || s.nextRunAt.getTime() <= now.getTime());
}

export interface CycleOutcome { ok: boolean; partial?: boolean; error?: string | null }

/** State after a cycle finishes. */
export function afterCycle(s: SourceScheduleState, o: CycleOutcome, now: Date): SourceScheduleState & { lastError: string | null } {
  if (o.ok) {
    return { ...s, consecutiveFailures: 0, health: o.partial ? "degraded" : "healthy", nextRunAt: new Date(now.getTime() + s.cadenceMinutes * 60_000), lastError: o.partial ? (o.error ?? null) : null };
  }
  const failures = s.consecutiveFailures + 1;
  const paused = failures >= PAUSE_AFTER_FAILURES;
  return {
    ...s, consecutiveFailures: failures, health: paused ? "paused" : failures >= 2 ? "failing" : "degraded", enabled: paused ? false : s.enabled,
    nextRunAt: paused ? null : new Date(now.getTime() + Math.min(backoffMinutes(failures), Math.max(15, s.cadenceMinutes)) * 60_000),
    lastError: o.error ?? "Cycle failed",
  };
}

/** Idempotency key for a scheduled cycle: one per source per due slot (the slot's exact time). */
export function scheduledCycleKey(sourceId: string, nextRunAt: Date | null, now: Date): string {
  return `sched:${sourceId}:${(nextRunAt ?? now).getTime().toString(36)}`;
}
