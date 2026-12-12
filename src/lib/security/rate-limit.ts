/**
 * In-memory fixed-window rate limiter.
 * Suitable for a single Node process (local / single instance). For
 * multi-instance deployments replace with a shared store (e.g. Upstash Redis).
 */
type Bucket = { count: number; resetAt: number };
const g = globalThis as typeof globalThis & { __vosRateLimit?: Map<string, Bucket> };
const buckets = (g.__vosRateLimit ??= new Map());

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): RateLimitResult {
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
    return { ok: true, remaining: limit - 1, retryAfterSeconds: 0 };
  }
  b.count++;
  const ok = b.count <= limit;
  return { ok, remaining: Math.max(0, limit - b.count), retryAfterSeconds: ok ? 0 : Math.ceil((b.resetAt - now) / 1000) };
}

export function resetRateLimits() {
  buckets.clear();
}
