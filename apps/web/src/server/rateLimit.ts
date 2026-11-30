import "server-only";

interface Bucket {
  tokens: number;
  updatedAt: number;
}

/**
 * Local development runs whole end-to-end suites from one address against a fork, where gas is free.
 * Production builds always use the limits as written.
 */
const DEV_SCALE = process.env.NODE_ENV === "production" ? 1 : 10;

/**
 * In-memory token bucket. Good enough for a single instance; behind multiple instances use
 * a shared store (e.g. Redis) — the interface stays the same.
 */
export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly capacity: number;
  private readonly refillPerMinute: number;

  constructor(capacity: number, refillPerMinute: number) {
    this.capacity = capacity * DEV_SCALE;
    this.refillPerMinute = refillPerMinute * DEV_SCALE;
  }

  /** Consumes one token for `key`; returns seconds to wait if none are left. */
  take(key: string): { ok: true } | { ok: false; retryAfter: number } {
    const now = Date.now();
    const bucket = this.buckets.get(key) ?? { tokens: this.capacity, updatedAt: now };
    const refilled = Math.min(
      this.capacity,
      bucket.tokens + ((now - bucket.updatedAt) / 60_000) * this.refillPerMinute,
    );
    if (refilled < 1) {
      this.buckets.set(key, { tokens: refilled, updatedAt: now });
      return { ok: false, retryAfter: Math.ceil(((1 - refilled) / this.refillPerMinute) * 60) };
    }
    this.buckets.set(key, { tokens: refilled - 1, updatedAt: now });
    if (this.buckets.size > 10_000) this.sweep(now);
    return { ok: true };
  }

  private sweep(now: number) {
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.updatedAt > 10 * 60_000) this.buckets.delete(key);
    }
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}
